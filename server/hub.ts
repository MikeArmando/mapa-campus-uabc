/**
 * Local Development Real-Time Presence Hub
 * for UABC Campus Sauzal.
 *
 * Run with: `npm run dev:hub` (tsx watch server/hub.ts)
 * With `--simulate`, it starts with simulated people.
 * Production equivalent: `cloudflare/worker.ts` (Cloudflare Worker + Durable Object).
 */

import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { loadEnv } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import {
  CAMPUS_BOUNDARY_RING,
  isInsideCampus,
  latLonToLocal,
  roundCoord5,
} from '../src/geo/georef';
import { rooftopHeightAt } from '../src/geo/rooftops';
import { createTrafficRoadTest } from '../src/scene/traffic';
import { MessageLimit } from '../src/services/messageLimit';
import { parsePresenceMessage } from '../src/services/presenceMessage';
import {
  reportNote,
  updateNote,
  type NoteAuthor,
} from '../src/services/presenceNote';
import {
  POSITION_LIMITS,
  acceptPosition,
  type PresencePosition,
} from '../src/services/presencePosition';
import {
  buildSnapshot,
  type PresenceEntry,
} from '../src/services/presenceSnapshot';
import {
  isSessionOfPage,
  isSiteOrigin,
  readSession,
  signInRoutes,
  type Session,
  type SignInConfig,
} from '../src/services/signIn';
import {
  SESSION_EXPIRED_CLOSE_CODE,
  TOO_MANY_MESSAGES_CLOSE_CODE,
  type CampusGeoJSON,
} from '../src/types/campus';

const HUB_PORT = Number(process.env.HUB_PORT || 8787);
const SNAPSHOT_INTERVAL_MS = Number(process.env.SNAPSHOT_INTERVAL_MS) || 3000;
const MAX_HTTP_BODY_BYTES = 16 * 1024;
const MAX_SIMULATED_STUDENTS = 125;
const DEFAULT_SIMULATED_STUDENTS = 12;
const SIMULATED_NOTE_EVERY = 3;
/** The first of every so many simulated students stay inside a building. */
const SIMULATED_INDOORS = { count: 2, every: 6 };
/** Distance that simulated students keep from the roads with vehicles. */
const SIMULATED_ROAD_MARGIN_METERS = 1.5;
const SIMULATED_NAME_EVERY = 3;
const SIMULATED_NAMES = ['Ana', 'Luis', 'Eva'];
const SIMULATED_NOTES = [
  'Estoy en la biblioteca, hay lugar en las mesas',
  '¿Alguien para estudiar cálculo?',
  'Voy por un café ☕',
  'Busco equipo para el proyecto final',
];

const googleEnv = loadEnv('development', process.cwd(), 'GOOGLE_');

const SIGN_IN_CONFIG: SignInConfig = {
  SITE_ORIGIN: process.env.SITE_ORIGIN || 'http://localhost:5173',
  OIDC_ISSUER: 'https://accounts.google.com',
  OIDC_AUTHORIZATION_URL:
    process.env.OIDC_AUTHORIZATION_URL ||
    'https://accounts.google.com/o/oauth2/v2/auth',
  OIDC_TOKEN_URL:
    process.env.OIDC_TOKEN_URL || 'https://oauth2.googleapis.com/token',
  OIDC_JWKS_URL:
    process.env.OIDC_JWKS_URL || 'https://www.googleapis.com/oauth2/v3/certs',
  OIDC_AUDIENCE: googleEnv.GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: googleEnv.GOOGLE_CLIENT_SECRET,
  // By default, restarting the hub closes every session
  SESSION_SECRET: process.env.SESSION_SECRET || randomBytes(32).toString('hex'),
};

interface ConnectionMeta extends NoteAuthor {
  userId: string;
  ws: WebSocket;
  sessionExpiresAt: number;
  lastAcceptedAt: number;
  name: string;
  showName: boolean;
}

interface SimulatedWalker extends NoteAuthor {
  lat: number;
  lng: number;
  acc: number;
  headingRad: number;
  speedDegPerStep: number;
  name?: string;
}

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: Record<string, unknown>
): void {
  setCorsHeaders(res);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
  });
  res.end(JSON.stringify(body));
}

async function readJsonBody(
  req: IncomingMessage
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_HTTP_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          resolve(parsed as Record<string, unknown>);
        } else {
          reject(new Error('INVALID_JSON'));
        }
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

function normalizePath(rawUrl: string | undefined): string {
  const pathname = (rawUrl || '/').split('?')[0] || '/';
  return pathname.startsWith('/api/') ? pathname.slice(4) : pathname;
}

