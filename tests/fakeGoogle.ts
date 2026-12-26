import crypto from 'node:crypto';
import http from 'node:http';

export const TEST_CLIENT_ID = 'test-client.apps.googleusercontent.com';
export const TEST_CLIENT_SECRET = 'test-client-secret';

const KID = 'fake-google';
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const otherKey = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

interface Authorization {
  email: string;
  nonce: string;
  redirectUri: string;
  /** Claims that replace the ones of the token; null removes one. */
  claims?: Record<string, unknown>;
  isForged?: boolean;
}

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function createToken({
  email,
  nonce,
  claims,
  isForged,
}: Authorization): string {
  const [name, domain] = email.split('@');
  const payload: Record<string, unknown> = {
    iss: 'https://accounts.google.com',
    aud: TEST_CLIENT_ID,
    sub: `id-${name}`,
    nonce,
    email,
    email_verified: true,
    given_name: name,
    // Like Google, only the accounts of an organization have it
    hd: domain === 'gmail.com' ? undefined : domain,
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...claims,
  };
  for (const [claim, value] of Object.entries(payload)) {
    if (value === null) delete payload[claim];
  }
  const header = { alg: 'RS256', kid: KID, typ: 'JWT' };
  const signingInput = `${encode(header)}.${encode(payload)}`;
  const signature = crypto
    .sign(
      'RSA-SHA256',
      Buffer.from(signingInput),
      isForged ? otherKey.privateKey : privateKey
    )
    .toString('base64url');
  return `${signingInput}.${signature}`;
}

/** The code carries what Google would remember, so the server keeps no state. */
export function createCode(authorization: Authorization): string {
  return encode(authorization);
}

async function readForm(req: http.IncomingMessage): Promise<URLSearchParams> {
  let body = '';
  for await (const chunk of req) body += chunk;
  return new URLSearchParams(body);
}

function decodeCode(code: string): Authorization | null {
  try {
    return JSON.parse(Buffer.from(code, 'base64url').toString());
  } catch {
    return null;
  }
}

function exchange(form: URLSearchParams): string | null {
  const authorization = decodeCode(form.get('code') ?? '');
  if (!authorization) return null;
  const isValid =
    form.get('grant_type') === 'authorization_code' &&
    form.get('client_id') === TEST_CLIENT_ID &&
    form.get('client_secret') === TEST_CLIENT_SECRET &&
    form.get('redirect_uri') === authorization.redirectUri;
  return isValid ? createToken(authorization) : null;
}

/** Serves an account page at `/auth`, tokens at `/token` and keys at `/certs`. */
export function createFakeGoogle(): http.Server {
  const keys = [{ ...publicKey.export({ format: 'jwk' }), kid: KID }];
  return http.createServer(async (req, res) => {
    const { pathname, searchParams } = new URL(
      req.url ?? '/',
      'http://localhost'
    );
    const param = (name: string) => searchParams.get(name) ?? '';

    if (pathname === '/auth') {
      const hidden = ['redirect_uri', 'state', 'nonce']
        .map(
          (name) =>
            `<input type="hidden" name="${name}" value="${param(name)}">`
        )
        .join('');
      res.setHeader('Content-Type', 'text/html');
      res.end(
        `<form action="/approve">${hidden}<input name="email" aria-label="Email"><button>Continue</button></form>`
      );
    } else if (pathname === '/approve') {
      const redirectUri = param('redirect_uri');
      const url = new URL(redirectUri);
      url.searchParams.set('state', param('state'));
      url.searchParams.set(
        'code',
        createCode({
          email: param('email'),
          nonce: param('nonce'),
          redirectUri,
        })
      );
      res.writeHead(302, { Location: url.toString() }).end();
    } else if (pathname === '/token') {
      const idToken = exchange(await readForm(req));
      res.statusCode = idToken ? 200 : 400;
      res.end(
        JSON.stringify(
          idToken
            ? { id_token: idToken, access_token: 'access' }
            : { error: 'invalid_grant', error_description: 'ana@uabc.edu.mx' }
        )
      );
    } else {
      res.end(JSON.stringify({ keys }));
    }
  });
}
