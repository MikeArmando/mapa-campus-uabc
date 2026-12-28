import { openDialog } from './dialog';
import { el } from './dom';
import { createPrivacyNoticeLink } from './privacyNotice';

export interface ConsentModalOptions {
  accepted: boolean;
  acceptLabel: string;
  onAccept: () => void;
  /** The person cancels, or revokes a consent given before. */
  onReject: () => void;
}

/** Says who will see the person; accepting requires ticking the box first. */
export function openConsentModal(
  root: HTMLElement,
  { accepted, acceptLabel, onAccept, onReject }: ConsentModalOptions
): void {
  const checkbox = el('input', { type: 'checkbox', checked: accepted });
  const acceptBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn-primary btn-teal',
      disabled: !accepted,
      onclick: () => {
        dialog.close();
        onAccept();
      },
    },
    acceptLabel
  );
  checkbox.addEventListener('change', () => {
    acceptBtn.disabled = !checkbox.checked;
  });

  const cancelBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn-secondary',
      onclick: () => {
        dialog.close();
        onReject();
      },
    },
    accepted ? 'Revocar' : 'Cancelar'
  );
  cancelBtn.style.width = 'auto';

  const dialog = openDialog(
    root,
    'Compartir tu ubicación',
    el(
      'p',
      { className: 'building-desc' },
      'Te podrá ver en el mapa cualquier persona que entre con una cuenta de la UABC, incluido el personal. Si recargas la página, sigues compartiendo, con tu nota y tu nombre si lo mostrabas. Puedes dejar de compartir cuando quieras.'
    ),
    el(
      'label',
      { className: 'checkbox-row' },
      checkbox,
      el(
        'span',
        {},
        'Leí el ',
        createPrivacyNoticeLink('aviso de privacidad'),
        ' y acepto compartir mi ubicación exacta.'
      )
    ),
    el('div', { className: 'building-actions' }, acceptBtn, cancelBtn)
  );
}