async function handleSignIn(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const headers = new Headers();
  for (const name of ['cookie', 'origin']) {
    const value = req.headers[name];
    if (typeof value === 'string') headers.set(name, value);
  }
  const { pathname, search } = new URL(req.url ?? '/', 'http://localhost');
  const url = `http://localhost${pathname.slice('/auth'.length)}${search}`;
  const response = await signInRoutes.fetch(
    new Request(url, { method: req.method, headers }),
    SIGN_IN_CONFIG
  );
  res.writeHead(response.status, {
    ...Object.fromEntries(response.headers),
    'set-cookie': response.headers.getSetCookie(),
  });
  res.end(await response.text());
}

// --- In-memory hub state (never persisted to disk) ---
const connectionsByUser = new Map<string, ConnectionMeta>();
const positionsByUser = new Map<string, PresencePosition>();
const simulatedWalkers: SimulatedWalker[] = [];
const campusLngs = CAMPUS_BOUNDARY_RING.map(([lng]) => lng);
const campusLats = CAMPUS_BOUNDARY_RING.map(([, lat]) => lat);
const campusBounds = {
  minLat: Math.min(...campusLats),
  maxLat: Math.max(...campusLats),
  minLng: Math.min(...campusLngs),
  maxLng: Math.max(...campusLngs),
};
const campus = JSON.parse(
  readFileSync(
    new URL('../public/data/campus.geojson', import.meta.url),
    'utf8'
  )
) as CampusGeoJSON;
const isTrafficRoad = createTrafficRoadTest(campus.features);
const messageLimit = new MessageLimit();
let snapshotDirty = false;

function clearPosition(userId: string): void {
  if (positionsByUser.delete(userId)) snapshotDirty = true;
  const conn = connectionsByUser.get(userId);
  if (conn) conn.note = undefined;
}

function isIndoorsAt(lat: number, lng: number): boolean {
  return (
    isInsideCampus(lat, lng) && rooftopHeightAt(campus.features, lat, lng) > 0
  );
}

/** Tells whether a simulated student can walk there: no walls and no traffic. */
function isWalkable(lat: number, lng: number): boolean {
  const { x, z } = latLonToLocal(lat, lng);
  return (
    isInsideCampus(lat, lng) &&
    rooftopHeightAt(campus.features, lat, lng) === 0 &&
    !isTrafficRoad(x, z, SIMULATED_ROAD_MARGIN_METERS)
  );
}

function spawnSimulatedWalker(isIndoors: boolean): SimulatedWalker {
  const { minLat, maxLat, minLng, maxLng } = campusBounds;
  const isAllowed = isIndoors ? isIndoorsAt : isWalkable;
  let lat: number;
  let lng: number;
  do {
    lat = roundCoord5(minLat + Math.random() * (maxLat - minLat));
    lng = roundCoord5(minLng + Math.random() * (maxLng - minLng));
  } while (!isAllowed(lat, lng));
  return {
    lat,
    lng,
    acc: 6 + Math.round(Math.random() * 14),
    headingRad: Math.random() * Math.PI * 2,
    // ~0.000018 deg ~ 2 m per 3s snapshot tick
    speedDegPerStep: isIndoors ? 0 : 0.000012 + Math.random() * 0.000018,
  };
}

function setSimulatedStudents(count: number): number {
  const clamped = Math.max(
    0,
    Math.min(MAX_SIMULATED_STUDENTS, Math.floor(count))
  );
  simulatedWalkers.length = 0;
  for (let i = 0; i < clamped; i++) {
    const { count: indoors, every } = SIMULATED_INDOORS;
    const walker = spawnSimulatedWalker(i % every < indoors);
    if (i % SIMULATED_NOTE_EVERY === 0) {
      const example = (i / SIMULATED_NOTE_EVERY) % SIMULATED_NOTES.length;
      walker.note = updateNote(undefined, SIMULATED_NOTES[example]);
    }
    if (i % SIMULATED_NAME_EVERY === 1) {
      const example = Math.floor(i / SIMULATED_NAME_EVERY);
      walker.name = SIMULATED_NAMES[example % SIMULATED_NAMES.length];
    }
    if (i === 1) {
      // At least one building has several people
      walker.lat = simulatedWalkers[0].lat;
      walker.lng = simulatedWalkers[0].lng;
    }
    simulatedWalkers.push(walker);
  }
  snapshotDirty = true;
  return simulatedWalkers.length;
}

