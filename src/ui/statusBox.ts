import { el } from './dom';
import { createIcon } from './icon';

export type StatusTone = 'success' | 'warning' | 'danger';

export interface Status {
  tone: StatusTone;
  title: string;
  detail?: string;
}

const TONE_STYLES: Record<StatusTone, string> = {
  success: 'border-success bg-success-subtle',
  warning: 'border-warning bg-warning-subtle',
  danger:
    'border-danger bg-danger-subtle [--icon-fill-secondary:var(--border-danger)]',
};

export function createStatusBox({ tone, title, detail }: Status): HTMLElement {
  return el(
    'div',
    {
      className: `flex gap-3 rounded-md border-2 p-3 text-body-sm [&>svg]:size-icon-md ${TONE_STYLES[tone]}`,
    },
    createIcon(tone === 'success' ? 'done' : 'warning'),
    el(
      'div',
      { className: 'min-w-0 flex-1 self-center' },
      el('p', { className: 'm-0 font-semibold' }, title),
      ...(detail ? [el('p', { className: 'm-0' }, detail)] : [])
    )
  );
}
