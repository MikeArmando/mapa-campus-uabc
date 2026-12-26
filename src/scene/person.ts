import type { SharedNote } from '../types/campus';

/** A person as the map shows them. */
export interface Person {
  /** Chooses the colors, the hat and the backpack; it never leaves this map. */
  look: number;
  isMe: boolean;
  /** Null unless the person chose to show it. */
  name: string | null;
  note: SharedNote | null;
}

export const ANONYMOUS_LABEL = 'Cimarrón anónimo';

export function personLabel({ isMe, name }: Person): string {
  return [isMe && 'Tú', name].filter(Boolean).join(' · ');
}
