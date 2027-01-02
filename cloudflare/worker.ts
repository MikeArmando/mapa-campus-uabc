/**
 * Production Reference: Cloudflare Worker + Durable Object (`CampusPresenceHub`)
 * using the WebSocket Hibernation API for UABC Campus Sauzal.
 *
 * Architecture (see docs/adr/0003 and 0006):
 * - Worker signs people in with Google and validates the request origin and the
 *   session cookie BEFORE forwarding the WebSocket upgrade to the Durable Object.
 * - Single-campus Durable Object (`CampusPresenceHub`) aggregates ephemeral
 *   positions in memory (attached only to live WebSockets during hibernation,
 *   never persisted to position history) and broadcasts snapshots
 *   every ~3 seconds while active positions exist.
 */

import { Hono } from 'hono';
import { MessageLimit } from '../src/services/messageLimit';
import { parsePresenceMessage } from '../src/services/presenceMessage';
import {
  reportNote,
  updateNote,
  type NoteAuthor,
} from '../src/services/presenceNote';
import {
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
  type SignInConfig,
} from '../src/services/signIn';
import {
  SESSION_EXPIRED_CLOSE_CODE,
  TOO_MANY_MESSAGES_CLOSE_CODE,
} from '../src/types/campus';

// Minimal Cloudflare Workers ambient types so this file stays self-contained
// without requiring `@cloudflare/workers-types` in the root frontend workspace.
interface CFWebSocket extends WebSocket {
  serializeAttachment(attachment: unknown): void;
  deserializeAttachment(): unknown;
}

interface CFWebSocketPair {
  0: WebSocket;
  1: CFWebSocket;
}

declare const WebSocketPair: {
  new (): CFWebSocketPair;
};

interface DurableObjectStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T = unknown>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  getAlarm(): Promise<number | null>;
  setAlarm(scheduledTime: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

interface DurableObjectState {
  storage: DurableObjectStorage;
  acceptWebSocket(ws: WebSocket, tags?: string[]): void;
  getWebSockets(tag?: string): CFWebSocket[];
}

interface DurableObjectStub {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface DurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStub;
}

export interface Env extends SignInConfig {
  PRESENCE_HUB: DurableObjectNamespace;
  SNAPSHOT_INTERVAL_MS?: string;
}

const DEFAULT_SNAPSHOT_INTERVAL_MS = 3000;

interface SocketAttachment extends NoteAuthor {
  userId: string;
  name: string;
  showName: boolean;
  sessionExpiresAt: number;
  lastAcceptedAt: number;
  pos?: PresencePosition;
}

function readAttachment(ws: CFWebSocket): SocketAttachment | null {
  return ws.deserializeAttachment() as SocketAttachment | null;
}

function getHub(env: Env): DurableObjectStub {
  return env.PRESENCE_HUB.get(
    env.PRESENCE_HUB.idFromName('uabc-sauzal-campus')
  );
}

const app = new Hono<{ Bindings: Env }>();

app.route('/auth', signInRoutes);

app.get('/health', (c) => getHub(c.env).fetch('https://hub/health'));

app.get('/ws', async (c) => {
  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') {
    return c.text('Expected WebSocket upgrade', 426);
  }
  if (!isSiteOrigin(c.req.header('Origin'), c.env)) {
    return c.text('Origin not allowed', 403);
  }
  const session = await readSession(c.req.header('Cookie'), c.env);
  if (!session || !isSessionOfPage(session, c.req.query('session'))) {
    return c.text('Unauthorized', 401);
  }

  // A new request, so that the Durable Object never receives the cookie
  return getHub(c.env).fetch(
    new Request('https://hub/ws', {
      headers: {
        Upgrade: 'websocket',
        'X-Auth-User': session.userId,
        'X-Auth-Name': encodeURIComponent(session.name),
        'X-Auth-Expires-At': String(session.expiresAt),
      },
    })
  );
});

app.notFound((c) => c.json({ ok: false, error: 'Not found' }, 404));

export default app;

