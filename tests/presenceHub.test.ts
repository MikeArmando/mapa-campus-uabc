import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { CampusPresenceHub, type Env } from '../cloudflare/worker';

const START = 1_800_000_000_000;
const LIBRARY = { lat: 31.864812345, lng: -116.667212345 };

// The fakes below stand in for the Cloudflare Workers runtime, which Node lacks

/** Server end of a connection. */
class FakeSocket {
  readonly sent: Record<string, unknown>[] = [];
  closeCode: number | null = null;
  private attachment: unknown;

  serializeAttachment(value: unknown): void {
    this.attachment = structuredClone(value);
  }

  deserializeAttachment(): unknown {
    return structuredClone(this.attachment);
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }

  close(code: number): void {
    this.closeCode = code;
  }
}

class FakeWebSocketPair {
  readonly 0 = {};
  readonly 1 = new FakeSocket();
}

/** Node rejects the status 101 that the runtime uses to accept a WebSocket. */
class UpgradeResponse extends Response {
  constructor(body?: BodyInit | null, init?: ResponseInit) {
    super(body, init?.status === 101 ? { ...init, status: 200 } : init);
  }
}

Object.assign(globalThis, {
  WebSocketPair: FakeWebSocketPair,
  Response: UpgradeResponse,
});

type HubSocket = Parameters<CampusPresenceHub['webSocketMessage']>[0];

let ana: FakeSocket;
let viewer: FakeSocket;
let hub: CampusPresenceHub;
let accepted: { socket: FakeSocket; tags: string[] }[];
let alarmAt: number | null;
let storageWrites: number;

function createHub(): CampusPresenceHub {
  const stored = new Map<string, unknown>();
  accepted = [];
  alarmAt = null;
  storageWrites = 0;
  const ctx = {
    getWebSockets: (tag?: string) =>
      accepted
        .filter(({ tags }) => tag === undefined || tags.includes(tag))
        .map(({ socket }) => socket),
    acceptWebSocket: (socket: FakeSocket, tags: string[]) => {
      accepted.push({ socket, tags });
    },
    storage: {
      get: async (key: string) => stored.get(key),
      put: async (key: string, value: unknown) => {
        storageWrites++;
        stored.set(key, value);
      },
      delete: async (key: string) => {
        storageWrites++;
        return stored.delete(key);
      },
      getAlarm: async () => alarmAt,
      setAlarm: async (time: number) => {
        storageWrites++;
        alarmAt = time;
      },
    },
  };
  return new CampusPresenceHub(
    ctx as unknown as ConstructorParameters<typeof CampusPresenceHub>[0],
    {} as Env
  );
}

async function connect(
  userId: string,
  name = '',
  expiresAt = START + 3_600_000
): Promise<FakeSocket> {
  await hub.fetch(
    new Request('https://hub/ws', {
      headers: {
        'X-Auth-User': userId,
        'X-Auth-Name': encodeURIComponent(name),
        'X-Auth-Expires-At': String(expiresAt),
      },
    })
  );
  return accepted[accepted.length - 1].socket;
}

async function connectEveryone(): Promise<void> {
  ana = await connect('id-ana', 'Ana');
  viewer = await connect('id-viewer');
}

async function disconnect(socket: FakeSocket): Promise<void> {
  accepted = accepted.filter((a) => a.socket !== socket);
  await hub.webSocketClose(socket as unknown as HubSocket);
}

async function sayRaw(raw: string, sender = ana): Promise<void> {
  await hub.webSocketMessage(sender as unknown as HubSocket, raw);
}

function say(message: Record<string, unknown>, sender = ana): Promise<void> {
  return sayRaw(JSON.stringify(message), sender);
}

function sharePosition(
  overrides: Record<string, unknown> = {},
  sender = ana
): Promise<void> {
  return say(
    { t: 'pos', ...LIBRARY, acc: 8.4, ts: START, ...overrides },
    sender
  );
}

/** Fires the pending alarm and returns what the recipient received, if anything. */
async function nextSnapshot(
  recipient = ana
): Promise<Record<string, unknown> | undefined> {
  recipient.sent.length = 0;
  if (alarmAt === null) return undefined;
  alarmAt = null;
  await hub.alarm();
  return recipient.sent[0];
}

beforeEach(async () => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date', 'setTimeout'], now: START });
  hub = createHub();
  await connectEveryone();
});

