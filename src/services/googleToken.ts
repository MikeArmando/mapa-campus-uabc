import { INSTITUTIONAL_DOMAIN } from './institutionalAccount';
import { normalizeDisplayName } from './presenceSnapshot';

/** Sign-in is rejected if any of these is missing. */
export interface GoogleTokenConfig {
  OIDC_ISSUER?: string;
  OIDC_JWKS_URL?: string;
  OIDC_AUDIENCE?: string;
}

export interface InstitutionalAccount {
  userId: string;
  name: string;
}

interface JwtHeader {
  alg?: string;
  kid?: string;
}

export interface GoogleClaims {
  sub: string;
  nonce?: string;
  given_name?: string;
  email_verified?: boolean;
  hd?: string;
  iss?: string;
  aud?: string;
  exp?: number;
}

interface JwkKey extends JsonWebKey {
  kid?: string;
  alg?: string;
}

let cachedJwks: { url: string; fetchedAt: number; keys: JwkKey[] } | null =
  null;
const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;

function base64UrlToUint8Array(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJwtPart<T>(part: string): T | null {
  try {
    const text = new TextDecoder().decode(base64UrlToUint8Array(part));
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function fetchJwks(jwksUrl: string): Promise<JwkKey[]> {
  const now = Date.now();
  if (
    cachedJwks &&
    cachedJwks.url === jwksUrl &&
    now - cachedJwks.fetchedAt < JWKS_CACHE_TTL_MS
  ) {
    return cachedJwks.keys;
  }
  const resp = await fetch(jwksUrl);
  if (!resp.ok) {
    throw new Error(`JWKS fetch failed: ${resp.status}`);
  }
  const data = (await resp.json()) as { keys?: JwkKey[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  cachedJwks = { url: jwksUrl, fetchedAt: now, keys };
  return keys;
}

/**
 * Verifies a Google ID token (RS256) against `config.OIDC_JWKS_URL`. It accepts
 * any Google account: `readInstitutionalAccount` decides who can enter.
 */
export async function verifyGoogleToken(
  token: string,
  nonce: string,
  config: GoogleTokenConfig
): Promise<GoogleClaims | null> {
  if (!config.OIDC_ISSUER || !config.OIDC_JWKS_URL || !config.OIDC_AUDIENCE) {
    console.error('OIDC_ISSUER, OIDC_JWKS_URL and OIDC_AUDIENCE are required');
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [rawHeader, rawPayload, rawSig] = parts;
  const header = decodeJwtPart<JwtHeader>(rawHeader);
  const claims = decodeJwtPart<GoogleClaims>(rawPayload);
  if (!header || !claims || header.alg !== 'RS256' || !header.kid) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    typeof claims.sub !== 'string' ||
    !claims.sub ||
    typeof claims.exp !== 'number' ||
    claims.exp <= nowSec ||
    claims.iss !== config.OIDC_ISSUER ||
    claims.aud !== config.OIDC_AUDIENCE ||
    claims.nonce !== nonce
  ) {
    return null;
  }

  let signature: Uint8Array<ArrayBuffer>;
  try {
    signature = base64UrlToUint8Array(rawSig);
  } catch {
    return null;
  }

  const keys = await fetchJwks(config.OIDC_JWKS_URL);
  const matchingKey = keys.find((k) => k.kid === header.kid);
  if (!matchingKey) return null;

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    matchingKey,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signature,
    new TextEncoder().encode(`${rawHeader}.${rawPayload}`)
  );
  return valid ? claims : null;
}

/** Keeps only the account id and the given name, without the email. */
export function readInstitutionalAccount(
  claims: GoogleClaims
): InstitutionalAccount | null {
  if (claims.hd !== INSTITUTIONAL_DOMAIN || claims.email_verified !== true) {
    return null;
  }
  return {
    userId: claims.sub,
    name: normalizeDisplayName(claims.given_name),
  };
}
