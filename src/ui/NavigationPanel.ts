import type { BuildingProperties } from '../types/campus';
import { el } from './dom';
import { createIcon } from './icon';

export interface NavigationPanelOptions {
  onCenter: () => void;
  onShowDestination: () => void;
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
  private readonly root: HTMLElement;
  private readonly title = el('h2', {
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
    { onCenter, onShowDestination, onStop }: NavigationPanelOptions
  ) {
    this.root = root;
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
      el('div', { className: 'building-actions' }, stopBtn)
    );
    this.toggleBtn.setAttribute('aria-label', 'Opciones de navegación');
    this.toggleBtn.setAttribute('aria-controls', options.id);
    this.panel = el(
      'section',
      { className: 'glass-panel building-card navigation-panel fade-in-up' },
      el('div', { className: 'navigation-head' }, this.title, this.toggleBtn),
      options
    );
    this.panel.setAttribute('aria-label', 'Navegación');
  }

  show(building: BuildingProperties): void {
    const detail = getDestinationDetail(building);
    this.title.textContent = `Hacia ${building.name}`;
    this.detail.textContent = detail;
    this.detail.hidden = !detail;
    this.setFolded(false);
    this.root.replaceChildren(this.panel);
  }

  /** The style applies it only on a phone, where the panel spans the screen. */
  fold(): void {
    this.setFolded(true);
  }

  hide(): void {
    this.root.replaceChildren();
  }

  private isFolded(): boolean {
    return this.panel.classList.contains('is-folded');
  }

  private setFolded(folded: boolean): void {
    this.panel.classList.toggle('is-folded', folded);
    this.toggleBtn.setAttribute('aria-expanded', String(!folded));
  }
}
