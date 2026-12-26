import type { AuthSession } from '../types/campus';

type AuthListener = (session: AuthSession | null) => void;

const listeners = new Set<AuthListener>();
let current: AuthSession | null = null;

function setSession(session: AuthSession | null): void {
  const hasChanged = session?.expiresAt !== current?.expiresAt;
  current = session;
  if (!hasChanged) return;
  for (const listener of listeners) listener(session);
}

export function getSession(): AuthSession | null {
  return current && current.expiresAt > Date.now() ? current : null;
}

export function onAuthChange(listener: AuthListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Asks the server who is signed in, because the page cannot read the cookie. */
export async function loadSession(): Promise<void> {
  const response = await fetch('/auth/session');
  if (!response.ok)
    throw new Error(`Session request failed: ${response.status}`);
  setSession((await response.json()) as AuthSession | null);
}

export function forgetSession(): void {
  setSession(null);
}

export async function signOut(): Promise<void> {
  const response = await fetch('/auth/logout', { method: 'POST' });
  if (!response.ok) throw new Error(`Sign-out failed: ${response.status}`);
  setSession(null);
}
