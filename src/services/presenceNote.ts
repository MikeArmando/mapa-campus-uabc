export const MAX_NOTE_LENGTH = 80;
const REPORTS_TO_DELETE = 3;

const LINK =
  /:\/\/|\bwww\.|[\p{L}\d-]\.[a-z]{2,}\/|[\p{L}\d-]\.(?:com|net|org|edu|gob|gov|mx|es|co|us|eu|ai|io|gg|app|dev|info|biz|link|xyz|site|online|shop|store|tv)(?![\p{L}\d])/iu;

export interface PresenceNote {
  id: string;
  text: string;
}

export interface NoteAuthor {
  note?: PresenceNote;
  noteReporterIds?: string[];
}

export function normalizeNote(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw
    .replace(/(?!\u200d)\p{Cf}/gu, '')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim();
  if (text.length > MAX_NOTE_LENGTH || LINK.test(text.normalize('NFKC'))) {
    return null;
  }
  return text;
}

export function updateNote(
  current: PresenceNote | undefined,
  raw: unknown
): PresenceNote | undefined {
  const text = normalizeNote(raw);
  if (text === null || text === current?.text) return current;
  return text ? { id: crypto.randomUUID(), text } : undefined;
}

export function reportNote(author: NoteAuthor, reporterId: string): void {
  const reporterIds = new Set([...(author.noteReporterIds ?? []), reporterId]);
  if (reporterIds.size < REPORTS_TO_DELETE) {
    author.noteReporterIds = [...reporterIds];
  } else {
    author.note = undefined;
    author.noteReporterIds = undefined;
  }
}
