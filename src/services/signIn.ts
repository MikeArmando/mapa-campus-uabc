import { Hono, type Context } from 'hono';
import { deleteCookie } from 'hono/cookie';
import {
  readInstitutionalAccount,
  verifyGoogleToken,
  type GoogleTokenConfig,
} from './googleToken';
import { INSTITUTIONAL_DOMAIN } from './institutionalAccount';
import { createSignedCookie, readSignedCookie } from './signedCookie';
import type { SignInResult } from '../types/campus';

/** Sign-in and every connection are rejected if any of these is missing. */
export interface SignInConfig extends GoogleTokenConfig {
  /** Origin that the browser shows, such as `https://mapa.example.com`. */
  SITE_ORIGIN?: string;
  OIDC_AUTHORIZATION_URL?: string;
  OIDC_TOKEN_URL?: string;
  GOOGLE_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
}

export interface Session {
  userId: string;
  name: string;
  expiresAt: number;
}

interface PendingSignIn {
  state: string;
  nonce: string;
}

type SignInContext = Context<{ Bindings: SignInConfig }>;

const REQUIRED_CONFIG = [
  'SITE_ORIGIN',
  'OIDC_ISSUER',
  'OIDC_JWKS_URL',
  'OIDC_AUDIENCE',
  'OIDC_AUTHORIZATION_URL',
  'OIDC_TOKEN_URL',
  'GOOGLE_CLIENT_SECRET',
  'SESSION_SECRET',
] as const;

const PENDING_COOKIE = 'sign-in';
const PENDING_MS = 10 * 60 * 1000;
const SESSION_COOKIE = 'session';
const SESSION_MS = 60 * 60 * 1000;

function readConfig(env: SignInConfig): Required<SignInConfig> | null {
  const missing = REQUIRED_CONFIG.filter((name) => !env[name]);
  if (missing.length === 0) return env as Required<SignInConfig>;
  console.error(`Sign-in is closed. Missing: ${missing.join(', ')}`);
  return null;
}

function createSecretValue(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
    ''
  );
}

export function isSiteOrigin(
  origin: string | null | undefined,
  { SITE_ORIGIN }: SignInConfig
): boolean {
  return Boolean(SITE_ORIGIN) && origin === SITE_ORIGIN;
}

export function createSessionCookie(
  { expiresAt, ...account }: Session,
  secret: string
): Promise<string> {
  return createSignedCookie(SESSION_COOKIE, account, {
    sameSite: 'Strict',
    expiresAt,
    secret,
  });
}

export function readSession(
  cookieHeader: string | null | undefined,
  { SESSION_SECRET }: SignInConfig
): Promise<Session | null> {
  return readSignedCookie<Session>(
    cookieHeader,
    SESSION_COOKIE,
    SESSION_SECRET
  );
}

/**
 * The page says which session it shows. Another tab can change the cookie, and
 * the new account has not accepted what this page would share.
 */
export function isSessionOfPage(
  { expiresAt }: Session,
  shownExpiresAt: string | null | undefined
): boolean {
  return shownExpiresAt === String(expiresAt);
}

function returnToMap(c: SignInContext, result: SignInResult): Response {
  return c.redirect(`/?sign-in=${result}`);
}

function callbackUrl({ SITE_ORIGIN }: Required<SignInConfig>): string {
  return `${SITE_ORIGIN}/auth/callback`;
}

async function exchangeCode(
  code: string,
  config: Required<SignInConfig>
): Promise<string | null> {
  const response = await fetch(config.OIDC_TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      code,
      client_id: config.OIDC_AUDIENCE,
      client_secret: config.GOOGLE_CLIENT_SECRET,
      redirect_uri: callbackUrl(config),
      grant_type: 'authorization_code',
    }),
  });
  if (!response.ok) {
    // Only the error code, such as `invalid_client`: the rest is not logged
    const { error } = (await response.json()) as { error?: unknown };
    const reason = /^[a-z_]+$/.test(String(error)) ? error : response.status;
    console.error(`Google rejected the code exchange: ${reason}`);
    return null;
  }
  const body = (await response.json()) as { id_token?: unknown };
  return typeof body.id_token === 'string' ? body.id_token : null;
}

export const signInRoutes = new Hono<{ Bindings: SignInConfig }>();

signInRoutes.use(async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});

signInRoutes.onError((err, c) => {
  // The message of a parsing error can quote what Google sent
  console.error(`Sign-in failed: ${err.name}`);
  return returnToMap(c, 'failed');
});

signInRoutes.get('/login', async (c) => {
  const config = readConfig(c.env);
  if (!config) return returnToMap(c, 'failed');

  const pending: PendingSignIn = {
    state: createSecretValue(),
    nonce: createSecretValue(),
  };
  c.header(
    'Set-Cookie',
    await createSignedCookie(PENDING_COOKIE, pending, {
      sameSite: 'Lax',
      expiresAt: Date.now() + PENDING_MS,
      secret: config.SESSION_SECRET,
    }),
    { append: true }
  );
  const url = new URL(config.OIDC_AUTHORIZATION_URL);
  url.search = new URLSearchParams({
    client_id: config.OIDC_AUDIENCE,
    redirect_uri: callbackUrl(config),
    response_type: 'code',
    // Google sends `hd` only if the email is requested
    scope: 'openid email profile',
    hd: INSTITUTIONAL_DOMAIN,
    prompt: 'select_account',
    ...pending,
  }).toString();
  return c.redirect(url.toString());
});

signInRoutes.get('/callback', async (c) => {
  const config = readConfig(c.env);
  if (!config) return returnToMap(c, 'failed');

  const pending = await readSignedCookie<PendingSignIn>(
    c.req.header('Cookie'),
    PENDING_COOKIE,
    config.SESSION_SECRET
  );
  deleteCookie(c, PENDING_COOKIE, { prefix: 'host' });
  const { state, code, error } = c.req.query();
  if (!pending || state !== pending.state) {
    console.error(
      `Sign-in rejected: ${pending ? 'another state' : 'the sign-in cookie is missing or expired'}`
    );
    return returnToMap(c, 'failed');
  }
  if (error === 'access_denied') return returnToMap(c, 'cancelled');
  if (!code) return returnToMap(c, 'failed');

  const idToken = await exchangeCode(code, config);
  const claims =
    idToken && (await verifyGoogleToken(idToken, pending.nonce, config));
  if (!claims) {
    if (idToken) console.error('Sign-in rejected: the ID token is not valid');
    return returnToMap(c, 'failed');
  }

  const account = readInstitutionalAccount(claims);
  if (!account) return returnToMap(c, 'account');

  c.header(
    'Set-Cookie',
    await createSessionCookie(
      { ...account, expiresAt: Date.now() + SESSION_MS },
      config.SESSION_SECRET
    ),
    { append: true }
  );
  return returnToMap(c, 'ok');
});

signInRoutes.get('/session', async (c) => {
  const session = await readSession(c.req.header('Cookie'), c.env);
  return c.json(
    session && { name: session.name, expiresAt: session.expiresAt }
  );
});

signInRoutes.post('/logout', (c) => {
  if (!isSiteOrigin(c.req.header('Origin'), c.env)) {
    return c.text('Origin not allowed', 403);
  }
  deleteCookie(c, SESSION_COOKIE, { prefix: 'host' });
  return c.body(null, 204);
});
