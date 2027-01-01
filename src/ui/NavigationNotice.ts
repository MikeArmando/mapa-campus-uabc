import type { BuildingProperties } from '../types/campus';
import { el } from './dom';
import { createIcon, type IconName } from './icon';
import { createIconButton } from './iconButton';

export interface NavigationNoticeOptions {
  onBack: () => void;
  onAccept: () => void;
}

const TITLE_ID = 'navigation-notice-title';

function createPoint(icon: IconName, text: string): HTMLLIElement {
  return el(
    'li',
    {
      className: 'flex gap-3 [&>svg]:mt-[2px] [&>svg]:size-icon-md',
    },
    createIcon(icon),
    el('span', { className: 'min-w-0' }, text)
  );
}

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
    const section = el(
      'section',
      {
        className:
          'flex min-h-0 flex-col gap-4 p-4 font-body text-body-md short:gap-2 short:py-3 short:text-body-sm',
      },
      el(
        'header',
        { className: 'flex shrink-0 items-start gap-2' },
        createIconButton('back', 'Volver al edificio', onBack, '-ml-2'),
        el('div', { className: 'min-w-0 flex-1 pt-[6px]' }, this.title)
      ),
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
    section.setAttribute('aria-labelledby', TITLE_ID);
    this.setSharing(false);
    root.replaceChildren(section);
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
