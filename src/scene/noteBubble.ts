import { el } from '../ui/dom';

const CYCLE_SECONDS = 9;
/** Spreads people over the cycle, so that their bubbles do not show at once. */
const OFFSET_SECONDS = 5.6;

/** The bubble over a person with a note, which shows from time to time. */
export function createNoteBubble(look: number): HTMLElement {
  const bubble = el('div', { className: 'note-bubble' }, '📝');
  bubble.style.animationDelay = `-${((look * OFFSET_SECONDS) % CYCLE_SECONDS).toFixed(1)}s`;
  return bubble;
}
