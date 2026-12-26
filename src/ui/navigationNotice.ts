import { openDialog } from './dialog';
import { el } from './dom';

export interface NavigationNoticeOptions {
  /** Others see the figure of a person who already shares in Presence. */
  isSharing: boolean;
  onAccept: () => void;
}

export function openNavigationNotice(
  root: HTMLElement,
  { isSharing, onAccept }: NavigationNoticeOptions
): void {
  const points = [
    isSharing
      ? 'Compartes en Presencia: cualquier persona con cuenta de la UABC puede ver tu ubicación.'
      : 'Nadie más puede ver tu ubicación.',
    'Mantén esta página abierta mientras caminas.',
  ];

  const acceptBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn-primary btn-teal',
      onclick: () => {
        dialog.close();
        onAccept();
      },
    },
    'Aceptar y navegar'
  );
  const cancelBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn-secondary',
      onclick: () => dialog.close(),
    },
    'Cancelar'
  );
  cancelBtn.style.width = 'auto';

  const dialog = openDialog(
    root,
    'Cómo llegar',
    el(
      'p',
      { className: 'building-desc' },
      'El mapa mostrará dónde estás y resaltará tu destino.'
    ),
    el(
      'ul',
      { className: 'modal-list' },
      ...points.map((point) => el('li', {}, point))
    ),
    el('div', { className: 'building-actions' }, acceptBtn, cancelBtn)
  );
  acceptBtn.focus();
}