test('an accepted position is rounded and shared anonymously', async () => {
  await sharePosition();
  assert.deepEqual(await nextSnapshot(), {
    t: 'snap',
    ts: START,
    n: 1,
    p: [[31.86481, -116.66721]],
    acc: [8],
    me: 0,
  });
});

test('a connected person who is not sharing sees the people who share', async () => {
  await sharePosition();
  await say({ t: 'name', show: true });
  assert.deepEqual(await nextSnapshot(viewer), {
    t: 'snap',
    ts: START,
    n: 1,
    p: [[31.86481, -116.66721]],
    acc: [8],
    names: ['Ana'],
  });
});

test('a person outside the campus sees the others without being seen', async () => {
  await sharePosition();
  await sharePosition({ lat: 31.8667, lng: -116.5964 }, viewer);
  const seenFromOutside = await nextSnapshot(viewer);
  assert.deepEqual(seenFromOutside?.p, [[31.86481, -116.66721]]);
  assert.equal(seenFromOutside?.me, undefined);
  assert.equal(seenFromOutside?.n, 1);
});

test('a person who stops sharing still sees the others', async () => {
  await sharePosition();
  await sharePosition({ lat: 31.8643 }, viewer);
  assert.equal(((await nextSnapshot())?.p as unknown[]).length, 2);
  await say({ t: 'stop' });
  const snapshot = await nextSnapshot();
  assert.deepEqual(snapshot?.p, [[31.8643, -116.66721]]);
  assert.equal(snapshot?.me, undefined);
});

const rejectedPositions: [string, Record<string, unknown>][] = [
  ['outside the geofence', { lat: 31.8667, lng: -116.5964 }],
  ['with an accuracy radius above 50 m', { acc: 50.1 }],
  ['with a negative accuracy', { acc: -1 }],
  ['without an accuracy', { acc: undefined }],
  ['with a non-numeric coordinate', { lat: '31.8648' }],
];

for (const [name, overrides] of rejectedPositions) {
  test(`rejects a position ${name}`, async () => {
    await sharePosition(overrides);
    assert.equal(await nextSnapshot(), undefined);
  });
}

test('a rejected position does not delay the next valid one', async () => {
  await sharePosition({ acc: 51 });
  await sharePosition({ acc: 50 });
  assert.deepEqual((await nextSnapshot())?.acc, [50]);
});

test('positions are accepted at most every 5 seconds', async () => {
  await sharePosition();
  mock.timers.setTime(START + 4999);
  await sharePosition({ lat: 31.8643 });
  assert.deepEqual((await nextSnapshot())?.p, [[31.86481, -116.66721]]);

  mock.timers.setTime(START + 5000);
  await sharePosition({ lat: 31.8643 });
  assert.deepEqual((await nextSnapshot())?.p, [[31.8643, -116.66721]]);
});

test('a position expires after 45 seconds', async () => {
  await sharePosition();
  await nextSnapshot();
  mock.timers.setTime(START + 44_999);
  assert.equal(await nextSnapshot(), undefined);
  mock.timers.setTime(START + 45_000);
  assert.equal((await nextSnapshot())?.n, 0);
});

test('the name is shown only while the person chooses to', async () => {
  await sharePosition();
  await say({ t: 'name', show: true });
  assert.deepEqual((await nextSnapshot())?.names, ['Ana']);
  await say({ t: 'name', show: false });
  const snapshot = await nextSnapshot();
  assert.equal(snapshot?.n, 1);
  assert.equal(snapshot?.names, undefined);
});

test('stopping removes the position for the others', async () => {
  await sharePosition();
  await sharePosition({ lat: 31.8643 }, viewer);
  await say({ t: 'stop' });
  assert.deepEqual((await nextSnapshot(viewer))?.p, [[31.8643, -116.66721]]);
});

test('a position is sent in a snapshot 3 seconds later', async () => {
  await sharePosition();
  assert.equal(alarmAt, START + 3000);
});

test('the hub goes idle when nobody shares', async () => {
  await sharePosition();
  await nextSnapshot();
  assert.notEqual(alarmAt, null);
  await say({ t: 'stop' });
  await nextSnapshot();
  assert.equal(alarmAt, null);
});

test('a person who connects receives the current snapshot immediately', async () => {
  await sharePosition();
  const newcomer = await connect('id-newcomer');
  assert.deepEqual(newcomer.sent, [
    { t: 'snap', ts: START, n: 1, p: [[31.86481, -116.66721]], acc: [8] },
  ]);
});

