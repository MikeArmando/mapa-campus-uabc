import { generateSignedCookie } from 'hono/cookie';
import { parseSigned } from 'hono/utils/cookie';

interface SignedCookieOptions {
  /** `Lax` lets the browser send it when another site leads back to this one. */
  sameSite: 'Lax' | 'Strict';
  expiresAt: number;
  secret: string;
}

/** Returns the `Set-Cookie` value. The page cannot read or change the cookie. */
export function createSignedCookie(
  name: string,
  data: object,
  { sameSite, expiresAt, secret }: SignedCookieOptions
): Promise<string> {
  const value = JSON.stringify({ ...data, expiresAt });
  return generateSignedCookie(name, value, secret, {
    prefix: 'host',
    httpOnly: true,
    sameSite,
    maxAge: Math.max(0, Math.floor((expiresAt - Date.now()) / 1000)),
  });
}

/** Returns null if the cookie is missing, altered or expired. */
export async function readSignedCookie<T>(
  cookieHeader: string | null | undefined,
  name: string,
  secret: string | undefined
): Promise<(T & { expiresAt: number }) | null> {
  if (!cookieHeader || !secret) return null;
  const fullName = `__Host-${name}`;
  const cookies = await parseSigned(cookieHeader, secret, fullName);
  const value = cookies[fullName];
  if (!value) return null;
  const data = JSON.parse(value) as T & { expiresAt: number };
  return data.expiresAt > Date.now() ? data : null;
}
