import type { BuildingCategory, BuildingProperties } from '../types/campus';
import { el } from './dom';
import { createIcon, type IconName } from './icon';

export const CATEGORY_LABELS: Record<BuildingCategory, string> = {
  aulas: 'Aulas',
  laboratorios: 'Laboratorios',
  administracion: 'Administración',
  biblioteca: 'Biblioteca',
  cafeteria: 'Cafetería',
  deportivo: 'Deportivo',
  otro: 'Otro',
};

const CATEGORY_ICONS: Record<BuildingCategory, IconName> = {
  aulas: 'classrooms',
  laboratorios: 'laboratory',
  administracion: 'administration',
  biblioteca: 'library',
  cafeteria: 'cafeteria',
  deportivo: 'gym',
  otro: 'otherBuilding',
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
    className:
      'h-12 w-full appearance-none rounded-md border-2 border-strong bg-input py-0 pr-control-md pl-control-md font-body text-body-md text-primary text-ellipsis select-text placeholder:text-secondary placeholder:opacity-100 focus:border-focus focus:outline-2 focus:-outline-offset-1 focus:outline-focus [&::-webkit-search-cancel-button]:hidden',
    placeholder: 'Ej. E3, Ciencias Marinas, Vicerrectoría…',
    autocomplete: 'off',
    oninput: () => this.setQuery(this.inputEl.value.trim()),
  });
  private readonly clearBtnEl = el(
    'button',
    {
      type: 'button',
      className:
        'hidden absolute inset-y-0 right-0 my-auto grid size-control-md cursor-pointer place-items-center rounded-sm border-0 bg-transparent p-0 text-primary focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-focus',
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
  private readonly countLabelEl = el('div', {
    className: 'text-body-sm text-secondary',
  });
  private readonly listContainerEl = el('div', {
    className: 'custom-scroll flex max-h-[244px] flex-col overflow-y-auto',
  });

  constructor(root: HTMLElement, options: SearchPanelOptions) {
    this.options = options;
    this.clearBtnEl.setAttribute('aria-label', 'Limpiar búsqueda');
    this.updateCategoryChips();
    root.replaceChildren(
      el(
        'div',
        { className: 'flex flex-col gap-1 font-body' },
        el(
          'label',
          { className: 'text-label-md', htmlFor: this.inputEl.id },
          'Buscar edificio, facultad o servicio'
        ),
        el(
          'div',
          { className: 'relative' },
          this.inputEl,
          el(
            'span',
            {
              className:
                'pointer-events-none absolute inset-y-0 left-3 grid place-items-center [&>svg]:size-icon-md',
            },
            createIcon('search')
          ),
          this.clearBtnEl
        ),
        el(
          'div',
          {
            // On a small screen the row reaches the edges of the panel, so a cut
            // button hints at the rest
            className:
              'flex flex-wrap gap-2 py-1 compact:-mx-3 compact:scroll-px-10 compact:flex-nowrap compact:gap-1 compact:overflow-x-auto compact:px-3 compact:[scrollbar-width:none]',
          },
          ...this.chips.values()
        ),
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
        className: 'chip compact:px-2',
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
      chip.setAttribute('aria-pressed', String(isActive));
    }
  }

  private updateSelectedItem(): void {
    for (const [id, item] of this.items) {
      item.toggleAttribute('data-selected', id === this.selectedId);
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
          { className: 'p-2 text-body-md' },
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
    const text = el(
      'div',
      { className: 'min-w-0 flex-1' },
      el(
        'div',
        { className: 'flex items-baseline justify-between gap-2' },
        el(
          'div',
          {
            className: 'building-item-title min-w-0 text-body-md font-semibold',
          },
          name
        ),
        el(
          'span',
          { className: 'shrink-0 text-label-sm text-secondary' },
          CATEGORY_LABELS[category]
        )
      )
    );
    const detail = getMatchedDetail(building, this.query);
    if (detail) {
      text.append(
        el(
          'div',
          { className: 'text-body-sm text-secondary first-letter:uppercase' },
          detail
        )
      );
    }
    return el(
      'button',
      {
        type: 'button',
        className:
          'building-item flex min-h-[52px] w-full shrink-0 cursor-pointer items-center gap-3 rounded-md border-0 bg-transparent px-2 py-1 text-left font-body text-primary transition-colors hover:bg-control-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus data-selected:-outline-offset-6 data-selected:bg-control-hover data-selected:inset-ring-2 data-selected:inset-ring-(--border-accent) [&>svg]:size-[28px]',
        onclick: () => {
          this.setSelectedId(id);
          this.options.onSelectBuilding(building);
        },
      },
      createIcon(CATEGORY_ICONS[category]),
      text
    );
  }
}
