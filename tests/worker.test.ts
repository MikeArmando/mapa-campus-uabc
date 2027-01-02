import assert from 'node:assert/strict';
import { once } from 'node:events';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, afterEach, before, beforeEach, mock, test } from 'node:test';
import worker, { type Env } from '../cloudflare/worker';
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

const ORIGIN = 'https://mapa.example.com';
const HOUR_MS = 3_600_000;

let google: http.Server;
let env: Env;
let forwarded: Request[];

async function send(
  path: string,
  init?: RequestInit,
  overrides: Partial<Env> = {}
): Promise<Response> {
  return worker.fetch(new Request(ORIGIN + path, init), {
    ...env,
    ...overrides,
  });
}

function signIn(options?: SignInOptions): Promise<Response> {
  return signInWithGoogle(send, options);
}

interface ConnectOptions extends Partial<Env> {
  origin?: string;
  /** By default, the one of a page that shows the session of the cookie. */
  path?: string;
}

async function connect(
  cookie: string,
  { origin = ORIGIN, path, ...overrides }: ConnectOptions = {}
): Promise<Response> {
  const headers = new Headers({ Upgrade: 'websocket', Cookie: cookie });
  if (origin) headers.set('Origin', origin);
  path ??= await presencePath(send, cookie);
  return send(path, { headers }, overrides);
}

before(async () => {
  google = createFakeGoogle().listen(0, '127.0.0.1');
  await once(google, 'listening');
  const { port } = google.address() as AddressInfo;
  const googleUrl = `http://127.0.0.1:${port}`;
  env = {
    PRESENCE_HUB: {
      idFromName: (name) => name,
      get: () => ({
        fetch: async (input, init) => {
          forwarded.push(new Request(input, init));
          return new Response(null, { status: 200 });
        },
      }),
    },
    SITE_ORIGIN: ORIGIN,
    OIDC_ISSUER: 'https://accounts.google.com',
    OIDC_AUDIENCE: TEST_CLIENT_ID,
    OIDC_AUTHORIZATION_URL: `${googleUrl}/auth`,
    OIDC_TOKEN_URL: `${googleUrl}/token`,
    OIDC_JWKS_URL: `${googleUrl}/certs`,
    GOOGLE_CLIENT_SECRET: TEST_CLIENT_SECRET,
    SESSION_SECRET: 'test-session-secret',
  };
});

beforeEach(() => {
  forwarded = [];
  mock.method(console, 'error', () => {});
});

afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

after(() => {
  google.close();
});

test('signing in asks Google for a UABC account and returns to the site', async () => {
  const response = await send('/auth/login');
  assert.equal(response.status, 302);
  const { searchParams } = new URL(response.headers.get('Location') ?? '');
  assert.equal(searchParams.get('hd'), 'uabc.edu.mx');
  assert.equal(searchParams.get('scope'), 'openid email profile');
  assert.equal(searchParams.get('response_type'), 'code');
  assert.equal(searchParams.get('redirect_uri'), `${ORIGIN}/auth/callback`);
});

test('the page cannot read the cookies and other sites cannot use the session', async () => {
  const [pending] = (await send('/auth/login')).headers.getSetCookie();
  assert.match(pending, /^__Host-/);
  for (const attribute of [
    /; HttpOnly/,
    /; Secure/,
    /; Path=\/(;|$)/,
    /; SameSite=Lax/,
  ]) {
    assert.match(pending, attribute);
  }
  const session = (await signIn()).headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith('__Host-session='));
  assert.ok(session);
  for (const attribute of [
    /; HttpOnly/,
    /; Secure/,
    /; Path=\/(;|$)/,
    /; SameSite=Strict/,
  ]) {
    assert.match(session, attribute);
  }
});

test('neither the browser nor the hub receives the email or the token', async () => {
  const email = 'alguien@uabc.edu.mx';
  const callback = await signIn({ email });
  assert.equal(callback.headers.get('Location'), '/?sign-in=ok');
  const cookie = cookiesOf(callback);
  const session = await send('/auth/session', { headers: { Cookie: cookie } });
  await connect(cookie);
  assert.equal(forwarded.length, 1);
  assert.equal(forwarded[0].headers.get('X-Auth-User'), 'id-alguien');
  assert.equal(forwarded[0].headers.get('Cookie'), null);

  const received = decodeURIComponent(
    JSON.stringify([
      ...callback.headers,
      await callback.text(),
      await session.text(),
      forwarded[0].url,
      ...forwarded[0].headers,
    ])
  );
  assert.ok(received.includes('id-alguien'));
  assert.ok(!received.includes(email));
  assert.ok(!received.includes('eyJ'), 'a JWT starts with eyJ');
});

test('the page learns only the given name and when the session ends', async () => {
  mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  const callback = await signIn({
    claims: { given_name: 'José', name: 'José Núñez' },
  });
  const cookie = cookiesOf(callback);
  const response = await send('/auth/session', { headers: { Cookie: cookie } });
  assert.deepEqual(await response.json(), {
    name: 'José',
    expiresAt: 1_800_000_000_000 + HOUR_MS,
  });
  await connect(cookie);
  const { headers } = forwarded[0];
  assert.equal(decodeURIComponent(headers.get('X-Auth-Name') ?? ''), 'José');
  assert.equal(
    headers.get('X-Auth-Expires-At'),
    String(1_800_000_000_000 + HOUR_MS)
  );
});

test('the page of someone who has not signed in learns that there is no session', async () => {
  const response = await send('/auth/session');
  assert.equal(response.status, 200);
  assert.equal(await response.json(), null);
});

