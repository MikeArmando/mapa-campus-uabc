import type { BuildingProperties } from '../types/campus';
import { el } from './dom';
import { createIcon } from './icon';
import { CATEGORY_LABELS } from './SearchPanel';

export interface BuildingCardOptions {
  onBack: () => void;
  onClose: () => void;
  onCopyLink: (url: string) => void;
  onFocusBuilding?: (id: string) => void;
  onNavigate: (building: BuildingProperties) => void;
}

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
  const list = document.createElement('dl');
  list.className = 'building-details';
  for (const [label, value] of getDetailRows(building)) {
    const term = document.createElement('dt');
    term.textContent = label;
    const detail = document.createElement('dd');
    detail.textContent = value;
    list.append(term, detail);
  }
  return list;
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
    { hasBackButton }: { hasBackButton: boolean }
  ): void {
    const card = document.createElement('article');
    card.className = 'building-card';
    card.setAttribute('aria-label', `Detalles de ${building.name}`);

    const head = document.createElement('div');
    head.className = 'building-card-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'building-card-heading';

    const title = document.createElement('h2');
    title.className = 'brand-font building-card-title';
    title.tabIndex = -1;
    title.textContent = building.name;

    const sub = document.createElement('div');
    sub.className = 'building-card-sub';
    sub.textContent = CATEGORY_LABELS[building.category];

    titleWrap.append(title, sub);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'icon-btn';
    closeBtn.title = 'Cerrar ficha';
    closeBtn.setAttribute('aria-label', 'Cerrar ficha del edificio');
    closeBtn.append(createIcon('close'));
    closeBtn.addEventListener('click', () => this.options.onClose());

    head.append(titleWrap, closeBtn);
    if (hasBackButton) head.prepend(this.createBackButton());

    const body = document.createElement('div');
    body.className = 'building-card-body custom-scroll';
    body.append(createDetails(building));

    if (building.description) {
      const desc = document.createElement('p');
      desc.className = 'building-desc';
      desc.textContent = building.description;
      body.appendChild(desc);
    }

    const navigateBtn = document.createElement('button');
    navigateBtn.type = 'button';
    navigateBtn.className = 'btn-primary btn-teal building-navigate';
    navigateBtn.append(createIcon('directions'), 'Cómo llegar');
    navigateBtn.addEventListener('click', () => {
      this.options.onNavigate(building);
    });

    const actions = document.createElement('div');
    actions.className = 'building-actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn-primary';
    copyBtn.innerHTML =
      '<span>Copiar<span class="wide-label"> enlace directo</span></span>';
    copyBtn.prepend(createIcon('copyLink'));
    copyBtn.setAttribute('aria-label', 'Copiar enlace directo');
    copyBtn.addEventListener('click', () => {
      const url = new URL(window.location.href);
      url.searchParams.set('building', building.id);
      this.options.onCopyLink(url.toString());
    });

    if (this.options.onFocusBuilding) {
      const centerBtn = document.createElement('button');
      centerBtn.type = 'button';
      centerBtn.className = 'btn-secondary';
      centerBtn.style.width = 'auto';
      centerBtn.style.flexShrink = '0';
      centerBtn.title = 'Centrar cámara en este edificio';
      centerBtn.append(createIcon('center'), 'Centrar');
      centerBtn.addEventListener('click', () => {
        this.options.onFocusBuilding?.(building.id);
      });
      actions.append(copyBtn, centerBtn);
    } else {
      actions.append(copyBtn);
    }

    const footer = document.createElement('div');
    footer.className = 'building-card-footer';
    footer.append(navigateBtn, actions);
    card.append(head, body, footer);
    this.root.replaceChildren(card);
  }

  private createBackButton(): HTMLButtonElement {
    const label = 'Volver a los resultados';
    const button = el(
      'button',
      {
        type: 'button',
        className: 'icon-btn',
        title: label,
        onclick: () => this.options.onBack(),
      },
      createIcon('back')
    );
    button.setAttribute('aria-label', label);
    return button;
  }
}
