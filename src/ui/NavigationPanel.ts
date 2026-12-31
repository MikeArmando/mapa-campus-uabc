import type { BuildingProperties } from '../types/campus';
import { el } from './dom';
import { createIcon } from './icon';

export interface NavigationPanelOptions {
  onCenter: () => void;
  onShowDestination: () => void;
  onSearch: () => void;
  onStop: () => void;
}

/** What a person finds at the destination, unless its name already says it. */
export function getDestinationDetail({
  name,
  services,
  faculty,
  institute,
}: Pick<
  BuildingProperties,
  'name' | 'services' | 'faculty' | 'institute'
>): string {
  const detail = services || faculty || institute || '';
  return name.includes(detail) ? '' : detail;
}

/** Names the destination while the map highlights it. On a phone it can fold. */
export class NavigationPanel {
  private readonly title = el('h2', {
    tabIndex: -1,
    className: 'brand-font building-card-title',
  });
  private readonly detail = el('p', { className: 'navigation-detail' });
  private readonly toggleBtn = el(
    'button',
    {
      type: 'button',
      className: 'icon-btn navigation-toggle',
      onclick: () => this.setFolded(!this.isFolded()),
    },
    createIcon('fold')
  );
  private readonly panel: HTMLElement;

  constructor(
    root: HTMLElement,
    { onCenter, onShowDestination, onSearch, onStop }: NavigationPanelOptions
  ) {
    const centerBtn = el(
      'button',
      { type: 'button', className: 'btn-secondary', onclick: onCenter },
      createIcon('ownLocation'),
      'Centrar en mí'
    );
    const destinationBtn = el(
      'button',
      {
        type: 'button',
        className: 'btn-secondary',
        onclick: onShowDestination,
      },
      createIcon('destination'),
      'Ver destino'
    );
    const searchBtn = el(
      'button',
      { type: 'button', className: 'btn-secondary', onclick: onSearch },
      'Buscar otro edificio'
    );
    const stopBtn = el(
      'button',
      { type: 'button', className: 'btn-primary btn-danger', onclick: onStop },
      'Terminar'
    );
    const options = el(
      'div',
      { id: 'navigation-options', className: 'navigation-options' },
      this.detail,
      el('div', { className: 'building-actions' }, centerBtn, destinationBtn),
      el('div', { className: 'building-actions' }, searchBtn, stopBtn)
    );
    this.toggleBtn.setAttribute('aria-label', 'Opciones de navegación');
    this.toggleBtn.setAttribute('aria-controls', options.id);
    this.panel = el(
      'section',
      { className: 'building-card navigation-panel' },
      el('div', { className: 'navigation-head' }, this.title, this.toggleBtn),
      options
    );
    this.panel.setAttribute('aria-label', 'Navegación');
    this.setFolded(false);
    root.replaceChildren(this.panel);
  }

  show(building: BuildingProperties): void {
    const detail = getDestinationDetail(building);
    this.title.textContent = `Hacia ${building.name}`;
    this.detail.textContent = detail;
    this.detail.hidden = !detail;
  }

  /** The style applies it only on a phone, where the panel spans the screen. */
  fold(): void {
    this.setFolded(true);
  }

  unfold(): void {
    this.setFolded(false);
  }

  private isFolded(): boolean {
    return this.panel.classList.contains('is-folded');
  }

  private setFolded(folded: boolean): void {
    this.panel.classList.toggle('is-folded', folded);
    this.toggleBtn.setAttribute('aria-expanded', String(!folded));
  }
}
