import * as THREE from 'three';
import { el, prefersReducedMotion } from '../ui/dom';
import { createIcon } from '../ui/icon';
import { createNoteBubble } from './noteBubble';
import { ANONYMOUS_LABEL, personLabel, type Person } from './person';
import type { PersonIndoors } from './presenceRenderer';

const MAX_FACES = 3;
const JUMP_FRAMES = [
  { transform: 'none', easing: 'ease-out' },
  { transform: 'translateY(-14px)', easing: 'ease-in' },
  { transform: 'none' },
];
const JUMP_MS = 500;
const BUBBLE_POSITION = 'bottom-[calc(100%+5px)]';
const BOX_CLASS = 'rounded-md border-2 border-outline';
/** 36 px tall, with a touch area of 44 px. A pinch on it does not zoom the page. */
const CARD_CLASS = `${BOX_CLASS} min-h-control-sm touch-none after:absolute after:inset-x-0 after:-inset-y-[6px] focus-visible:outline-offset-2`;
const LIST_ROW_CLASS =
  'min-h-control-md w-full border-0 focus-visible:-outline-offset-2';

/** Above any depth, so that these cards are never covered by a nearer one. */
const OWN_LAYER = 100_001;
const EXPANDED_LAYER = 100_002;

export interface BuildingPeopleOptions {
  anchorOf: (buildingId: string) => THREE.Vector3 | undefined;
  portraitOf: (person: Person) => string;
  onSelect: (look: number) => void;
}

interface Card {
  element: HTMLElement;
  content: string;
  isExpanded: boolean;
}

/** The person using the map first, then notes, then names. */
function byRelevance(a: PersonIndoors, b: PersonIndoors): number {
  const rank = ({ isMe, note, name }: PersonIndoors): number =>
    (isMe ? 4 : 0) + (note ? 2 : 0) + (name ? 1 : 0);
  return rank(b) - rank(a) || a.look - b.look;
}

function groupByBuilding(
  people: PersonIndoors[]
): Map<string, PersonIndoors[]> {
  const groups = new Map<string, PersonIndoors[]>();
  for (const person of people) {
    const group = groups.get(person.buildingId);
    if (group) group.push(person);
    else groups.set(person.buildingId, [person]);
  }
  for (const group of groups.values()) group.sort(byRelevance);
  return groups;
}

function rowClass(isMe: boolean, className: string): string {
  return `pointer-events-auto relative flex cursor-pointer items-center gap-[6px] py-[2px] pl-[3px] font-heading text-label-md font-semibold whitespace-nowrap text-primary focus-visible:outline-2 focus-visible:outline-focus ${isMe ? 'bg-self-subtle' : 'bg-bubble'} ${className}`;
}

function createName(name: string): HTMLElement {
  return el('span', { className: 'max-w-[150px] truncate' }, name);
}

/** Floating cards over the buildings with the people inside each one. */
export class BuildingPeople {
  private readonly container: HTMLElement;
  private readonly options: BuildingPeopleOptions;
  private readonly cards = new Map<string, Card>();
  private readonly projected = new THREE.Vector3();

  constructor(container: HTMLElement, options: BuildingPeopleOptions) {
    this.container = container;
    this.options = options;
  }

