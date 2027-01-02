import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import net, { type AddressInfo } from 'node:net';
import { describe, test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { latLonToLocal } from '../src/geo/georef';
import { rooftopHeightAt } from '../src/geo/rooftops';
import { createSessionCookie } from '../src/services/signIn';
import type { CampusGeoJSON } from '../src/types/campus';
import {
  TEST_CLIENT_ID,
  TEST_CLIENT_SECRET,
  createFakeGoogle,
} from './fakeGoogle';
import {
  cookiesOf,
  presencePath,
  signInWithGoogle,
  type SignInOptions,
} from './signInFlow';
import { isOnRoad, trafficRoads } from './trafficRoads';

const LIBRARY = { lat: 31.86481, lng: -116.66721 };
const ORIGIN = 'http://localhost:5173';
const SESSION_SECRET = 'test-session-secret';
const HUB = fileURLToPath(new URL('../server/hub.ts', import.meta.url));

interface Snapshot {
  t: string;
  n: number;
  p: [number, number][];
  names?: (string | null)[];
  notes?: ({ id: string; text: string } | null)[];
  me?: number;
}

async function findFreePort(): Promise<number> {
  const probe = net.createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address() as AddressInfo;
  probe.close();
  await once(probe, 'close');
  return port;
}

/** Starts a hub process of its own, so that the tests can run at the same time. */
async function startHub(t: TestContext, ...args: string[]): Promise<string> {
  const google = createFakeGoogle().listen(0);
  t.after(() => google.close());
  await once(google, 'listening');
  const { port: googlePort } = google.address() as AddressInfo;
  const port = await findFreePort();
  const hub = spawn(process.execPath, ['--import', 'tsx', HUB, ...args], {
    env: {
      ...process.env,
      HUB_PORT: String(port),
      SNAPSHOT_INTERVAL_MS: '200',
      SITE_ORIGIN: ORIGIN,
      GOOGLE_CLIENT_ID: TEST_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: TEST_CLIENT_SECRET,
      SESSION_SECRET,
      OIDC_AUTHORIZATION_URL: `http://localhost:${googlePort}/auth`,
      OIDC_TOKEN_URL: `http://localhost:${googlePort}/token`,
      OIDC_JWKS_URL: `http://localhost:${googlePort}/certs`,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => hub.kill());
  await once(hub.stdout, 'data');
  return `localhost:${port}`;
}

class Person {
  readonly snapshots: Snapshot[] = [];

  constructor(readonly socket: WebSocket) {
    socket.on('message', (data) => {
      this.snapshots.push(JSON.parse(data.toString()));
    });
  }

  say(message: Record<string, unknown>): void {
    this.socket.send(JSON.stringify(message));
  }

  share(position = LIBRARY): void {
    this.say({ t: 'pos', ...position, acc: 8, ts: Date.now() });
  }

  /** Waits for a snapshot that meets the condition and discards the earlier ones. */
  async snapshotWhere(condition: (s: Snapshot) => boolean): Promise<Snapshot> {
    for (;;) {
      const next = this.snapshots.shift();
      if (!next) await once(this.socket, 'message');
      else if (condition(next)) return next;
    }
  }
}

function openSocket(
  host: string,
  path: string,
  cookie: string,
  origin = ORIGIN
): WebSocket {
  return new WebSocket(`ws://${host}${path}`, { origin, headers: { cookie } });
}

function sendTo(host: string) {
  return (path: string, init?: RequestInit): Promise<Response> =>
    fetch(`http://${host}${path}`, init);
}

function signIn(host: string, options: SignInOptions): Promise<Response> {
  return signInWithGoogle(sendTo(host), options);
}

async function connect(host: string, email: string): Promise<Person> {
  const cookie = cookiesOf(await signIn(host, { email }));
  const path = await presencePath(sendTo(host), cookie);
  const socket = openSocket(host, path, cookie);
  const person = new Person(socket);
  await once(socket, 'open');
  return person;
}

const isSharing = (s: Snapshot): boolean => s.me !== undefined;

describe('local presence hub', { concurrency: 4 }, () => {
  test('the name is shown only while the person chooses to', async (t) => {
    const ana = await connect(await startHub(t), 'ana@uabc.edu.mx');
    ana.share();
    assert.equal((await ana.snapshotWhere(isSharing)).names, undefined);
    ana.say({ t: 'name', show: true });
    assert.deepEqual((await ana.snapshotWhere(isSharing)).names, ['ana']);
    ana.say({ t: 'name', show: false });
    assert.equal((await ana.snapshotWhere(isSharing)).names, undefined);
  });

  test('a new connection closes the previous one and starts without a position or name', async (t) => {
    const host = await startHub(t);
    const viewer = await connect(host, 'viewer@uabc.edu.mx');
    const previous = await connect(host, 'ana@uabc.edu.mx');
    previous.say({ t: 'name', show: true });
    previous.share();
    assert.equal((await viewer.snapshotWhere(() => true)).n, 1);

    const closed = once(previous.socket, 'close');
    const ana = await connect(host, 'ana@uabc.edu.mx');
    assert.equal((await closed)[0], 4001);
    assert.equal((await viewer.snapshotWhere(() => true)).n, 0);

    ana.share();
    assert.equal((await ana.snapshotWhere(isSharing)).names, undefined);
  });

  test('disconnecting removes the position', async (t) => {
    const host = await startHub(t);
    const viewer = await connect(host, 'viewer@uabc.edu.mx');
    const ana = await connect(host, 'ana@uabc.edu.mx');
    ana.share();
    assert.equal((await viewer.snapshotWhere(() => true)).n, 1);
    ana.socket.close();
    assert.equal((await viewer.snapshotWhere(() => true)).n, 0);
  });

  test('an expired session is closed', async (t) => {
    const host = await startHub(t);
    const setCookie = await createSessionCookie(
      { userId: 'id-ana', name: 'Ana', expiresAt: Date.now() + 2000 },
      SESSION_SECRET
    );
    const cookie = setCookie.split(';')[0];
    const path = await presencePath(sendTo(host), cookie);
    const socket = openSocket(host, path, cookie);
    assert.equal((await once(socket, 'close'))[0], 4003);
  });

  test('a replaced connection can no longer share a position', async (t) => {
    const host = await startHub(t);
    const viewer = await connect(host, 'viewer@uabc.edu.mx');
    const previous = await connect(host, 'ana@uabc.edu.mx');
    previous.socket.pause(); // Does not read that the hub closed it
    t.after(() => previous.socket.terminate());
    await connect(host, 'ana@uabc.edu.mx');
    previous.share();
    viewer.share({ lat: 31.8643, lng: -116.66721 });
    assert.equal((await viewer.snapshotWhere(isSharing)).n, 1);
  });

  test('a replaced connection cannot stop the new one', async (t) => {
    const host = await startHub(t);
    const viewer = await connect(host, 'viewer@uabc.edu.mx');
    const previous = await connect(host, 'ana@uabc.edu.mx');
    previous.socket.pause(); // Does not read that the hub closed it
    t.after(() => previous.socket.terminate());
    const ana = await connect(host, 'ana@uabc.edu.mx');
    ana.share();
    await viewer.snapshotWhere((s) => s.n === 1);
    previous.say({ t: 'stop' });
    viewer.share({ lat: 31.8643, lng: -116.66721 });
    assert.equal((await viewer.snapshotWhere(isSharing)).n, 2);
  });

  test('simulated students do not walk through walls', async (t) => {
    const { features } = JSON.parse(
      readFileSync(
        new URL('../public/data/campus.geojson', import.meta.url),
        'utf8'
      )
    ) as CampusGeoJSON;
    const host = await startHub(t);
    const viewer = await connect(host, 'viewer@uabc.edu.mx');
    viewer.share({ lat: 31.8643, lng: -116.66721 });
    await fetch(`http://${host}/dev/simulate`, {
      method: 'POST',
      body: JSON.stringify({ count: 124 }),
    });
    for (let tick = 0; tick < 20; tick++) {
      const { p } = await viewer.snapshotWhere((s) => s.p.length === 125);
      const indoors = p.filter(
        ([lat, lng]) => rooftopHeightAt(features, lat, lng) > 0
      );
      assert.equal(indoors.length, 42);
    }
  });

  test('simulated students stay off the roads with vehicles', async (t) => {
    const host = await startHub(t);
    const viewer = await connect(host, 'viewer@uabc.edu.mx');
    await fetch(`http://${host}/dev/simulate`, {
      method: 'POST',
      body: JSON.stringify({ count: 125 }),
    });
    for (let tick = 0; tick < 40; tick++) {
      const { p } = await viewer.snapshotWhere((s) => s.p.length === 125);
      const onRoad = p.filter(([lat, lng]) =>
        trafficRoads.some((road) => isOnRoad(latLonToLocal(lat, lng), road))
      );
      assert.deepEqual(onRoad, []);
    }
  });

  test('whoever does not share sees the people who share', async (t) => {
    const host = await startHub(t, '--simulate');
    const viewer = await connect(host, 'viewer@uabc.edu.mx');
    const ana = await connect(host, 'ana@uabc.edu.mx');
    const simulated = await viewer.snapshotWhere(() => true);
    assert.equal(simulated.p.length, 12);
    assert.equal(simulated.me, undefined);

    ana.share();
    const { p, me } = await viewer.snapshotWhere((s) => s.n === 13);
    assert.equal(p.length, 13);
    assert.ok(
      p.some(([lat, lng]) => lat === LIBRARY.lat && lng === LIBRARY.lng)
    );
    assert.equal(me, undefined);
  });

  test('a note is shown to others who share and a rejected one does not replace it', async (t) => {
    const host = await startHub(t);
    const ana = await connect(host, 'ana@uabc.edu.mx');
    const reader = await connect(host, 'reader@uabc.edu.mx');
    ana.share();
    ana.say({ t: 'note', text: 'Hola' });
    // Messages from different connections can arrive in any order
    await reader.snapshotWhere((s) => Boolean(s.notes));
    reader.share({ lat: 31.8643, lng: -116.66721 });
    const shown = await reader.snapshotWhere(isSharing);
    assert.deepEqual(
      shown.notes?.map((note) => note?.text ?? null),
      ['Hola', null]
    );

    ana.say({ t: 'note', text: 'mira https://example.com' });
    ana.say({ t: 'name', show: true });
    const later = await reader.snapshotWhere((s) => Boolean(s.names));
    assert.equal(later.notes?.[0]?.text, 'Hola');
  });

  test('stopping deletes the note, so sharing again does not show it', async (t) => {
    const ana = await connect(await startHub(t), 'ana@uabc.edu.mx');
    ana.say({ t: 'note', text: 'Hola' });
    ana.say({ t: 'stop' });
    ana.share();
    assert.equal((await ana.snapshotWhere(isSharing)).notes, undefined);
  });

  test('the author cannot report their own note', async (t) => {
    const ana = await connect(await startHub(t), 'ana@uabc.edu.mx');
    ana.share();
    ana.say({ t: 'note', text: 'Hola' });
    const shown = await ana.snapshotWhere((s) => Boolean(s.notes));
    const id = shown.notes?.[0]?.id;
    assert.ok(id);
    ana.say({ t: 'report', id });
    ana.say({ t: 'name', show: true });
    const last = await ana.snapshotWhere((s) => Boolean(s.names));
    assert.equal(last.notes?.[0]?.id, id);
  });

  test('three reports, also from people who do not share, delete a note and tell its author', async (t) => {
    const host = await startHub(t);
    const ana = await connect(host, 'ana@uabc.edu.mx');
    ana.share();
    ana.say({ t: 'note', text: 'Hola' });
    const readers: Person[] = [];
    for (const name of ['b', 'c', 'd']) {
      const reader = await connect(host, `${name}@uabc.edu.mx`);
      if (name === 'b') reader.share({ lat: 31.8643, lng: -116.66721 });
      readers.push(reader);
    }
    const noteOf = (s: Snapshot) => s.notes?.find((note) => note);
    const id = noteOf(await ana.snapshotWhere((s) => s.n === 2))?.id;
    assert.ok(id);
    for (const reader of readers) reader.say({ t: 'report', id });
    await ana.snapshotWhere((s) => s.t === 'note-removed');
    const last = await ana.snapshotWhere((s) => s.n === 2);
    assert.equal(last.notes, undefined);
  });

  test('a new note stays hidden from the person who reported the author', async (t) => {
    const host = await startHub(t);
    const ana = await connect(host, 'ana@uabc.edu.mx');
    const reporter = await connect(host, 'b@uabc.edu.mx');
    const reader = await connect(host, 'c@uabc.edu.mx');
    ana.share();
    for (const person of [reporter, reader]) {
      person.share({ lat: 31.8643, lng: -116.66721 });
    }
    ana.say({ t: 'note', text: 'Hola' });
    const shown = await reporter.snapshotWhere((s) => Boolean(s.notes));
    reporter.say({ t: 'report', id: shown.notes?.find((note) => note)?.id });
    await reporter.snapshotWhere((s) => s.n === 3 && !s.notes);

    ana.say({ t: 'note', text: 'Otra nota' });
    await reader.snapshotWhere((s) =>
      Boolean(s.notes?.some((note) => note?.text === 'Otra nota'))
    );
    ana.say({ t: 'name', show: true });
    const last = await reporter.snapshotWhere((s) => Boolean(s.names));
    assert.equal(last.notes, undefined);
  });

  test('a person who sends too many messages is disconnected and blocked', async (t) => {
    const host = await startHub(t);
    const viewer = await connect(host, 'viewer@uabc.edu.mx');
    const ana = await connect(host, 'ana@uabc.edu.mx');
    ana.share();
    await viewer.snapshotWhere((s) => s.n === 1);
    const closed = once(ana.socket, 'close');
    for (let i = 0; i < 30; i++) ana.say({ t: 'other' });
    assert.equal((await closed)[0], 4008);
    await viewer.snapshotWhere((s) => s.n === 0);

    const again = await connect(host, 'ana@uabc.edu.mx');
    assert.equal((await once(again.socket, 'close'))[0], 4008);
  });

  test('a page that shows another session cannot connect', async (t) => {
    const host = await startHub(t);
    const ana = cookiesOf(await signIn(host, { email: 'ana@uabc.edu.mx' }));
    const path = await presencePath(sendTo(host), ana);
    const eva = cookiesOf(await signIn(host, { email: 'eva@uabc.edu.mx' }));
    const [error] = await once(openSocket(host, path, eva), 'error');
    assert.match(error.message, /401/);
    await once(openSocket(host, path, ana), 'open');
  });

  test('only verified UABC accounts can connect', async (t) => {
    const host = await startHub(t);
    const personal = await signIn(host, { email: 'ana@gmail.com' });
    assert.equal(personal.headers.get('location'), '/?sign-in=account');
    assert.equal(cookiesOf(personal), '');

    const valid = cookiesOf(await signIn(host, { email: 'ana@uabc.edu.mx' }));
    const path = await presencePath(sendTo(host), valid);
    for (const [cookie, origin, status] of [
      ['', ORIGIN, /401/],
      [valid.replace('id-ana', 'id-eva'), ORIGIN, /401/],
      [valid, 'https://evil.example.com', /403/],
    ] as const) {
      const socket = openSocket(host, path, cookie, origin);
      const [error] = await once(socket, 'error');
      assert.match(error.message, status);
    }
    await connect(host, 'ana@uabc.edu.mx');
  });
});