function stepSimulatedWalkers(): void {
  if (simulatedWalkers.length === 0) return;

  for (const walker of simulatedWalkers) {
    // Gentle organic wandering
    walker.headingRad += (Math.random() - 0.5) * 0.65;
    const nextLat = roundCoord5(
      walker.lat + Math.sin(walker.headingRad) * walker.speedDegPerStep
    );
    const nextLng = roundCoord5(
      walker.lng + Math.cos(walker.headingRad) * walker.speedDegPerStep
    );

    if (isWalkable(nextLat, nextLng)) {
      walker.lat = nextLat;
      walker.lng = nextLng;
    } else {
      walker.headingRad += Math.PI;
    }
  }
  snapshotDirty = true;
}

function collectEntries(now: number): PresenceEntry[] {
  const entries: PresenceEntry[] = [];
  for (const [userId, pos] of positionsByUser) {
    if (pos.expiresAt <= now) continue;
    const conn = connectionsByUser.get(userId);
    entries.push({
      userId,
      lat: pos.lat,
      lng: pos.lng,
      acc: pos.acc,
      name: conn?.showName ? conn.name : undefined,
      note: conn?.note,
      noteReporterIds: conn?.noteReporterIds,
    });
  }
  simulatedWalkers.forEach((walker, i) => {
    entries.push({
      userId: `simulated-${i}`,
      lat: walker.lat,
      lng: walker.lng,
      acc: walker.acc,
      name: walker.name,
      note: walker.note,
      noteReporterIds: walker.noteReporterIds,
    });
  });
  return entries;
}

function handleNoteReport(id: unknown, reporterId: string): void {
  const authors = [...connectionsByUser.values(), ...simulatedWalkers];
  const author = authors.find(({ note }) => note && note.id === id);
  if (!author?.note) return;
  if ('userId' in author && author.userId === reporterId) return;

  reportNote(author, reporterId);
  if (!author.note && 'ws' in author) {
    author.ws.send(JSON.stringify({ t: 'note-removed' }));
  }
  snapshotDirty = true;
}

function broadcastSnapshotIfNeeded(): void {
  const now = Date.now();

  for (const [userId, conn] of connectionsByUser) {
    if (conn.sessionExpiresAt > now) continue;
    connectionsByUser.delete(userId);
    clearPosition(userId);
    conn.ws.close(SESSION_EXPIRED_CLOSE_CODE, 'Session expired');
  }

  for (const [userId, pos] of positionsByUser.entries()) {
    if (pos.expiresAt <= now) {
      clearPosition(userId);
    }
  }

  if (simulatedWalkers.length > 0) {
    stepSimulatedWalkers();
  }

  if (!snapshotDirty) return;
  snapshotDirty = false;

  if (connectionsByUser.size === 0) return;

  const entries = collectEntries(now);
  for (const conn of connectionsByUser.values()) {
    if (conn.ws.readyState === WebSocket.OPEN) {
      conn.ws.send(JSON.stringify(buildSnapshot(entries, conn.userId, now)));
    }
  }
}

const server = http.createServer(async (req, res) => {
  if (req.url?.startsWith('/auth/')) {
    await handleSignIn(req, res);
    return;
  }

  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.writeHead(204);
    res.end();
    return;
  }

  const method = req.method || 'GET';
  const route = normalizePath(req.url);

  if (method === 'GET' && route === '/health') {
    const now = Date.now();
    let activeReal = 0;
    for (const pos of positionsByUser.values()) {
      if (pos.expiresAt > now) activeReal++;
    }
    sendJson(res, 200, {
      ok: true,
      service: 'uabc-sauzal-local-hub',
      connections: connectionsByUser.size,
      activePositions: activeReal + simulatedWalkers.length,
      realPositions: activeReal,
      simulatedPositions: simulatedWalkers.length,
      maxAccuracyMeters: POSITION_LIMITS.maxAccuracyMeters,
      positionTtlMs: POSITION_LIMITS.ttlMs,
      snapshotIntervalMs: SNAPSHOT_INTERVAL_MS,
      timestamp: now,
    });
    return;
  }

  if (method === 'POST' && route === '/dev/simulate') {
    try {
      const body = await readJsonBody(req);
      if (typeof body.count !== 'number' || !Number.isFinite(body.count)) {
        throw new Error('INVALID_COUNT');
      }
      const count = setSimulatedStudents(body.count);

      broadcastSnapshotIfNeeded();
      sendJson(res, 200, { ok: true, count });
    } catch {
      sendJson(res, 400, { ok: false, error: 'Solicitud JSON inválida.' });
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Ruta no encontrada.' });
});

const wss = new WebSocketServer({ noServer: true });

async function handleUpgrade(
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer
): Promise<void> {
  const rawUrl = req.url || '/';
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl, `http://${req.headers.host || 'localhost'}`);
  } catch {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
    return;
  }

  const pathname = parsedUrl.pathname.startsWith('/api/')
    ? parsedUrl.pathname.slice(4)
    : parsedUrl.pathname;

  if (pathname !== '/ws') {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }

  if (!isSiteOrigin(req.headers.origin, SIGN_IN_CONFIG)) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    socket.destroy();
    return;
  }

  const destroySocket = (): void => void socket.destroy();
  socket.on('error', destroySocket);
  const session = await readSession(req.headers.cookie, SIGN_IN_CONFIG);
  if (socket.destroyed) return;
  if (
    !session ||
    !isSessionOfPage(session, parsedUrl.searchParams.get('session'))
  ) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }
  socket.off('error', destroySocket);

  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req, session);
  });
}