test('disconnecting removes the position', async () => {
  await sharePosition();
  assert.equal((await nextSnapshot(viewer))?.n, 1);
  await disconnect(ana);
  assert.equal((await nextSnapshot(viewer))?.n, 0);
});

test('an expired session is closed instead of receiving a snapshot', async () => {
  const expiring = await connect('id-expiring', '', START + 3000);
  await sharePosition();
  await sharePosition({}, expiring);
  mock.timers.tick(3000);
  assert.equal((await nextSnapshot())?.n, 1);
  assert.equal(expiring.closeCode, 4003);
  assert.deepEqual(expiring.sent, []);
});

test('an expired session can no longer share a position', async () => {
  const expiring = await connect('id-expiring', '', START + 3000);
  mock.timers.tick(3000);
  await sharePosition({}, expiring);
  assert.equal(expiring.closeCode, 4003);
  await sharePosition();
  assert.equal((await nextSnapshot())?.n, 1);
});

test('a new connection closes the previous one and removes its position', async () => {
  await sharePosition();
  const previous = ana;
  ana = await connect('id-ana', 'Ana');
  assert.equal(previous.closeCode, 4001);
  assert.equal(viewer.closeCode, null);
  assert.equal((await nextSnapshot(viewer))?.n, 0);
});

test('a replaced connection can no longer share a position', async () => {
  const previous = ana;
  ana = await connect('id-ana', 'Ana');
  await sharePosition({}, previous);
  assert.equal(await nextSnapshot(), undefined);
});

test('a new connection does not show the name until the person chooses to', async () => {
  await say({ t: 'name', show: true });
  ana = await connect('id-ana', 'Ana');
  await sharePosition();
  const snapshot = await nextSnapshot();
  assert.equal(snapshot?.n, 1);
  assert.equal(snapshot?.names, undefined);
});

const ignoredMessages: [string, string][] = [
  ['null', 'null'],
  ['a number', '5'],
  ['malformed JSON', '{"t":'],
  [
    'a valid message over 1024 characters',
    JSON.stringify({ t: 'pos', ...LIBRARY, acc: 8, ts: START }) +
      ' '.repeat(1024),
  ],
];

for (const [name, raw] of ignoredMessages) {
  test(`ignores ${name}`, async () => {
    await sayRaw(raw);
    assert.equal(await nextSnapshot(), undefined);
  });
}

type SnapshotNotes = ({ id: string; text: string } | null)[] | undefined;

async function nextNotes(recipient = ana): Promise<SnapshotNotes> {
  return (await nextSnapshot(recipient))?.notes as SnapshotNotes;
}

async function connectReaders(count: number): Promise<FakeSocket[]> {
  const readers: FakeSocket[] = [];
  for (let i = 0; i < count; i++) {
    const reader = await connect(`id-reader-${i}`);
    await sharePosition({}, reader);
    readers.push(reader);
  }
  return readers;
}

test('a note reaches everyone who is connected', async () => {
  const [reader] = await connectReaders(1);
  await sharePosition();
  await say({ t: 'note', text: '  Estoy en la   cafetería ' });
  assert.deepEqual(
    (await nextNotes(reader))?.map((note) => note?.text ?? null),
    ['Estoy en la cafetería', null]
  );
  await say({ t: 'note', text: 'Ya me voy' });
  assert.deepEqual(
    (await nextNotes(viewer))?.map((note) => note?.text ?? null),
    ['Ya me voy', null]
  );
});

test('a note does not reveal the account or the name of its author', async () => {
  const [reader] = await connectReaders(1);
  await sharePosition();
  await say({ t: 'note', text: 'Hola' });
  const received = await nextSnapshot(reader);
  assert.equal((received?.notes as unknown[]).length, 2);
  assert.doesNotMatch(JSON.stringify(received), /id-ana|"Ana"/);
});

test('an empty note removes the previous one', async () => {
  await sharePosition();
  await say({ t: 'note', text: 'Hola' });
  assert.equal((await nextNotes())?.[0]?.text, 'Hola');
  await say({ t: 'note', text: ' ' });
  const received = await nextSnapshot();
  assert.equal(received?.n, 1);
  assert.equal(received?.notes, undefined);
});

