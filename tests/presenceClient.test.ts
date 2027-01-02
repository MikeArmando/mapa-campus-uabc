import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import {
  PresenceClient,
  type PresenceFeedback,
} from '../src/services/presenceClient';
import type { PresenceSnapshot } from '../src/types/campus';

const START = 1_800_000_000_000;
const SESSION_ENDS_AT = START + 3_600_000;
const LIBRARY = { latitude: 31.864812345, longitude: -116.667212345 };
/** Longer than any wait between two connection attempts. */
const RECONNECT_WAIT_MS = 60_000;

class FakeWebSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  readyState = FakeWebSocket.CONNECTING;
  readonly sent: Record<string, unknown>[] = [];

  constructor(
    readonly url: string,
    readonly protocols?: string[]
  ) {
    super();
    socket = this;
  }

  open(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.dispatchEvent(new Event('open'));
  }

  receive(data: string): void {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }

  /** The connection ends because of the server or the network. */
  drop(code: number): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.dispatchEvent(Object.assign(new Event('close'), { code }));
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }

  close(): void {}
}

let socket: FakeWebSocket;
let client: PresenceClient;
let feedback: PresenceFeedback[];
let snapshots: PresenceSnapshot[];
let removedNotes: number;
let expiredSessions: number;
let statusDetail: string;
let reportPosition: PositionCallback | null;
let reportError: PositionErrorCallback | null;
let page: EventTarget & { visibilityState: string };

function setGlobal(name: string, value: unknown): void {
  Object.defineProperty(globalThis, name, { value, configurable: true });
}

function locate(coords: Record<string, number> = {}): void {
  reportPosition?.({
    coords: { ...LIBRARY, accuracy: 8.4, ...coords },
  } as unknown as GeolocationPosition);
}

function setVisibility(state: 'visible' | 'hidden'): void {
  page.visibilityState = state;
  page.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  mock.timers.enable({ apis: ['Date', 'setTimeout'], now: START });
  reportPosition = null;
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  setGlobal('document', page);
  setGlobal(
    'window',
    Object.assign(new EventTarget(), {
      location: { protocol: 'https:', host: 'mapa.example.com' },
      setTimeout,
      clearTimeout,
    })
  );
  setGlobal('navigator', {
    geolocation: {
      watchPosition: (
        onPosition: PositionCallback,
        onError: PositionErrorCallback
      ) => {
        reportPosition = onPosition;
        reportError = onError;
        return 1;
      },
      clearWatch: () => {
        reportPosition = null;
      },
    },
  });
  setGlobal('WebSocket', FakeWebSocket);

  feedback = [];
  snapshots = [];
  removedNotes = 0;
  expiredSessions = 0;
  statusDetail = '';
  client = new PresenceClient({
    onFeedback: (f) => feedback.push(f),
    onSnapshot: (s) => snapshots.push(s),
    onNoteRemoved: () => removedNotes++,
    onSessionExpired: () => expiredSessions++,
    onStatusChange: (_, detail = '') => {
      statusDetail = detail;
    },
  });
  client.connect(SESSION_ENDS_AT);
  socket.open();
});

afterEach(() => {
  client.dispose();
  mock.timers.reset();
});

test('every connection says only which session the page shows', () => {
  const lost = socket;
  lost.drop(1006);
  mock.timers.tick(RECONNECT_WAIT_MS);
  assert.notEqual(socket, lost);
  for (const { url, protocols } of [lost, socket]) {
    assert.equal(url, `wss://mapa.example.com/ws?session=${SESSION_ENDS_AT}`);
    assert.equal(protocols, undefined);
  }
});

test('nothing is located or sent until the person shares', () => {
  assert.equal(reportPosition, null);
  assert.deepEqual(socket.sent, []);
});

test('a shared position is rounded and sent at most every 5 seconds', () => {
  client.startSharing();
  locate();
  mock.timers.setTime(START + 4999);
  locate();
  assert.deepEqual(socket.sent, [
    { t: 'pos', lat: 31.86481, lng: -116.66721, acc: 8, ts: START },
  ]);
  mock.timers.setTime(START + 5000);
  locate();
  assert.equal(socket.sent.length, 2);
});

function sentPositions(): number {
  return socket.sent.filter(({ t }) => t === 'pos').length;
}