server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
  handleUpgrade(req, socket, head).catch((err: unknown) => {
    console.error('[presence-hub] Could not open the connection:', err);
    socket.destroy();
  });
});

wss.on(
  'connection',
  (
    ws: WebSocket,
    _req: IncomingMessage,
    { userId, name, expiresAt }: Session
  ) => {
    // Enforce 1 active connection per authenticated user.
    const previous = connectionsByUser.get(userId);
    if (previous && previous.ws !== ws) {
      try {
        previous.ws.close(4001, 'Replaced by new connection');
      } catch {
        // Ignore close errors on stale socket
      }
      clearPosition(userId);
    }

    if (messageLimit.isBlocked(userId)) {
      connectionsByUser.delete(userId);
      ws.close(TOO_MANY_MESSAGES_CLOSE_CODE, 'Too many messages');
      return;
    }

    const meta: ConnectionMeta = {
      userId,
      ws,
      sessionExpiresAt: expiresAt,
      lastAcceptedAt: 0,
      name,
      showName: false,
    };
    connectionsByUser.set(userId, meta);

    // Send current campus snapshot immediately if any positions exist.
    const now = Date.now();
    const initialSnap = buildSnapshot(collectEntries(now), userId, now);
    if (initialSnap.n > 0 && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(initialSnap));
    }

    ws.on('message', (data) => {
      // A replaced connection can still send until it finishes closing
      if (connectionsByUser.get(userId) !== meta) return;

      if (!messageLimit.accept(userId)) {
        handleDisconnect();
        ws.close(TOO_MANY_MESSAGES_CLOSE_CODE, 'Too many messages');
        return;
      }

      const msg = parsePresenceMessage(data.toString('utf-8'));
      if (!msg) return;

      if (msg.t === 'stop') {
        clearPosition(userId);
        return;
      }

      if (msg.t === 'note') {
        meta.note = updateNote(meta.note, msg.text);
        if (positionsByUser.has(userId)) snapshotDirty = true;
        return;
      }

      if (msg.t === 'report') {
        handleNoteReport(msg.id, userId);
        return;
      }

      if (msg.t === 'name') {
        meta.showName = msg.show === true;
        if (positionsByUser.has(userId)) {
          snapshotDirty = true;
        }
        return;
      }

      if (msg.t === 'pos') {
        const currentNow = Date.now();
        const position = acceptPosition(msg, meta.lastAcceptedAt, currentNow);
        if (!position) return;

        meta.lastAcceptedAt = currentNow;
        positionsByUser.set(userId, position);
        snapshotDirty = true;
      }
    });

    const handleDisconnect = () => {
      // Only clear if this socket is still the active one for userId.
      if (connectionsByUser.get(userId)?.ws === ws) {
        connectionsByUser.delete(userId);
        clearPosition(userId);
        messageLimit.forget(userId);
      }
    };

    ws.on('close', handleDisconnect);
    ws.on('error', handleDisconnect);
  }
);

if (process.argv.includes('--simulate')) {
  setSimulatedStudents(DEFAULT_SIMULATED_STUDENTS);
}

const snapshotTimer = setInterval(
  broadcastSnapshotIfNeeded,
  SNAPSHOT_INTERVAL_MS
);

server.listen(HUB_PORT, 'localhost', () => {
  console.log(
    `[presence-hub] Local hub listening on http://localhost:${HUB_PORT} (WS: ws://localhost:${HUB_PORT}/ws)`
  );
});

function shutdown(): void {
  clearInterval(snapshotTimer);
  for (const conn of connectionsByUser.values()) {
    try {
      conn.ws.close(1001, 'Server shutting down');
    } catch {
      // Ignore
    }
  }
  connectionsByUser.clear();
  positionsByUser.clear();
  wss.close(() => {
    server.close(() => process.exit(0));
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
