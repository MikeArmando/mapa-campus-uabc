import type { BuildingCategory, BuildingProperties } from '../types/campus';
import { el } from './dom';
import { createIcon } from './icon';

export const CATEGORY_LABELS: Record<BuildingCategory, string> = {
  aulas: 'Aulas',
  laboratorios: 'Laboratorios',
  administracion: 'Administración',
  biblioteca: 'Biblioteca',
  cafeteria: 'Cafetería',
  deportivo: 'Deportivo',
  otro: 'Otro',
};

const CATEGORY_ORDER: Array<'all' | BuildingCategory> = [
  'all',
  'aulas',
  'laboratorios',
  'biblioteca',
  'administracion',
  'cafeteria',
  'deportivo',
  'otro',
];

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** The words may be apart: a list of services names its faculty only once. */
function hasEveryWord(text: string, query: string): boolean {
  const normalized = normalizeText(text);
  return normalizeText(query)
    .split(' ')
    .every((word) => normalized.includes(word));
}

export function matchesQuery(
  building: BuildingProperties,
  query: string
): boolean {
  const { name, shortName, faculty, institute, services } = building;
  const haystack = [name, shortName, faculty, institute, services]
    .filter(Boolean)
    .join(' ');
  return hasEveryWord(haystack, query);
}

/**
 * The service, faculty or institute that explains why a building matches, or
 * null if its name already does. The shortest one is the closest to the query.
 */
export function getMatchedDetail(
  building: BuildingProperties,
  query: string
): string | null {
  const { name, faculty, institute, services } = building;
  const matches = (text?: string) =>
    text !== undefined && hasEveryWord(text, query);
  if (matches(name)) return null;
  const [closest] = [faculty, institute, ...(services?.split(', ') ?? [])]
    .filter((detail) => detail !== undefined)
    .filter(matches)
    .sort((a, b) => a.length - b.length);
  return closest ?? null;
}

export interface SearchPanelOptions {
  onSelectBuilding: (building: BuildingProperties) => void;
  onFilterChange: (matchingIds: Set<string> | null) => void;
}

export class SearchPanel {
  private readonly options: SearchPanelOptions;

  private buildings: BuildingProperties[] = [];
  private query = '';
  private activeCategory: 'all' | BuildingCategory = 'all';
  private selectedId: string | null = null;

  private readonly inputEl = el('input', {
    id: 'building-search-input',
    type: 'search',
    className: 'text-input',
    placeholder: 'Ej. E3, Ciencias Marinas, Vicerrectoría…',
    autocomplete: 'off',
    oninput: () => this.setQuery(this.inputEl.value.trim()),
  });
  private readonly clearBtnEl = el(
    'button',
    {
      type: 'button',
      className: 'search-clear-btn hidden',
      title: 'Limpiar búsqueda',
      onclick: () => {
        this.inputEl.value = '';
        this.setQuery('');
        this.inputEl.focus();
      },
    },
    createIcon('close')
  );
  // Updated in place: replacing the chosen button would drop the keyboard focus
  private readonly chips = new Map(
    CATEGORY_ORDER.map((cat) => [cat, this.createCategoryChip(cat)])
  );
  private readonly items = new Map<string, HTMLButtonElement>();
  private readonly countLabelEl = el('div', { className: 'field-label' });
  private readonly listContainerEl = el('div', {
    className: 'building-list custom-scroll',
  });

  constructor(root: HTMLElement, options: SearchPanelOptions) {
    this.options = options;
    this.clearBtnEl.setAttribute('aria-label', 'Limpiar búsqueda');
    this.countLabelEl.style.marginTop = '10px';
    this.countLabelEl.style.marginBottom = '4px';
    this.updateCategoryChips();
    root.replaceChildren(
      el(
        'div',
        {},
        el(
          'label',
          { className: 'field-label', htmlFor: this.inputEl.id },
          'Buscar edificio, facultad o servicio'
        ),
        el(
          'div',
          { className: 'search-box-wrap' },
          this.inputEl,
          this.clearBtnEl
        ),
        el('div', { className: 'category-chips' }, ...this.chips.values()),
        this.countLabelEl,
        this.listContainerEl
      )
    );
  }

  public setBuildings(buildings: BuildingProperties[]): void {
    this.buildings = buildings
      .filter((b) => !b.isContext)
      .sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
    this.renderList();
  }

  public setSelectedId(id: string | null): void {
    this.selectedId = id;
    this.updateSelectedItem();
  }

  private setQuery(query: string): void {
    this.query = query;
    this.clearBtnEl.classList.toggle('hidden', query.length === 0);
    this.renderList();
  }

  private createCategoryChip(cat: 'all' | BuildingCategory): HTMLButtonElement {
    return el(
      'button',
      {
        type: 'button',
        className: 'chip-btn cat-chip',
        onclick: () => {
          this.activeCategory = cat;
          this.updateCategoryChips();
          this.chips.get(cat)?.scrollIntoView({
            block: 'nearest',
            inline: 'nearest',
          });
          this.renderList();
        },
      },
      cat === 'all' ? 'Todos' : CATEGORY_LABELS[cat]
    );
  }

  private updateCategoryChips(): void {
    for (const [cat, chip] of this.chips) {
      const isActive = cat === this.activeCategory;
      chip.classList.toggle('active', isActive);
      chip.setAttribute('aria-pressed', String(isActive));
    }
  }

  private updateSelectedItem(): void {
    for (const [id, item] of this.items) {
      item.classList.toggle('is-selected', id === this.selectedId);
    }
  }

  private renderList(): void {
    const filtered = this.buildings.filter(
      (b) =>
        (this.activeCategory === 'all' || b.category === this.activeCategory) &&
        matchesQuery(b, this.query)
    );

    const isFiltered = this.activeCategory !== 'all' || this.query.length > 0;
    this.options.onFilterChange(
      isFiltered ? new Set(filtered.map((b) => b.id)) : null
    );

    this.countLabelEl.textContent = `${filtered.length} ${
      filtered.length === 1 ? 'edificio encontrado' : 'edificios'
    }`;

    this.items.clear();
    if (filtered.length === 0) {
      this.listContainerEl.replaceChildren(
        el(
          'div',
          { className: 'info-box' },
          'No se encontraron edificios con ese criterio.'
        )
      );
      return;
    }
    for (const building of filtered) {
      this.items.set(building.id, this.renderItem(building));
    }
    this.updateSelectedItem();
    this.listContainerEl.replaceChildren(...this.items.values());
  }

  private renderItem(building: BuildingProperties): HTMLButtonElement {
    const { id, name, category } = building;
    const title = el(
      'div',
      {},
      el('div', { className: 'building-item-title' }, name)
    );
    const detail = getMatchedDetail(building, this.query);
    if (detail) {
      title.append(el('div', { className: 'building-item-detail' }, detail));
    }
    title.style.minWidth = '0';
    return el(
      'button',
      {
        type: 'button',
        className: 'building-item',
        onclick: () => {
          this.setSelectedId(id);
          this.options.onSelectBuilding(building);
        },
      },
      title,
      el(
        'span',
        { className: 'building-item-category' },
        CATEGORY_LABELS[category]
      )
    );
  }
}
