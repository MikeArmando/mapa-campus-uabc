import type { PresenceSnapshot } from '../types/campus';
import type { NoteAuthor } from './presenceNote';

const MAX_NAME_LENGTH = 60;
export const MAX_INDIVIDUAL_FIGURES = 125;

export interface PresenceEntry extends NoteAuthor {
  userId: string;
  lat: number;
  lng: number;
  acc: number;
  /** Set only while the person chooses to show it. */
  name?: string;
}

export function normalizeDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
}

/**
 * Builds the snapshot for one recipient, who may not be sharing. User ids stay on
 * the server: `me` is only the index of the recipient's own position.
 */
export function buildSnapshot(
  entries: PresenceEntry[],
  recipientId: string,
  ts: number
): PresenceSnapshot {
  const n = entries.length;
  const me = entries.findIndex((e) => e.userId === recipientId);
  const snapshot: PresenceSnapshot = {
    t: 'snap',
    ts,
    n,
    p: entries.map((e) => [e.lat, e.lng]),
    acc: entries.map((e) => e.acc),
  };
  if (me !== -1) snapshot.me = me;
  if (entries.some((e) => e.name)) {
    snapshot.names = entries.map((e) => e.name ?? null);
  }
  if (n <= MAX_INDIVIDUAL_FIGURES) {
    const notes = entries.map(({ note, noteReporterIds }) =>
      note && !noteReporterIds?.includes(recipientId)
        ? { id: note.id, text: note.text }
        : null
    );
    if (notes.some((note) => note)) snapshot.notes = notes;
  }
  return snapshot;
}
