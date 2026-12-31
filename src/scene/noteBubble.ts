import { el } from '../ui/dom';
import { createIcon } from '../ui/icon';

/** The bubble over a person with a note. */
export function createNoteBubble(): HTMLElement {
  return el('div', { className: 'note-bubble' }, createIcon('note'));
}
