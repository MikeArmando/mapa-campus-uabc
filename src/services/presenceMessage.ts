/** Longest message a hub accepts, in characters. */
const MAX_MESSAGE_LENGTH = 1024;

export interface ReceivedPresenceMessage {
  t?: unknown;
  show?: unknown;
  text?: unknown;
  id?: unknown;
  lat?: unknown;
  lng?: unknown;
  acc?: unknown;
}

/**
 * Reads a message received by a hub. Returns null if it must be ignored. The
 * fields are untrusted: each one is checked where it is used.
 */
export function parsePresenceMessage(
  raw: string
): ReceivedPresenceMessage | null {
  if (raw.length > MAX_MESSAGE_LENGTH) return null;
  try {
    const message: unknown = JSON.parse(raw);
    return typeof message === 'object' ? message : null;
  } catch {
    return null;
  }
}
