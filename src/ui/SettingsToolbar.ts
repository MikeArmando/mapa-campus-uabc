import type { SceneSettings } from '../types/campus';
import { el } from './dom';
import { createIcon } from './icon';

export interface SettingsToolbarOptions {
  initialSettings: SceneSettings;
  onChange: (settings: SceneSettings) => void;
  onResetCamera: () => void;
  onToggleOwnLocation: () => void;
}

interface ToggleDescriptor {
  key: keyof SceneSettings;
  label: string;
  title: string;
}

const TOGGLES: ToggleDescriptor[] = [
  {
    key: 'showLabels',
    label: 'Etiquetas',
    title: 'Mostrar u ocultar nombres de edificios',
  },
  {
    key: 'lowPower',
    label: 'Modo ligero',
    title: 'Reducir resolución y carga gráfica',
  },
];

function createToolbarButton(
  content: (Node | string)[],
  title: string,
  onclick: () => void
): HTMLButtonElement {
  return el(
    'button',
    { type: 'button', className: 'chip-btn toolbar-btn', title, onclick },
    ...content
  );
}

export class SettingsToolbar {
  private readonly root: HTMLElement;
  private readonly options: SettingsToolbarOptions;
  private settings: SceneSettings;
  private buttons = new Map<keyof SceneSettings, HTMLButtonElement>();
  private readonly locateButton: HTMLButtonElement;
  private readonly menuButton: HTMLButtonElement;
  private readonly menu = el('div', {
    id: 'map-options',
    className: 'map-options',
  });

  constructor(root: HTMLElement, options: SettingsToolbarOptions) {
    this.root = root;
    this.options = options;
    this.settings = { ...options.initialSettings };
    this.locateButton = createToolbarButton(
      [createIcon('ownLocation'), '¿Dónde estoy?'],
      'Mostrar u ocultar tu ubicación, que solo tú ves',
      options.onToggleOwnLocation
    );
    this.menuButton = createToolbarButton(
      [createIcon('options')],
      'Opciones del mapa',
      () => this.setMenuOpen(!this.isMenuOpen())
    );
    this.menuButton.setAttribute('aria-label', 'Opciones del mapa');
    this.menuButton.setAttribute('aria-controls', this.menu.id);
    this.setLocating(false);
    this.setMenuOpen(false);
    this.render();
    this.closeMenuFromOutside();
  }

  setLocating(active: boolean): void {
    this.locateButton.classList.toggle('active', active);
    this.locateButton.setAttribute('aria-pressed', String(active));
  }

  private isMenuOpen(): boolean {
    return this.menu.classList.contains('is-open');
  }

  private setMenuOpen(open: boolean): void {
    this.menu.classList.toggle('is-open', open);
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
    const bar = el('div', { className: 'glass-panel settings-toolbar' });
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Ajustes de visualización 3D');
    bar.append(this.locateButton, this.menuButton, this.menu);

    for (const { key, label, title } of TOGGLES) {
      const btn = createToolbarButton([label], title, () => {
        this.settings = { ...this.settings, [key]: !this.settings[key] };
        this.syncButtons();
        this.options.onChange({ ...this.settings });
      });
      this.buttons.set(key, btn);
      this.menu.append(btn);
    }

    this.menu.append(
      el('div', { className: 'toolbar-divider' }),
      createToolbarButton(
        ['Restablecer cámara'],
        'Restablecer vista inicial de la cámara',
        () => {
          this.setMenuOpen(false);
          this.menuButton.focus();
          this.options.onResetCamera();
        }
      )
    );

    this.root.replaceChildren(bar);
    this.syncButtons();
  }

  private syncButtons(): void {
    for (const [key, btn] of this.buttons.entries()) {
      const active = this.settings[key];
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }
}