/** Runs repeating timers on time; one long tick would delay them. */
function waitSeconds(seconds: number): void {
  for (let i = 0; i < seconds; i++) mock.timers.tick(1000);
}

test('the position of a person who stays still does not expire', () => {
  client.startSharing();
  locate();
  waitSeconds(60);
  assert.equal(sentPositions(), 5);
});

const POSITION_ENDS: Record<string, () => void> = {
  'the page is hidden': () => setVisibility('hidden'),
  'the person stops': () => client.stopSharing(),
  'the person leaves the campus': () =>
    locate({ latitude: 31.8667, longitude: -116.5964 }),
  'the signal is weak': () => locate({ accuracy: 80 }),
  'the location fails': () =>
    reportError?.({
      code: 2,
      PERMISSION_DENIED: 1,
      TIMEOUT: 3,
    } as GeolocationPositionError),
};

for (const [reason, end] of Object.entries(POSITION_ENDS)) {
  test(`the last position is not sent again after ${reason}`, () => {
    client.startSharing();
    locate();
    end();
    waitSeconds(60);
    assert.equal(sentPositions(), 1);
  });
}

test('a device that wakes up does not send its old position', () => {
  client.startSharing();
  locate();
  mock.timers.setTime(START + 3_600_000);
  waitSeconds(60);
  assert.equal(sentPositions(), 1);
  locate();
  assert.equal(sentPositions(), 2);
});

test('inaccurate or outside locations are not sent', () => {
  client.startSharing();
  locate({ accuracy: 50.1 });
  locate({ latitude: 31.8667, longitude: -116.5964 });
  assert.deepEqual(socket.sent, []);
  assert.deepEqual(
    feedback.map((f) => f.kind),
    ['low_accuracy', 'outside_campus']
  );
});

test('hiding the page pauses sharing until it is visible again', () => {
  client.startSharing();
  locate();
  setVisibility('hidden');
  assert.equal(reportPosition, null);
  assert.deepEqual(socket.sent.at(-1), { t: 'stop' });
  assert.equal(feedback.at(-1)?.kind, 'paused_background');

  setVisibility('visible');
  locate();
  assert.equal(socket.sent.at(-1)?.t, 'pos');
});

test('sharing from a hidden page waits until it is visible', () => {
  setVisibility('hidden');
  client.startSharing();
  assert.equal(reportPosition, null);
  setVisibility('visible');
  assert.notEqual(reportPosition, null);
});

test('stopping hides the position and turns the name off', () => {
  client.startSharing();
  client.setShowName(true);
  client.stopSharing();
  assert.equal(reportPosition, null);
  assert.deepEqual(socket.sent, [
    { t: 'name', show: true },
    { t: 'stop' },
    { t: 'name', show: false },
  ]);
});

test('denying the location permission stops sharing', () => {
  client.startSharing();
  reportError?.({
    code: 1,
    PERMISSION_DENIED: 1,
    TIMEOUT: 3,
  } as GeolocationPositionError);
  assert.equal(reportPosition, null);
  assert.deepEqual(socket.sent, [{ t: 'stop' }]);
  assert.equal(feedback.at(-1)?.kind, 'permission_denied');
});

test('delivers each snapshot and ignores malformed messages', () => {
  const snapshot = { t: 'snap', ts: START, n: 3, p: [] };
  socket.receive('{"t":');
  socket.receive('{"t":"other"}');
  socket.receive(JSON.stringify(snapshot));
  assert.deepEqual(snapshots, [snapshot]);
});

test('a reported note disappears at once and stays hidden', () => {
  const [reported, other] = ['a', 'b'].map((id) => ({ id, text: id }));
  const snapshot = JSON.stringify({
    t: 'snap',
    ts: START,
    n: 2,
    p: [
      [LIBRARY.latitude, LIBRARY.longitude],
      [LIBRARY.latitude, LIBRARY.longitude],
    ],
    notes: [reported, other],
  });
  socket.receive(snapshot);
  assert.deepEqual(snapshots.at(-1)?.notes, [reported, other]);

  client.reportNote(reported.id);
  assert.deepEqual(socket.sent, [{ t: 'report', id: reported.id }]);
  assert.deepEqual(snapshots.at(-1)?.notes, [null, other]);

  socket.receive(snapshot);
  assert.equal(snapshots.length, 3);
  assert.deepEqual(snapshots.at(-1)?.notes, [null, other]);
});