  update(
    people: PersonIndoors[],
    camera: THREE.Camera,
    width: number,
    height: number
  ): void {
    const groups = groupByBuilding(people);
    for (const [id, card] of this.cards) {
      if (groups.has(id)) continue;
      card.element.remove();
      this.cards.delete(id);
    }
    for (const [id, group] of groups) {
      const anchor = this.options.anchorOf(id);
      if (!anchor) continue;
      const { element, isExpanded } = this.syncCard(id, group);
      const { x, y, z } = this.projected.copy(anchor).project(camera);
      element.style.display = Math.abs(z) > 1 ? 'none' : '';
      let layer = Math.round((1 - z) * 50_000);
      if (group[0].isMe) layer = OWN_LAYER;
      if (isExpanded) layer = EXPANDED_LAYER;
      element.style.zIndex = String(layer);
      element.style.transform = `translate3d(${((x * 0.5 + 0.5) * width).toFixed(1)}px, ${((-y * 0.5 + 0.5) * height).toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }

  private syncCard(id: string, people: PersonIndoors[]): Card {
    let card = this.cards.get(id);
    if (!card) {
      card = {
        element: el('div', {
          className: 'building-people absolute top-0 left-0 pb-[30px]',
        }),
        content: '',
        isExpanded: false,
      };
      this.cards.set(id, card);
      this.container.append(card.element);
    }
    if (people.length === 1) card.isExpanded = false;
    const content = JSON.stringify([card.isExpanded, people]);
    if (content !== card.content) {
      card.content = content;
      this.render(card, people);
    }
    return card;
  }

  private render(card: Card, people: PersonIndoors[]): void {
    const hadFocus = card.element.contains(document.activeElement);
    const summary =
      people.length === 1
        ? this.createPerson(people[0], false)
        : this.createSummary(card, people);
    card.element.replaceChildren(summary);
    if (card.isExpanded) {
      card.element.prepend(
        el(
          'div',
          {
            className: `building-people-list custom-scroll pointer-events-auto mb-1 max-h-[190px] touch-pan-y overflow-y-auto bg-bubble ${BOX_CLASS}`,
          },
          ...people.map((person) => this.createPerson(person, true))
        )
      );
    }
    if (hadFocus) summary.focus();
  }

  /** In a list there is no room for clouds, so the icon goes in the row. */
  private createPerson(person: PersonIndoors, isInList: boolean): HTMLElement {
    const { look, note, isMe } = person;
    const label = personLabel(person);
    const face = this.createFace(person);
    if (note && !isInList) face.append(createNoteBubble(BUBBLE_POSITION));
    const children: Node[] = [face];
    if (label) children.push(createName(label));
    else if (isInList) {
      children.push(
        el('span', { className: 'font-medium text-secondary' }, ANONYMOUS_LABEL)
      );
    }
    if (note && isInList) children.push(createIcon('note'));
    const hasText = children.length > 1;
    const button = el(
      'button',
      {
        type: 'button',
        className: rowClass(
          isMe,
          `${isInList ? LIST_ROW_CLASS : CARD_CLASS} ${hasText ? 'pr-[10px]' : 'pr-[3px]'}`
        ),
        onclick: () => {
          if (!prefersReducedMotion()) face.animate(JUMP_FRAMES, JUMP_MS);
          this.options.onSelect(look);
        },
      },
      ...children
    );
    const action = note ? 'Leer nota de' : 'Ver a';
    button.setAttribute('aria-label', `${action} ${label || ANONYMOUS_LABEL}`);
    return button;
  }

  private createSummary(card: Card, people: PersonIndoors[]): HTMLElement {
    const first = personLabel(people[0]);
    const hasNote = !card.isExpanded && people.some(({ note }) => note);
    const button = el(
      'button',
      {
        type: 'button',
        // The person using the map is always the first one
        className: rowClass(people[0].isMe, `${CARD_CLASS} pr-[10px]`),
        onclick: () => {
          card.isExpanded = !card.isExpanded;
        },
      },
      el(
        'span',
        { className: 'relative flex' },
        ...people.slice(0, MAX_FACES).map((person) => this.createFace(person)),
        ...(hasNote ? [createNoteBubble(BUBBLE_POSITION)] : [])
      ),
      ...(first ? [createName(first)] : []),
      el(
        'span',
        {},
        first ? `y ${people.length - 1} más` : `${people.length} personas`
      )
    );
    button.setAttribute('aria-expanded', String(card.isExpanded));
    return button;
  }

  private createFace(person: PersonIndoors): HTMLElement {
    const picture = el('img', {
      src: this.options.portraitOf(person),
      alt: '',
      draggable: false,
      className:
        'block size-[28px] rounded-full border-[1.5px] border-outline bg-default',
    });
    return el(
      'span',
      { className: 'relative shrink-0 not-first:-ml-[9px]' },
      picture
    );
  }

  dispose(): void {
    this.container.replaceChildren();
    this.cards.clear();
  }
}