const now = () => Math.floor(Date.now() / 1000);
const rejected: [string, string, SignInOptions][] = [
  ['a personal Google account', 'account', { email: 'ana@gmail.com' }],
  [
    'a personal Google account that uses a UABC email',
    'account',
    { claims: { hd: null } },
  ],
  [
    'an account of another organization',
    'account',
    { email: 'ana@example.com' },
  ],
  ['an unverified email', 'account', { claims: { email_verified: false } }],
  [
    'a token that does not say if the email is verified',
    'account',
    { claims: { email_verified: null } },
  ],
  ['a token issued for another app', 'failed', { claims: { aud: 'other' } }],
  ['another issuer', 'failed', { claims: { iss: 'https://evil.example.com' } }],
  ['an expired token', 'failed', { claims: { exp: now() - 1 } }],
  ['a token signed with another key', 'failed', { isForged: true }],
  ['a token with another nonce', 'failed', { claims: { nonce: 'other' } }],
  ['a token without a nonce', 'failed', { claims: { nonce: null } }],
  ['another state', 'failed', { returned: { state: 'other' } }],
  ['a missing code', 'failed', { returned: { code: '' } }],
  ['a malformed code', 'failed', { returned: { code: 'x' } }],
  [
    'a browser that did not start the sign-in',
    'failed',
    { editCookies: () => '' },
  ],
  [
    'an altered sign-in cookie',
    'failed',
    { editCookies: (cookies) => cookies.replace('state', 'stat3') },
  ],
  [
    'a person who cancels',
    'cancelled',
    { returned: { error: 'access_denied' } },
  ],
];

for (const [name, result, options] of rejected) {
  test(`does not create a session for ${name}`, async () => {
    const response = await signIn(options);
    assert.equal(response.headers.get('Location'), `/?sign-in=${result}`);
    assert.equal(cookiesOf(response), '');
  });
}

test('a sign-in that takes more than ten minutes is rejected', async () => {
  mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const response = await signIn({
    editCookies: (cookies) => {
      mock.timers.tick(10 * 60 * 1000);
      return cookies;
    },
  });
  assert.equal(response.headers.get('Location'), '/?sign-in=failed');
});

test('connections without a valid session are rejected', async () => {
  const cookie = cookiesOf(await signIn());
  const pending = cookiesOf(await send('/auth/login'));
  for (const invalid of [
    '',
    '__Host-session=not-a-cookie',
    cookie.replace('id-ana', 'id-eva'),
    cookie.replace('__Host-session', 'session'),
    pending.replace('__Host-sign-in', '__Host-session'),
  ]) {
    assert.notEqual(invalid, cookie);
    assert.equal((await connect(invalid)).status, 401);
  }
  assert.equal(
    (await connect(cookie, { SESSION_SECRET: 'other' })).status,
    401
  );
  assert.equal(forwarded.length, 0);
  assert.equal((await connect(cookie)).status, 200);
});

test('a page that shows another session cannot connect', async () => {
  mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const ana = cookiesOf(await signIn());
  const path = await presencePath(send, ana);
  mock.timers.tick(1000);
  const eva = cookiesOf(await signIn({ email: 'eva@uabc.edu.mx' }));
  const anaAgain = cookiesOf(await signIn());
  for (const cookie of [eva, anaAgain]) {
    assert.equal((await connect(cookie, { path })).status, 401);
    assert.equal((await connect(cookie, { path: '/ws' })).status, 401);
  }
  assert.equal(forwarded.length, 0);
  assert.equal((await connect(ana, { path })).status, 200);
});

test('a session ends after one hour', async () => {
  mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const cookie = cookiesOf(await signIn());
  mock.timers.tick(HOUR_MS - 1);
  assert.equal((await connect(cookie)).status, 200);
  mock.timers.tick(1);
  assert.equal((await connect(cookie)).status, 401);
});

test('connections from unknown, missing and unconfigured origins are rejected', async () => {
  const cookie = cookiesOf(await signIn());
  for (const options of [
    { origin: 'https://evil.example.com' },
    { origin: '' },
    { SITE_ORIGIN: undefined },
  ]) {
    assert.equal((await connect(cookie, options)).status, 403);
  }
});

test('signing out deletes the session cookie only when the site asks', async () => {
  const signOut = (origin: string) =>
    send('/auth/logout', { method: 'POST', headers: { Origin: origin } });
  const other = await signOut('https://evil.example.com');
  assert.equal(other.status, 403);
  assert.deepEqual(other.headers.getSetCookie(), []);

  const [deleted] = (await signOut(ORIGIN)).headers.getSetCookie();
  assert.match(deleted, /^__Host-session=;.*Max-Age=0/);
});

test('nobody can sign in while a setting is missing', async () => {
  for (const name of [
    'SITE_ORIGIN',
    'OIDC_ISSUER',
    'OIDC_AUDIENCE',
    'GOOGLE_CLIENT_SECRET',
    'SESSION_SECRET',
  ]) {
    const response = await send('/auth/login', {}, { [name]: undefined });
    assert.equal(response.headers.get('Location'), '/?sign-in=failed', name);
    assert.deepEqual(response.headers.getSetCookie(), []);
  }
});

test('the log says why Google rejected the code', async () => {
  const log = mock.method(console, 'error', () => {});
  await signIn({ returned: { code: 'x' } });
  assert.match(String(log.mock.calls[0].arguments[0]), /invalid_grant/);
});

test('the logs do not contain the email, the token or the secrets', async () => {
  const log = mock.method(console, 'error', () => {});
  for (const [, , options] of rejected) await signIn(options);
  await send('/auth/login', {}, { SITE_ORIGIN: undefined });
  const logged = JSON.stringify(log.mock.calls.map((call) => call.arguments));
  assert.ok(log.mock.callCount() > 0);
  assert.doesNotMatch(logged, /@|eyJ|test-client-secret|test-session-secret/);
});