test('a note that could not be reported stays visible', () => {
  const note = { id: 'a', text: 'a' };
  const snapshot = { t: 'snap', ts: START, n: 1, p: [[0, 0]], notes: [note] };
  socket.receive(JSON.stringify(snapshot));
  socket.drop(1006);
  assert.equal(client.reportNote(note.id), false);
  assert.deepEqual(snapshots.at(-1)?.notes, [note]);
});

test('sharing continues with the chosen name after a lost connection', () => {
  client.startSharing();
  client.setShowName(true);
  const lost = socket;
  lost.drop(1006);
  mock.timers.tick(RECONNECT_WAIT_MS);
  assert.notEqual(socket, lost);

  socket.open();
  locate();
  assert.deepEqual(
    socket.sent.map(({ t, show }) => ({ t, show })),
    [
      { t: 'name', show: true },
      { t: 'pos', show: undefined },
    ]
  );
});

test('a position read without a connection is sent as soon as there is one', () => {
  socket.drop(1006);
  client.startSharing();
  mock.timers.tick(RECONNECT_WAIT_MS);
  locate();
  assert.deepEqual(socket.sent, []);

  socket.open();
  assert.deepEqual(
    socket.sent.map(({ t }) => t),
    ['pos']
  );
});

test('a device that wakes up without a connection does not send its old position', () => {
  socket.drop(1006);
  client.startSharing();
  mock.timers.tick(RECONNECT_WAIT_MS);
  locate();
  mock.timers.setTime(Date.now() + 60_000);

  socket.open();
  assert.deepEqual(socket.sent, []);
});

test('a session replaced by another tab stops sharing and stays closed', () => {
  client.startSharing();
  const replaced = socket;
  replaced.drop(4001);
  assert.equal(reportPosition, null);
  mock.timers.tick(RECONNECT_WAIT_MS);
  assert.equal(socket, replaced);
  assert.equal(client.getStatus(), 'disconnected');
});

test('an expired session stops sharing, stays closed and is reported', () => {
  client.startSharing();
  const closed = socket;
  socket.drop(4003);
  assert.equal(reportPosition, null);
  assert.equal(expiredSessions, 1);
  mock.timers.tick(RECONNECT_WAIT_MS);
  assert.equal(socket, closed);
});

test('the note comes back after a pause or a lost connection', () => {
  client.startSharing();
  client.setNote('Hola');
  assert.deepEqual(socket.sent, [{ t: 'note', text: 'Hola' }]);

  setVisibility('hidden');
  setVisibility('visible');
  assert.deepEqual(socket.sent.slice(1), [
    { t: 'stop' },
    { t: 'note', text: 'Hola' },
  ]);

  socket.drop(1006);
  mock.timers.tick(RECONNECT_WAIT_MS);
  socket.open();
  assert.deepEqual(socket.sent, [{ t: 'note', text: 'Hola' }]);
});

test('the note is sent again when the position comes back after a gap', () => {
  client.startSharing();
  locate();
  client.setNote('Hola');
  mock.timers.setTime(START + 5000);
  locate();
  assert.equal(socket.sent.filter(({ t }) => t === 'note').length, 1);

  mock.timers.setTime(START + 50_000);
  locate();
  assert.deepEqual(
    socket.sent.slice(-2).map(({ t }) => t),
    ['note', 'pos']
  );
});

test('stopping forgets the note', () => {
  client.startSharing();
  client.setNote('Hola');
  client.stopSharing();
  socket.drop(1006);
  mock.timers.tick(RECONNECT_WAIT_MS);
  socket.open();
  client.startSharing();
  assert.deepEqual(socket.sent, []);
});

test('a note removed by reports is not sent again', () => {
  client.startSharing();
  client.setNote('Hola');
  socket.receive('{"t":"note-removed"}');
  assert.equal(removedNotes, 1);
  socket.drop(1006);
  mock.timers.tick(RECONNECT_WAIT_MS);
  socket.open();
  assert.deepEqual(socket.sent, []);
});

test('a connection closed for too many messages stays closed', () => {
  client.startSharing();
  const closed = socket;
  closed.drop(4008);
  assert.equal(reportPosition, null);
  mock.timers.tick(RECONNECT_WAIT_MS);
  assert.equal(socket, closed);
  assert.match(statusDetail, /demasiados mensajes/);
});