/**
 * Durable Object aggregating ephemeral campus presence using WebSocket Hibernation.
 * No position history or user IDs are persisted to Durable Object storage; live
 * positions are kept solely on active WebSocket attachments and discarded on
 * stop/close/TTL.
 */

export class CampusPresenceHub {
  private readonly ctx: DurableObjectState;
  private readonly env: Env;
  private readonly messageLimit = new MessageLimit();
  private hasChanges = true;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }

  private get snapshotIntervalMs(): number {
    return (
      Number(this.env.SNAPSHOT_INTERVAL_MS) || DEFAULT_SNAPSHOT_INTERVAL_MS
    );
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/health') {
      const now = Date.now();
      const sockets = this.ctx.getWebSockets();
      let activePositions = 0;
      for (const ws of sockets) {
        const att = readAttachment(ws);
        if (att?.pos && att.pos.expiresAt > now) {
          activePositions++;
        }
      }
      return new Response(
        JSON.stringify({
          ok: true,
          service: 'uabc-sauzal-cloudflare-hub',
          connections: sockets.length,
          activePositions,
          timestamp: now,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        }
      );
    }

    if (url.pathname === '/ws') {
      const userId = request.headers.get('X-Auth-User');
      if (!userId) {
        return new Response('Missing authenticated user header', {
          status: 401,
        });
      }

      // Enforce 1 active connection per authenticated user.
      for (const prev of this.ctx.getWebSockets(userId)) {
        await this.clearSocketPosition(prev);
        // Without an attachment, its late messages are ignored
        prev.serializeAttachment(null);
        try {
          prev.close(4001, 'Replaced by new connection');
        } catch {
          // Ignore close error
        }
      }

      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];

      if (this.messageLimit.isBlocked(userId)) {
        this.ctx.acceptWebSocket(server, [userId]);
        server.close(TOO_MANY_MESSAGES_CLOSE_CODE, 'Too many messages');
        return this.upgradeResponse(client);
      }

      const attachment: SocketAttachment = {
        userId,
        name: decodeURIComponent(request.headers.get('X-Auth-Name') ?? ''),
        showName: false,
        sessionExpiresAt: Number(request.headers.get('X-Auth-Expires-At')),
        lastAcceptedAt: 0,
      };
      server.serializeAttachment(attachment);
      this.ctx.acceptWebSocket(server, [userId]);

      // Send immediate snapshot if positions are currently active.
      const now = Date.now();
      const initialSnap = buildSnapshot(this.collectEntries(now), userId, now);
      if (initialSnap.n > 0) {
        server.send(JSON.stringify(initialSnap));
      }

      return this.upgradeResponse(client);
    }

    return new Response('Not found', { status: 404 });
  }

  private upgradeResponse(client: WebSocket): Response {
    return new Response(null, {
      status: 101,
      // Cloudflare Workers runtime extends ResponseInit with `webSocket`.
      webSocket: client,
    } as ResponseInit & { webSocket: WebSocket });
  }

  async webSocketMessage(
    ws: CFWebSocket,
    message: string | ArrayBuffer
  ): Promise<void> {
    const attachment = readAttachment(ws);
    if (!attachment) return;
    if (attachment.sessionExpiresAt <= Date.now()) {
      await this.closeExpiredSession(ws);
      return;
    }

    if (!this.messageLimit.accept(attachment.userId)) {
      await this.clearSocketPosition(ws);
      ws.serializeAttachment(null);
      ws.close(TOO_MANY_MESSAGES_CLOSE_CODE, 'Too many messages');
      return;
    }

    const raw =
      typeof message === 'string' ? message : new TextDecoder().decode(message);
    const msg = parsePresenceMessage(raw);
    if (!msg) return;

    if (msg.t === 'stop') {
      await this.clearSocketPosition(ws);
      return;
    }

    if (msg.t === 'name') {
      attachment.showName = msg.show === true;
      ws.serializeAttachment(attachment);
      if (attachment.pos) await this.scheduleSnapshot();
      return;
    }

    if (msg.t === 'note') {
      attachment.note = updateNote(attachment.note, msg.text);
      ws.serializeAttachment(attachment);
      if (attachment.pos) await this.scheduleSnapshot();
      return;
    }

    if (msg.t === 'report') {
      await this.reportNote(msg.id, attachment.userId);
      return;
    }

    if (msg.t === 'pos') {
      const now = Date.now();
      const position = acceptPosition(msg, attachment.lastAcceptedAt, now);
      if (!position) return;

      attachment.lastAcceptedAt = now;
      attachment.pos = position;
      ws.serializeAttachment(attachment);
      await this.scheduleSnapshot();
    }
  }

  async webSocketClose(ws: CFWebSocket): Promise<void> {
    await this.handleDisconnect(ws);
  }

  async webSocketError(ws: CFWebSocket): Promise<void> {
    await this.handleDisconnect(ws);
  }

  private async handleDisconnect(ws: CFWebSocket): Promise<void> {
    const attachment = readAttachment(ws);
    if (attachment) this.messageLimit.forget(attachment.userId);
    await this.clearSocketPosition(ws);
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    const sockets = this.ctx.getWebSockets();
    let expiredAny = false;

    for (const ws of sockets) {
      const att = readAttachment(ws);
      if (att && att.sessionExpiresAt <= now) {
        await this.closeExpiredSession(ws);
        continue;
      }
      if (att?.pos && att.pos.expiresAt <= now) {
        att.pos = undefined;
        att.note = undefined;
        ws.serializeAttachment(att);
        expiredAny = true;
      }
    }

    const entries = this.collectEntries(now);
    if (this.hasChanges || expiredAny) {
      this.hasChanges = false;
      for (const ws of sockets) {
        const recipient = readAttachment(ws);
        if (!recipient) continue;
        try {
          ws.send(
            JSON.stringify(buildSnapshot(entries, recipient.userId, now))
          );
        } catch {
          // Socket already closing
        }
      }
    }

    // Keep ticking only while at least one active position remains;
    // otherwise let the Durable Object hibernate at zero duration cost.
    if (entries.length > 0) {
      await this.ctx.storage.setAlarm(now + this.snapshotIntervalMs);
    }
  }

  private async closeExpiredSession(ws: CFWebSocket): Promise<void> {
    await this.clearSocketPosition(ws);
    ws.serializeAttachment(null);
    ws.close(SESSION_EXPIRED_CLOSE_CODE, 'Session expired');
  }

  private async clearSocketPosition(ws: CFWebSocket): Promise<void> {
    const att = readAttachment(ws);
    if (!att) return;
    const wasSharing = att.pos !== undefined;
    att.pos = undefined;
    att.note = undefined;
    ws.serializeAttachment(att);
    if (wasSharing) await this.scheduleSnapshot();
  }

  private async reportNote(id: unknown, reporterId: string): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) {
      const att = readAttachment(ws);
      if (!att?.note || att.note.id !== id) continue;
      if (att.userId === reporterId) return;
      reportNote(att, reporterId);
      ws.serializeAttachment(att);
      if (!att.note) ws.send(JSON.stringify({ t: 'note-removed' }));
      await this.scheduleSnapshot();
      return;
    }
  }

  /** Marks the positions as changed and makes sure that an alarm sends them. */
  private async scheduleSnapshot(): Promise<void> {
    this.hasChanges = true;
    const existing = await this.ctx.storage.getAlarm();
    if (!existing) {
      await this.ctx.storage.setAlarm(Date.now() + this.snapshotIntervalMs);
    }
  }

  private collectEntries(now: number): PresenceEntry[] {
    const entries: PresenceEntry[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const att = readAttachment(ws);
      if (!att?.pos || att.pos.expiresAt <= now) continue;
      entries.push({
        userId: att.userId,
        lat: att.pos.lat,
        lng: att.pos.lng,
        acc: att.pos.acc,
        name: att.showName && att.name ? att.name : undefined,
        note: att.note,
        noteReporterIds: att.noteReporterIds,
      });
    }
    return entries;
  }
}
