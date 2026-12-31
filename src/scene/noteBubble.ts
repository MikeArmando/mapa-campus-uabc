import { el } from '../ui/dom';

/** The bubble over a person with a note. */
export function createNoteBubble(): HTMLElement {
  return el('div', { className: 'note-bubble' }, '📝');
}
