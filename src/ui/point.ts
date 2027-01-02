import { el } from './dom';
import { createIcon, type IconName } from './icon';

/** One of the things that a person should know before they accept. */
export function createPoint(icon: IconName, text: string): HTMLLIElement {
  return el(
    'li',
    {
      className: 'flex gap-3 [&>svg]:mt-[2px] [&>svg]:size-icon-md',
    },
    createIcon(icon),
    el('span', { className: 'min-w-0' }, text)
  );
}
