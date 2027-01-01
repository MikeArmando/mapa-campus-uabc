import type { BuildingCategory, BuildingProperties } from '../types/campus';
import { el } from './dom';
import { createIcon, type IconName } from './icon';
import { getDestinationDetail } from './NavigationPanel';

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

type Filter = 'all' | BuildingCategory;

const FILTERS: Filter[] = ['all', 'aulas', 'laboratorios', 'administracion'];

const SHORTCUTS: { id: string; label: string; icon: IconName }[] = [
  { id: 'b-42', label: 'Biblioteca', icon: 'library' },
  { id: 'b-59', label: 'Cafetería', icon: 'cafeteria' },
  { id: 'b-48', label: 'Gimnasio', icon: 'gym' },
  { id: 'b-44', label: 'Vicerrectoría', icon: 'administration' },
];

const CAMPUS_SERVICES = 'Servicios del campus';
const OTHER_BUILDINGS = 'Otros edificios';

const LINK_CLASS =
  'min-h-control-md w-full cursor-pointer rounded-sm border-0 bg-transparent p-0 font-body text-label-md text-accent underline-offset-[3px] hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus';
const FIELD_BUTTON_CLASS =
  'absolute inset-y-0 my-auto grid size-control-md cursor-pointer place-items-center rounded-sm border-0 bg-transparent p-0 text-primary focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-focus';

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

export function getResultDetail(
  building: BuildingProperties,
  query: string
): string {
  return (
    getMatchedDetail(building, query) ||
    getDestinationDetail(building) ||
    CATEGORY_LABELS[building.category]
  );
}

