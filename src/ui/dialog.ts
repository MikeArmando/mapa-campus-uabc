import { el } from './dom';

const TITLE_ID = 'dialog-title';

/** Shows a modal dialog that closes with Escape or a click outside it. */
export function openDialog(
  root: HTMLElement,
  title: string,
  ...content: HTMLElement[]
): HTMLDialogElement {
  const dialog = el(
    'dialog',
    { className: 'modal-backdrop' },
    el(
      'div',
      { className: 'glass-panel modal-card custom-scroll fade-in-up' },
      el('h2', { id: TITLE_ID, className: 'brand-font modal-title' }, title),
      ...content
    )
  );
  dialog.setAttribute('aria-labelledby', TITLE_ID);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  root.replaceChildren(dialog);
  dialog.showModal();
  return dialog;
}