const rejectedNotes: [string, unknown][] = [
  ['over 80 characters', 'a'.repeat(81)],
  ['that is not text', 5],
  ['with a web address', 'entra a https://example.com'],
  ['with a www address', 'mira www.ejemplo.test'],
  ['with a domain', 'sígueme en instagram.com'],
  ['with a country domain', 'entra a ejemplo.es'],
  ['with a full-width dot', 'mira ejemplo．com'],
  ['with a short link', 'escríbeme: wa.me/5216460000000'],
  ['with a domain split by an invisible character', 'mira instagram.c\u200bom'],
];

for (const [name, text] of rejectedNotes) {
  test(`rejects a note ${name}`, async () => {
    await sharePosition();
    await say({ t: 'note', text: 'Hola' });
    await say({ t: 'note', text });
    assert.equal((await nextNotes())?.[0]?.text, 'Hola');
  });
}

for (const text of [
  'a'.repeat(80),
  'Hola.Estoy en el E12, 2.5 h más',
  'Ya.comí en la cafetería',
]) {
  test(`accepts the note "${text.slice(0, 20)}"`, async () => {
    await sharePosition();
    await say({ t: 'note', text });
    assert.equal((await nextNotes())?.[0]?.text, text);
  });
}

test('stopping deletes the note, so sharing again does not show it', async () => {
  await sharePosition();
  await say({ t: 'note', text: 'Hola' });
  await say({ t: 'stop' });
  mock.timers.setTime(START + 5000);
  await sharePosition();
  const received = await nextSnapshot();
  assert.equal(received?.n, 1);
  assert.equal(received?.notes, undefined);
});

test('notes are not sent while more than 125 people share', async () => {
  const readers = await connectReaders(124);
  await sharePosition();
  await say({ t: 'note', text: 'Hola' });
  assert.ok(
    (await nextNotes(readers[0]))?.some((note) => note?.text === 'Hola')
  );

  await sharePosition({}, viewer);
  const received = await nextSnapshot(readers[0]);
  assert.equal(received?.n, 126);
  assert.equal(received?.notes, undefined);
});

test('a reported note is hidden only from the person who reports it', async () => {
  const [reporter, reader] = await connectReaders(2);
  await sharePosition();
  await say({ t: 'note', text: 'Hola' });
  const id = (await nextNotes(reporter))?.find((note) => note)?.id;
  await say({ t: 'report', id }, reporter);
  const received = await nextSnapshot(reporter);
  assert.equal(received?.n, 3);
  assert.equal(received?.notes, undefined);
  await say({ t: 'report', id }, reporter);
  await say({ t: 'report', id }, reporter);
  assert.ok((await nextNotes(reader))?.some((note) => note?.id === id));
});

test('three reports from different accounts delete the note and tell its author', async () => {
  const readers = await connectReaders(4);
  await sharePosition();
  await say({ t: 'note', text: 'Hola' });
  const id = (await nextNotes(readers[0]))?.find((note) => note)?.id;
  ana.sent.length = 0;
  await say({ t: 'report', id }, readers[0]);
  await say({ t: 'report', id }, readers[1]);
  assert.deepEqual(ana.sent, []);
  await say({ t: 'report', id }, readers[2]);
  assert.deepEqual(ana.sent, [{ t: 'note-removed' }]);
  const received = await nextSnapshot(readers[3]);
  assert.equal(received?.n, 5);
  assert.equal(received?.notes, undefined);
});

test('people who do not share can report a note', async () => {
  await sharePosition();
  await say({ t: 'note', text: 'Hola' });
  const id = (await nextNotes(viewer))?.find((note) => note)?.id;
  await say({ t: 'report', id }, viewer);
  assert.equal((await nextSnapshot(viewer))?.notes, undefined);

  ana.sent.length = 0;
  await say({ t: 'report', id }, await connect('id-b'));
  await say({ t: 'report', id }, await connect('id-c'));
  assert.deepEqual(ana.sent, [{ t: 'note-removed' }]);
});

test('the author cannot report their own note', async () => {
  await sharePosition();
  await say({ t: 'note', text: 'Hola' });
  const id = (await nextNotes())?.find((note) => note)?.id;
  await say({ t: 'report', id });
  await say({ t: 'name', show: true });
  assert.ok((await nextNotes())?.some((note) => note?.id === id));
});