export function groupBuildings(
  buildings: BuildingProperties[]
): [title: string, buildings: BuildingProperties[]][] {
  const groups = new Map<string, BuildingProperties[]>();
  for (const building of buildings) {
    const { faculty, institute, services } = building;
    const title =
      faculty ?? institute ?? (services ? CAMPUS_SERVICES : OTHER_BUILDINGS);
    groups.set(title, [...(groups.get(title) ?? []), building]);
  }
  const rank = (title: string) => {
    if (title === CAMPUS_SERVICES) return 0;
    return title === OTHER_BUILDINGS ? 2 : 1;
  };
  return [...groups].sort(
    ([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, 'es')
  );
}

export interface SearchPanelOptions {
  onSelectBuilding: (building: BuildingProperties) => void;
  onFilterChange: (matchingIds: Set<string> | null) => void;
  onListToggle: () => void;
  onLeave: () => void;
}

export class SearchPanel {
  private readonly options: SearchPanelOptions;

  private buildings: BuildingProperties[] = [];
  private results: BuildingProperties[] = [];
  private query = '';
  private activeFilter: Filter = 'all';
  private listOpen = false;

  private readonly inputEl = el('input', {
    type: 'search',
    className:
      'h-12 w-full appearance-none rounded-md border-2 border-strong bg-input py-0 pr-control-md pl-control-md font-body placeholder-shown:pr-3 text-body-md text-primary text-ellipsis select-text placeholder:text-secondary placeholder:opacity-100 focus:border-focus focus:outline-2 focus:-outline-offset-1 focus:outline-focus [&::-webkit-search-cancel-button]:hidden',
    placeholder: 'Edificio, facultad o servicio',
    autocomplete: 'off',
    enterKeyHint: 'search',
    onfocus: () => this.openList(),
    oninput: () => this.setQuery(this.inputEl.value.trim()),
    onkeydown: (event) => {
      const [first] = this.results;
      if (event.key === 'Enter' && first) this.options.onSelectBuilding(first);
    },
  });
  private readonly searchIconEl = el(
    'span',
    {
      className:
        'pointer-events-none absolute inset-y-0 left-3 grid place-items-center [&>svg]:size-icon-md',
    },
    createIcon('search')
  );
  private readonly backBtnEl = el(
    'button',
    {
      type: 'button',
      className: `hidden left-0 ${FIELD_BUTTON_CLASS}`,
      title: 'Volver al mapa',
      onclick: () => this.options.onLeave(),
    },
    createIcon('back')
  );
  private readonly clearBtnEl = el(
    'button',
    {
      type: 'button',
      className: `hidden right-0 ${FIELD_BUTTON_CLASS}`,
      title: 'Borrar búsqueda',
      onclick: () => {
        this.inputEl.value = '';
        this.setQuery('');
        this.inputEl.focus();
      },
    },
    createIcon('close')
  );
  private readonly startEl = el('div', {
    className: 'flex shrink-0 flex-col gap-2',
  });
  // Updated in place: replacing the chosen button would drop the keyboard focus
  private readonly chips = new Map(
    FILTERS.map((filter) => [filter, this.createChip(filter)])
  );
  private readonly filtersEl = el(
    'div',
    {
      // The row reaches the edges of the panel, so a cut button hints at the rest
      className:
        'hidden -mx-4 flex shrink-0 scroll-px-10 gap-1 overflow-x-auto px-4 py-1 [scrollbar-width:none]',
    },
    ...this.chips.values()
  );
  private readonly countLabelEl = el('p', {
    className: 'hidden m-0 shrink-0 text-body-sm text-secondary empty:hidden',
  });
  private readonly listEl = el('div', {
    className:
      'hidden custom-scroll -mx-4 min-h-0 flex-auto overflow-y-auto px-2 pb-4',
  });

  constructor(root: HTMLElement, options: SearchPanelOptions) {
    this.options = options;
    this.inputEl.setAttribute(
      'aria-label',
      'Buscar edificio, facultad o servicio'
    );
    this.backBtnEl.setAttribute('aria-label', 'Volver al mapa');
    this.clearBtnEl.setAttribute('aria-label', 'Borrar búsqueda');
    this.filtersEl.setAttribute('role', 'group');
    this.filtersEl.setAttribute('aria-label', 'Categoría');
    this.countLabelEl.setAttribute('role', 'status');
    this.updateChips();
    root.replaceChildren(
      el(
        'div',
        { className: 'relative shrink-0' },
        this.backBtnEl,
        this.inputEl,
        this.searchIconEl,
        this.clearBtnEl
      ),
      this.startEl,
      this.filtersEl,
      this.countLabelEl,
      this.listEl
    );
  }

  get isListOpen(): boolean {
    return this.listOpen;
  }

  public setBuildings(buildings: BuildingProperties[]): void {
    this.buildings = buildings
      .filter((b) => !b.isContext)
      .sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
    this.renderStart();
    this.renderList();
  }

  public openList(): void {
    this.setListOpen(true);
  }

  public focusField(): void {
    this.inputEl.focus();
  }

  public reset(): void {
    this.clear();
    this.setListOpen(false);
  }

  private setListOpen(open: boolean): void {
    if (open === this.listOpen) return;
    this.listOpen = open;
    for (const element of [this.startEl, this.searchIconEl]) {
      element.classList.toggle('hidden', open);
    }
    for (const element of [
      this.backBtnEl,
      this.filtersEl,
      this.countLabelEl,
      this.listEl,
    ]) {
      element.classList.toggle('hidden', !open);
    }
    this.listEl.scrollTop = 0;
    this.options.onListToggle();
  }

  private clear(): void {
    this.inputEl.value = '';
    this.activeFilter = 'all';
    this.updateChips();
    this.setQuery('');
  }

  private setQuery(query: string): void {
    this.query = query;
    this.clearBtnEl.classList.toggle('hidden', query.length === 0);
    this.renderList();
  }

  private focusFilters(): void {
    this.chips.get('all')?.focus();
  }

  private createChip(filter: Filter): HTMLButtonElement {
    return el(
      'button',
      {
        type: 'button',
        className: 'chip px-2',
        onclick: () => {
          this.activeFilter = filter;
          this.updateChips();
          this.chips.get(filter)?.scrollIntoView({
            block: 'nearest',
            inline: 'nearest',
          });
          this.renderList();
        },
      },
      filter === 'all' ? 'Todos' : CATEGORY_LABELS[filter]
    );
  }

  private updateChips(): void {
    for (const [filter, chip] of this.chips) {
      chip.setAttribute('aria-pressed', String(filter === this.activeFilter));
    }
  }

  private renderStart(): void {
    const shortcuts = SHORTCUTS.flatMap(({ id, label, icon }) => {
      const building = this.buildings.find((b) => b.id === id);
      return building ? [this.createShortcut(building, label, icon)] : [];
    });
    this.startEl.replaceChildren(
      el(
        'ul',
        {
          className: '-mx-2 my-0 grid list-none grid-cols-4 gap-1 p-0',
        },
        ...shortcuts
      ),
      el(
        'button',
        {
          type: 'button',
          className: `-mb-2 ${LINK_CLASS}`,
          onclick: () => {
            this.openList();
            this.focusFilters();
          },
        },
        `Ver los ${this.buildings.length} edificios`
      )
    );
  }

  private createShortcut(
    building: BuildingProperties,
    label: string,
    icon: IconName
  ): HTMLLIElement {
    return el(
      'li',
      {},
      el(
        'button',
        {
          type: 'button',
          className:
            'flex w-full cursor-pointer flex-col items-center gap-1 rounded-md border-0 bg-transparent px-0 py-2 font-body text-label-sm text-primary transition-colors hover:bg-control-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus [&>svg]:size-icon-lg',
          onclick: () => this.options.onSelectBuilding(building),
        },
        createIcon(icon),
        label
      )
    );
  }

  private renderList(): void {
    if (this.buildings.length === 0) return;
    const matches = this.buildings.filter(
      (b) =>
        (this.activeFilter === 'all' || b.category === this.activeFilter) &&
        matchesQuery(b, this.query)
    );

    const isFiltered = this.activeFilter !== 'all' || this.query.length > 0;
    this.options.onFilterChange(
      isFiltered ? new Set(matches.map((b) => b.id)) : null
    );

    this.countLabelEl.textContent =
      isFiltered && matches.length > 0
        ? `${matches.length} ${matches.length === 1 ? 'edificio' : 'edificios'}`
        : '';
    this.listEl.scrollTop = 0;

    if (this.query) {
      this.results = matches;
      this.listEl.replaceChildren(
        matches.length > 0 ? this.createRows(matches) : this.createNoResults()
      );
      return;
    }
    const groups = groupBuildings(matches);
    this.results = groups.flatMap(([, buildings]) => buildings);
    this.listEl.replaceChildren(
      ...(groups.length > 0
        ? groups.flatMap(([title, buildings]) => [
            el(
              'h2',
              {
                className:
                  'm-0 px-2 pt-4 pb-1 font-heading text-heading-sm first:pt-1',
              },
              title
            ),
            this.createRows(buildings),
          ])
        : [this.createNoResults()])
    );
  }

  private createNoResults(): HTMLDivElement {
    return el(
      'div',
      { className: 'flex flex-col items-start gap-2 p-2 text-body-md' },
      el(
        'p',
        { className: 'm-0 font-bold wrap-anywhere' },
        this.query
          ? `Nada coincide con «${this.query}»`
          : 'No hay edificios de este tipo'
      ),
      el(
        'p',
        { className: 'm-0' },
        'Prueba con la clave, como E12, o con parte del nombre de un servicio.'
      ),
      el(
        'button',
        {
          type: 'button',
          className:
            'mt-2 flex min-h-control-md cursor-pointer items-center gap-2 rounded-md border border-default bg-control px-4 py-2 font-body text-label-md text-primary transition-colors hover:bg-control-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus [&>svg]:size-icon-md',
          onclick: () => {
            this.clear();
            this.focusFilters();
          },
        },
        createIcon('reset'),
        'Ver todos los edificios'
      )
    );
  }

  private createRows(buildings: BuildingProperties[]): HTMLUListElement {
    return el(
      'ul',
      { className: 'm-0 list-none p-0' },
      ...buildings.map((building) => el('li', {}, this.createRow(building)))
    );
  }

  private createRow(building: BuildingProperties): HTMLButtonElement {
    return el(
      'button',
      {
        type: 'button',
        className:
          'building-item flex min-h-[52px] w-full cursor-pointer items-center gap-3 rounded-md border-0 bg-transparent px-2 py-[6px] text-left font-body text-primary transition-colors hover:bg-control-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus [&>svg]:size-[28px]',
        onclick: () => this.options.onSelectBuilding(building),
      },
      createIcon(CATEGORY_ICONS[building.category]),
      el(
        'div',
        { className: 'min-w-0 flex-1' },
        el(
          'div',
          {
            className:
              'building-item-title truncate text-body-md font-semibold',
          },
          building.name
        ),
        el(
          'div',
          {
            className:
              'truncate text-body-sm text-secondary first-letter:uppercase',
          },
          getResultDetail(building, this.query)
        )
      )
    );
  }
}
