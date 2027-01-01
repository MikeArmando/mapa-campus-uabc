import { createBackStep } from './backStep';
import { el } from './dom';
import { createPoint } from './point';
import { createPrivacyNoticeLink } from './privacyNotice';
import { createSwitch } from './switch';

export interface ConsentStepOptions {
  onBack: () => void;
  onAccept: (showName: boolean) => void;
}

const TITLE_ID = 'consent-title';

/** Says who will see the person; accepting requires ticking the box first. */
export class ConsentStep {
  private readonly showName = createSwitch('Mostrar mi nombre');
  private readonly checkbox = el('input', {
    type: 'checkbox',
    className: 'check',
    onchange: () => this.updateAcceptButton(),
  });
  private readonly acceptButton: HTMLButtonElement;

  constructor(root: HTMLElement, { onBack, onAccept }: ConsentStepOptions) {
    this.acceptButton = el(
      'button',
      {
        type: 'button',
        className: 'button-brand',
        onclick: () => onAccept(this.showName.input.checked),
      },
      'Aceptar y compartir'
    );
    const content = el(
      'div',
      {
        className:
          'custom-scroll -mx-4 -mt-1 -mb-4 flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pt-1 pb-4 short:gap-2 [&>*]:shrink-0',
      },
      el(
        'ul',
        { className: 'm-0 grid list-none gap-3 p-0 short:gap-2' },
        createPoint(
          'sharing',
          'Te verá cualquier persona con cuenta de la UABC, incluido el personal.'
        ),
        createPoint('reset', 'Si recargas la página, sigues compartiendo.'),
        createPoint('stop', 'Puedes dejar de compartir cuando quieras.')
      ),
      this.showName.row,
      el(
        'label',
        { className: 'flex cursor-pointer gap-3' },
        this.checkbox,
        el(
          'span',
          { className: 'min-w-0' },
          'Leí el ',
          createPrivacyNoticeLink('aviso de privacidad'),
          ' y acepto compartir mi ubicación exacta.'
        )
      ),
      this.acceptButton
    );
    const step = createBackStep(
      {
        title: el(
          'h2',
          { id: TITLE_ID, className: 'step-title', tabIndex: -1 },
          'Compartir tu ubicación'
        ),
        backLabel: 'Volver a Personas',
        onBack,
      },
      content
    );
    root.replaceChildren(step);
  }

  /** Every consent is given again from the start. */
  show(hasName: boolean): void {
    this.showName.input.checked = false;
    this.showName.row.classList.toggle('hidden', !hasName);
    this.checkbox.checked = false;
    this.updateAcceptButton();
  }

  private updateAcceptButton(): void {
    this.acceptButton.disabled = !this.checkbox.checked;
  }
}