test('a reported note does not reveal who reported it', async () => {
  const [reporter, reader] = await connectReaders(2);
  await sharePosition();
  await say({ t: 'note', text: 'Hola' });
  const id = (await nextNotes(reader))?.find((note) => note)?.id;
  await say({ t: 'report', id }, reporter);
  const received = await nextSnapshot(reader);
  assert.ok(
    (received?.notes as SnapshotNotes)?.some((note) => note?.id === id)
  );
  assert.doesNotMatch(JSON.stringify(received), /id-reader/);
});

test('publishing the same text again keeps the reports', async () => {
  const [reporter] = await connectReaders(1);
  await sharePosition();
  await say({ t: 'note', text: 'Hola' });
  const id = (await nextNotes(reporter))?.find((note) => note)?.id;
  await say({ t: 'report', id }, reporter);
  await say({ t: 'note', text: 'Hola' });
  const received = await nextSnapshot(reporter);
  assert.equal(received?.n, 2);
  assert.equal(received?.notes, undefined);
});

test('a note expires with the position of its author', async () => {
  await sharePosition();
  await say({ t: 'note', text: 'Hola' });
  mock.timers.setTime(START + 45_000);
  assert.equal((await nextSnapshot())?.n, 0);
  await sharePosition();
  const received = await nextSnapshot();
  assert.equal(received?.n, 1);
  assert.equal(received?.notes, undefined);
});

test('a new note stays hidden from the people who reported the author', async () => {
  const [reporter, reader] = await connectReaders(2);
  await sharePosition();
  await say({ t: 'note', text: 'Hola' });
  const id = (await nextNotes(reporter))?.find((note) => note)?.id;
  await say({ t: 'report', id }, reporter);

  await say({ t: 'note', text: 'Otra nota' });
  assert.equal((await nextSnapshot(reporter))?.notes, undefined);

  await say({ t: 'stop' });
  mock.timers.setTime(START + 5000);
  await sharePosition();
  await say({ t: 'note', text: 'Una más' });
  assert.equal((await nextSnapshot(reporter))?.notes, undefined);
  await say({ t: 'name', show: true });
  assert.ok(
    (await nextNotes(reader))?.some((note) => note?.text === 'Una más')
  );
});

test('reports of different notes of the same connection add up', async () => {
  const readers = await connectReaders(4);
  await sharePosition();
  for (const [i, text] of ['Uno', 'Dos', 'Tres'].entries()) {
    await say({ t: 'note', text });
    const id = (await nextNotes(readers[3]))?.find((note) => note)?.id;
    await say({ t: 'report', id }, readers[i]);
  }
  const received = await nextSnapshot(readers[3]);
  assert.equal(received?.n, 5);
  assert.equal(received?.notes, undefined);

  await say({ t: 'note', text: 'Cuatro' });
  assert.ok(
    (await nextNotes(readers[0]))?.some((note) => note?.text === 'Cuatro')
  );
});

test('receiving positions does not write to storage', async () => {
  await sharePosition();
  const writesToSchedule = storageWrites;
  for (let i = 0; i < 10; i++) {
    await sharePosition({}, await connect(`id-reader-${i}`));
  }
  assert.equal(storageWrites, writesToSchedule);
  assert.equal(writesToSchedule, 1);
});

test('a person who sends too many messages is disconnected and removed', async () => {
  await sharePosition();
  for (let i = 1; i < 30; i++) await say({ t: 'other' });
  assert.equal(ana.closeCode, null);
  await say({ t: 'other' });
  assert.equal(ana.closeCode, 4008);
  assert.equal(viewer.closeCode, null);
  assert.equal((await nextSnapshot(viewer))?.n, 0);
  await sharePosition({}, ana);
  assert.equal(await nextSnapshot(viewer), undefined);
});

test('the message limit starts again every 10 seconds', async () => {
  for (let i = 0; i < 30; i++) await say({ t: 'other' });
  mock.timers.setTime(START + 10_000);
  for (let i = 0; i < 30; i++) await say({ t: 'other' });
  assert.equal(ana.closeCode, null);
});

test('a blocked account can connect again after 5 minutes', async () => {
  for (let i = 0; i < 31; i++) await sayRaw('x');
  mock.timers.tick(299_999);
  const early = await connect('id-ana', 'Ana');
  assert.equal(early.closeCode, 4008);
  await sharePosition({}, early);
  assert.equal(await nextSnapshot(viewer), undefined);

  mock.timers.tick(1);
  ana = await connect('id-ana', 'Ana');
  assert.equal(ana.closeCode, null);
  await sharePosition();
  assert.equal((await nextSnapshot(viewer))?.n, 1);
});
