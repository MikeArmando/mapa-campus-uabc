import type { SceneSettings } from '../types/campus';
import { el } from './dom';
import { createIcon } from './icon';
import { createSwitch } from './switch';

export interface SettingsToolbarOptions {
  initialSettings: SceneSettings;
  onChange: (settings: SceneSettings) => void;
  onResetCamera: () => void;
  onToggleOwnLocation: () => void;
}

const TOGGLES: { key: keyof SceneSettings; label: string }[] = [
  { key: 'showLabels', label: 'Nombres de edificios' },
  { key: 'lowPower', label: 'Modo ligero' },
];

function createMapButton(
  content: (Node | string)[],
  title: string,
  onclick: () => void,
  className: string
): HTMLButtonElement {
  return el(
    'button',
    {
      type: 'button',
      className: `flex h-control-md cursor-pointer items-center justify-center gap-2 rounded-md border-2 border-outline bg-surface py-0 font-body text-label-md whitespace-nowrap text-primary shadow-sm transition-colors hover:bg-control-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-pressed:bg-accent-default aria-pressed:text-on-accent [&>svg]:size-icon-md ${className}`,
      title,
      onclick,
    },
    ...content
  );
}

export class SettingsToolbar {
  private readonly root: HTMLElement;
  private readonly options: SettingsToolbarOptions;
  private settings: SceneSettings;
  private readonly locateButton: HTMLButtonElement;
  private readonly menuButton: HTMLButtonElement;
  private readonly menu = el('div', {
    id: 'map-options',
    className:
      'map-options panel absolute right-0 bottom-[calc(100%+8px)] flex w-[250px] flex-col gap-1 px-4 py-2 font-body text-body-sm text-primary',
  });

  constructor(root: HTMLElement, options: SettingsToolbarOptions) {
    this.root = root;
    this.options = options;
    this.settings = { ...options.initialSettings };
    this.locateButton = createMapButton(
      [createIcon('ownLocation'), '¿Dónde estoy?'],
      'Ver tu ubicación en el mapa',
      options.onToggleOwnLocation,
      'px-4'
    );
    this.menuButton = createMapButton(
      [createIcon('options')],
      'Opciones del mapa',
      () => this.setMenuOpen(!this.isMenuOpen()),
      'w-control-md px-0'
    );
    this.menuButton.setAttribute('aria-label', 'Opciones del mapa');
    this.menuButton.setAttribute('aria-controls', this.menu.id);
    this.setLocating(false);
    this.setMenuOpen(false);
    this.render();
    this.closeMenuFromOutside();
  }

  setLocating(active: boolean): void {
    this.locateButton.setAttribute('aria-pressed', String(active));
  }

  private isMenuOpen(): boolean {
    return !this.menu.classList.contains('hidden');
  }

  private setMenuOpen(open: boolean): void {
    this.menu.classList.toggle('hidden', !open);
    this.menuButton.setAttribute('aria-expanded', String(open));
  }

  private closeMenuFromOutside(): void {
    document.addEventListener('pointerdown', ({ target }) => {
      const isInside = [this.menu, this.menuButton].some((element) =>
        element.contains(target as Node)
      );
      if (!isInside) this.setMenuOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !this.isMenuOpen()) return;
      event.preventDefault(); // Keeps the step of the panel
      this.setMenuOpen(false);
      this.menuButton.focus();
    });
  }

  private render(): void {
    const bar = el(
      'div',
      { className: 'relative flex gap-2' },
      this.locateButton,
      this.menuButton,
      this.menu
    );
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Ajustes de visualización 3D');

    for (const { key, label } of TOGGLES) {
      const { row, input } = createSwitch(label, (isOn) => {
        this.settings = { ...this.settings, [key]: isOn };
        this.options.onChange({ ...this.settings });
      });
      input.checked = this.settings[key];
      this.menu.append(row);
    }

    this.menu.append(
      el(
        'button',
        {
          type: 'button',
          className: 'button-link shrink-0 text-left',
          onclick: () => {
            this.setMenuOpen(false);
            this.menuButton.focus();
            this.options.onResetCamera();
          },
        },
        'Ver todo el campus'
      )
    );

    this.root.replaceChildren(bar);
  }
}
