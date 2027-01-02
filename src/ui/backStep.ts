import { el } from './dom';
import { createIconButton } from './iconButton';

export interface BackStepOptions {
  title: HTMLHeadingElement;
  backLabel: string;
  onBack: () => void;
}

/** A step of the panel with an arrow that returns to the step before. */
export function createBackStep(
  { title, backLabel, onBack }: BackStepOptions,
  ...content: HTMLElement[]
): HTMLElement {
  const step = el(
    'section',
    {
      className:
        'flex min-h-0 flex-col gap-4 p-4 font-body text-body-md short:gap-2 short:py-3 short:text-body-sm',
    },
    el(
      'header',
      { className: 'flex shrink-0 items-start gap-2' },
      createIconButton('back', backLabel, onBack, '-ml-2'),
      el('div', { className: 'min-w-0 flex-1 pt-[6px]' }, title)
    ),
    ...content
  );
  step.setAttribute('aria-labelledby', title.id);
  return step;
}
