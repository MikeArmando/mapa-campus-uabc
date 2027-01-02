import type { BuildingProperties } from '../types/campus';
import { createBackStep } from './backStep';
import { el } from './dom';
import { createPoint } from './point';

export interface NavigationNoticeOptions {
  onBack: () => void;
  onAccept: () => void;
}

const TITLE_ID = 'navigation-notice-title';

/** Explains the navigation and asks to accept it before using the location. */
export class NavigationNotice {
  private readonly title = el('h2', {
    id: TITLE_ID,
    className: 'step-title',
    tabIndex: -1,
  });
  private readonly points = el('ul', {
    className: 'm-0 mt-4 grid list-none gap-3 p-0 short:mt-2 short:gap-2',
  });

  constructor(
    root: HTMLElement,
    { onBack, onAccept }: NavigationNoticeOptions
  ) {
    const step = createBackStep(
      { title: this.title, backLabel: 'Volver al edificio', onBack },
      el(
        'div',
        { className: 'custom-scroll min-h-0 overflow-y-auto' },
        el(
          'p',
          { className: 'm-0 text-pretty' },
          'El mapa mostrará dónde estás y resaltará tu destino.'
        ),
        this.points
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'button-brand shrink-0',
          onclick: onAccept,
        },
        'Aceptar y navegar'
      )
    );
    this.setSharing(false);
    root.replaceChildren(step);
  }

  show({ name }: BuildingProperties): void {
    this.title.textContent = `Cómo llegar a ${name}`;
  }

  /** Others see the location of a person who already shares it. */
  setSharing(isSharing: boolean): void {
    this.points.replaceChildren(
      isSharing
        ? createPoint(
            'sharing',
            'Estás compartiendo: cualquier persona con cuenta de la UABC puede ver tu ubicación.'
          )
        : createPoint('notSharing', 'Nadie más puede ver tu ubicación.'),
      createPoint('openPage', 'Mantén esta página abierta mientras caminas.')
    );
  }
}
