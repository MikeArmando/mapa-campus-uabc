import type { BuildingProperties } from '../types/campus';
import { el } from './dom';
import { createIcon } from './icon';

export interface NavigationPanelOptions {
  onShowDestination: () => void;
  onSearch: () => void;
  onStop: () => void;
}

/** What a person finds in the building, unless its name already says it. */
export function getBuildingDetail({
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
  private readonly name = el('span', {
    className: 'block foldable:in-[.is-folded]:truncate',
  });
  private readonly detail = el('p', {
    className:
      'm-0 truncate text-body-sm text-secondary foldable:in-[.is-folded]:hidden',
  });
  // The whole head can be touched, not only the icon
  private readonly toggleBtn = el(
    'button',
    {
      type: 'button',
      className:
        'button-icon -mr-2 after:absolute after:-inset-4 unfoldable:hidden [&>svg]:transition-transform aria-[expanded=false]:[&>svg]:rotate-180',
      onclick: () => this.setFolded(!this.isFolded()),
    },
    createIcon('fold')
  );
  private readonly panel: HTMLElement;

  constructor(
    root: HTMLElement,
    { onShowDestination, onSearch, onStop }: NavigationPanelOptions
  ) {
    const options = el(
      'div',
      {
        id: 'navigation-options',
        className: 'mt-4 foldable:in-[.is-folded]:hidden',
      },
      el(
        'div',
        { className: 'grid grid-cols-2 gap-2' },
        el(
          'button',
          {
            type: 'button',
            className: 'button-quiet',
            onclick: onShowDestination,
          },
          createIcon('destination'),
          'Ver destino'
        ),
        el(
          'button',
          { type: 'button', className: 'button-quiet', onclick: onStop },
          createIcon('stop'),
          'Terminar'
        )
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'button-link mt-2 -mb-2',
          onclick: onSearch,
        },
        'Buscar otro edificio'
      )
    );
    this.toggleBtn.setAttribute('aria-label', 'Opciones de navegación');
    this.toggleBtn.setAttribute('aria-controls', options.id);
    this.panel = el(
      'section',
      { className: 'custom-scroll overflow-y-auto p-4 font-body' },
      el(
        'header',
        { className: 'relative flex items-start gap-2' },
        el(
          'span',
          {
            className:
              'grid size-control-md shrink-0 place-items-center [&>svg]:size-10',
          },
          createIcon('directions')
        ),
        el(
          'div',
          { className: 'min-w-0 flex-1' },
          el(
            'h2',
            { className: 'step-title', tabIndex: -1 },
            el(
              'span',
              { className: 'block font-body text-label-md text-secondary' },
              'Vas hacia'
            ),
            ' ',
            this.name
          ),
          this.detail
        ),
        this.toggleBtn
      ),
      options
    );
    this.panel.setAttribute('aria-label', 'Navegación');
    this.setFolded(false);
    root.replaceChildren(this.panel);
  }

  show(building: BuildingProperties): void {
    const detail = getBuildingDetail(building);
    this.name.textContent = building.name;
    this.detail.textContent = detail;
    this.detail.hidden = !detail;
  }

  /** The style applies it only on a phone, where the panel covers more map. */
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
