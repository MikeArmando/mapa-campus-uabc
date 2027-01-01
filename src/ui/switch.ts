import { el } from './dom';

/** A row with a text and a switch, which turns an option on or off at once. */
export function createSwitch(
  label: string,
  onChange?: (isOn: boolean) => void
): { row: HTMLLabelElement; input: HTMLInputElement } {
  const input = el('input', {
    type: 'checkbox',
    className: 'switch',
    onchange: () => onChange?.(input.checked),
  });
  input.setAttribute('role', 'switch');
  const row = el(
    'label',
    {
      className:
        'flex min-h-control-md cursor-pointer items-center justify-between gap-4',
    },
    label,
    input
  );
  return { row, input };
}
