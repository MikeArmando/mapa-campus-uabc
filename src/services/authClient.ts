import type { AuthSession } from '../types/campus';

type AuthListener = (session: AuthSession | null) => void;

const listeners = new Set<AuthListener>();
let current: AuthSession | null = null;
const otherTabs = openChannel();

/** Null in a browser that blocks the storage or is too old. */
function openChannel(): BroadcastChannel | null {
  try {
    return new BroadcastChannel('session');
  } catch {
    return null; // The server still rejects a page that shows another session
  }
}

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
export async function fetchSession(): Promise<AuthSession | null> {
  const response = await fetch('/auth/session');
  if (!response.ok)
    throw new Error(`Session request failed: ${response.status}`);
  return (await response.json()) as AuthSession | null;
}

export async function loadSession(): Promise<void> {
  const session = await fetchSession();
  setSession(session);
  tellOtherTabs(session);
}

export function forgetSession(): void {
  setSession(null);
}

/**
 * All the tabs have the same cookie. If it changed in another one, the consent
 * to share of this page is no longer valid.
 */
export function forgetOtherSession(stored: AuthSession | null): void {
  if (stored?.expiresAt !== current?.expiresAt) forgetSession();
}

function tellOtherTabs(session: AuthSession | null): void {
  otherTabs?.postMessage(session);
}

otherTabs?.addEventListener('message', ({ data }) =>
  forgetOtherSession(data as AuthSession | null)
);

export async function signOut(): Promise<void> {
  const response = await fetch('/auth/logout', { method: 'POST' });
  if (!response.ok) throw new Error(`Sign-out failed: ${response.status}`);
  tellOtherTabs(null);
  setSession(null);
}
