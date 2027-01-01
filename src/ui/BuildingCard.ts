import type { BuildingProperties } from '../types/campus';
import { el } from './dom';
import { createIcon } from './icon';
import { createIconButton } from './iconButton';
import { CATEGORY_ICONS, CATEGORY_LABELS } from './SearchPanel';

export interface BuildingCardOptions {
  onBack: () => void;
  onClose: () => void;
  onCopyLink: (url: string) => void;
  onFocusBuilding: (id: string) => void;
  onNavigate: (building: BuildingProperties) => void;
}

export interface ShowBuildingOptions {
  hasBackButton: boolean;
  /** The person is already on the way, so the card does not offer it. */
  isDestination: boolean;
}

const SHORT_BUTTON =
  'short:flex-auto short:gap-1 short:px-2 short:text-label-md short:whitespace-nowrap short:[&>svg]:size-icon-sm';

const NO_INFORMATION = 'Sin información por ahora';

/**
 * A building with services may belong to no faculty, so that row is left out.
 * Every building has some use, so missing services are reported as unknown.
 */
export function getDetailRows(
  building: Pick<BuildingProperties, 'faculty' | 'institute' | 'services'>
): [label: string, value: string][] {
  const { faculty, institute, services } = building;
  if (!faculty && !institute && !services) {
    return [['Facultad y servicios', NO_INFORMATION]];
  }
  const rows: [string, string][] = [];
  if (faculty) rows.push(['Facultad', faculty]);
  if (institute) rows.push(['Instituto', institute]);
  rows.push(['Servicios', services || NO_INFORMATION]);
  return rows;
}

function createDetails(building: BuildingProperties): HTMLDListElement {
  return el(
    'dl',
    { className: 'm-0 grid gap-[2px]' },
    ...getDetailRows(building).flatMap(([label, value]) => [
      el(
        'dt',
        { className: 'text-body-sm text-secondary not-first:mt-3' },
        label
      ),
      el('dd', { className: 'm-0 text-pretty' }, value),
    ])
  );
}

export class BuildingCard {
  private readonly root: HTMLElement;
  private readonly options: BuildingCardOptions;

  constructor(root: HTMLElement, options: BuildingCardOptions) {
    this.root = root;
    this.options = options;
  }

  public show(
    building: BuildingProperties,
    { hasBackButton, isDestination }: ShowBuildingOptions
  ): void {
    const card = el(
      'article',
      {
        className:
          'flex min-h-0 flex-col gap-4 p-4 font-body text-body-md short:gap-2 short:pt-1 short:pb-2 short:text-body-sm',
      },
      this.createHead(building, hasBackButton),
      el(
        'div',
        { className: 'custom-scroll min-h-0 overflow-y-auto' },
        createDetails(building),
        ...(building.description
          ? [el('p', { className: 'm-0 mt-3' }, building.description)]
          : [])
      ),
      this.createActions(building, isDestination)
    );
    card.setAttribute('aria-label', `Detalles de ${building.name}`);
    this.root.replaceChildren(card);
  }

  private createHead(
    { name, category }: BuildingProperties,
    hasBackButton: boolean
  ): HTMLElement {
    const { onBack, onClose } = this.options;
    return el(
      'header',
      { className: 'flex shrink-0 items-start gap-2' },
      ...(hasBackButton
        ? [createIconButton('back', 'Volver a los resultados', onBack, '-ml-2')]
        : []),
      el(
        'div',
        {
          className:
            'min-w-0 flex-1 pt-[6px] short:flex short:flex-wrap short:items-center short:gap-x-3',
        },
        el('h2', { className: 'step-title', tabIndex: -1 }, name),
        el(
          'p',
          {
            className:
              'm-0 mt-[2px] flex items-center gap-[6px] text-body-sm text-secondary',
          },
          createIcon(CATEGORY_ICONS[category]),
          CATEGORY_LABELS[category]
        )
      ),
      createIconButton('close', 'Cerrar ficha del edificio', onClose, '-mr-2')
    );
  }

  /** On a short screen they share one row, so that the details keep theirs. */
  private createActions(
    building: BuildingProperties,
    isDestination: boolean
  ): HTMLElement {
    const { onNavigate, onCopyLink, onFocusBuilding } = this.options;
    const copyBtn = el(
      'button',
      {
        type: 'button',
        className: `button-quiet ${SHORT_BUTTON}`,
        onclick: () => {
          const url = new URL(window.location.href);
          url.searchParams.set('building', building.id);
          onCopyLink(url.toString());
        },
      },
      createIcon('copyLink'),
      el(
        'span',
        {},
        'Copiar',
        el('span', { className: 'short:hidden' }, ' enlace')
      )
    );
    copyBtn.setAttribute('aria-label', 'Copiar enlace');
    return el(
      'div',
      {
        className: 'flex shrink-0 flex-col gap-4 short:flex-row short:gap-2',
      },
      ...(isDestination
        ? []
        : [
            el(
              'button',
              {
                type: 'button',
                className: `button-brand ${SHORT_BUTTON}`,
                onclick: () => onNavigate(building),
              },
              createIcon('directions'),
              'Cómo llegar'
            ),
          ]),
      el(
        'div',
        { className: 'grid flex-auto grid-cols-[1fr_1fr] gap-2' },
        copyBtn,
        el(
          'button',
          {
            type: 'button',
            className: `button-quiet ${SHORT_BUTTON}`,
            onclick: () => onFocusBuilding(building.id),
          },
          createIcon('center'),
          'Centrar'
        )
      )
    );
  }
}
