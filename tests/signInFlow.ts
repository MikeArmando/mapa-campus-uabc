import type { AuthSession } from '../src/types/campus';
import { createCode } from './fakeGoogle';

type Send = (path: string, init?: RequestInit) => Promise<Response>;

export interface SignInOptions {
  email?: string;
  /** Claims that replace the ones of the token; null removes one. */
  claims?: Record<string, unknown>;
  isForged?: boolean;
  /** Replaces the parameters that Google sends back. */
  returned?: Record<string, string>;
  /** Changes the cookies that the browser sends back. */
  editCookies?: (cookies: string) => string;
}

export function cookiesOf(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .filter((cookie) => !cookie.endsWith('='))
    .join('; ');
}

/** Follows the redirects of a browser and returns the answer to the callback. */
export async function signInWithGoogle(
  send: Send,
  options: SignInOptions = {}
): Promise<Response> {
  const { email = 'ana@uabc.edu.mx', editCookies = (cookies) => cookies } =
    options;
  const login = await send('/auth/login', { redirect: 'manual' });
  const { searchParams } = new URL(login.headers.get('Location') ?? '');
  const query = new URLSearchParams({
    state: searchParams.get('state') ?? '',
    code: createCode({
      email,
      nonce: searchParams.get('nonce') ?? '',
      redirectUri: searchParams.get('redirect_uri') ?? '',
      claims: options.claims,
      isForged: options.isForged,
    }),
    ...options.returned,
  });
  return send(`/auth/callback?${query}`, {
    redirect: 'manual',
    headers: { Cookie: editCookies(cookiesOf(login)) },
  });
}

/** The address that a page opens to connect with the session that it shows. */
export async function presencePath(
  send: Send,
  cookie: string
): Promise<string> {
  const response = await send('/auth/session', { headers: { Cookie: cookie } });
  const session = (await response.json()) as AuthSession | null;
  return `/ws?session=${session?.expiresAt}`;
}
