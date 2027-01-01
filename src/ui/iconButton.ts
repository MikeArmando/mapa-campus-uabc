import { el } from './dom';
import { createIcon, type IconName } from './icon';

/** A round button with only an icon, which `label` names. */
export function createIconButton(
  icon: IconName,
  label: string,
  onclick: () => void,
  className = ''
): HTMLButtonElement {
  const button = el(
    'button',
    {
      type: 'button',
      className: `button-icon ${className}`,
      title: label,
      onclick: () => onclick(),
    },
    createIcon(icon)
  );
  button.setAttribute('aria-label', label);
  return button;
}
