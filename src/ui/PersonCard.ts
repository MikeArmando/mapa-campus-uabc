import { ANONYMOUS_LABEL, personLabel, type Person } from '../scene/person';
import { el } from './dom';
import { createIcon } from './icon';

export interface PersonCardOptions {
  /** Null once the person is no longer on the map. */
  getPerson: (look: number) => Person | null;
  portraitOf: (person: Person) => string;
  onReport: (noteId: string) => void;
}

/** The profile of a person on the map: their figure, name and note. */
export class PersonCard {
  private readonly root: HTMLElement;
  private readonly options: PersonCardOptions;
  private openLook: number | null = null;
  private content = '';

  constructor(root: HTMLElement, options: PersonCardOptions) {
    this.root = root;
    this.options = options;
  }

  open(look: number): void {
    this.close();
    this.openLook = look;
    this.refresh();
  }

  close(): void {
    this.openLook = null;
    this.content = '';
    this.root.replaceChildren();
  }

  refresh(): void {
    if (this.openLook === null) return;
    const person = this.options.getPerson(this.openLook);
    if (!person) {
      this.close();
      return;
    }
    const content = JSON.stringify(person);
    if (content === this.content) return;
    this.content = content;
    this.root.replaceChildren(this.createCard(person));
  }

  private createCard(person: Person): HTMLElement {
    const { note, isMe } = person;
    const label = personLabel(person);
    const closeButton = el(
      'button',
      { type: 'button', className: 'icon-btn', onclick: () => this.close() },
      createIcon('close')
    );
    closeButton.setAttribute('aria-label', 'Cerrar perfil');
    const card = el(
      'article',
      { className: 'glass-panel building-card person-card fade-in-up' },
      ...(note ? [el('p', { className: 'note-text' }, note.text)] : []),
      el('img', { src: this.options.portraitOf(person), alt: '' }),
      el(
        'h2',
        {
          className: `brand-font building-card-title${label ? '' : ' is-anonymous'}`,
        },
        label || ANONYMOUS_LABEL
      ),
      closeButton
    );
    if (note && !isMe) {
      card.append(
        el(
          'button',
          {
            type: 'button',
            className: 'report-note',
            onclick: () => this.options.onReport(note.id),
          },
          createIcon('report'),
          'Reportar nota'
        )
      );
    }
    return card;
  }
}
