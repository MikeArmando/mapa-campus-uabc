import { ANONYMOUS_LABEL, personLabel, type Person } from '../scene/person';
import { el, renderKeepingFocus } from './dom';
import { createIcon } from './icon';

export interface PersonCardOptions {
  /** Null once the person is no longer on the map. */
  getPerson: (look: number) => Person | null;
  portraitOf: (person: Person) => string;
  onReport: (noteId: string) => void;
  onClose: () => void;
  /** The person left the map while their profile was open. */
  onLeave: () => void;
}

/** The profile of a person on the map: their figure, name and note. */
export class PersonCard {
  private readonly root: HTMLElement;
  private readonly options: PersonCardOptions;
  private openLook: number | null = null;
  private content = '';

  // Updated in place: replacing them would drop the keyboard focus
  private readonly title = el('h2', { tabIndex: -1 });
  private readonly closeButton = el(
    'button',
    {
      type: 'button',
      className: 'icon-btn',
      onclick: () => this.options.onClose(),
    },
    createIcon('close')
  );
  private readonly reportButton = el(
    'button',
    { type: 'button', className: 'report-note' },
    createIcon('report'),
    'Reportar nota'
  );

  constructor(root: HTMLElement, options: PersonCardOptions) {
    this.root = root;
    this.options = options;
    this.closeButton.setAttribute('aria-label', 'Cerrar perfil');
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
      this.options.onLeave();
      return;
    }
    const content = JSON.stringify(person);
    if (content === this.content) return;
    this.content = content;
    const hadFocus = this.root.contains(document.activeElement);
    renderKeepingFocus(this.root, () => this.createCard(person));
    // The button to report goes away with the note
    if (hadFocus && !this.root.contains(document.activeElement)) {
      this.title.focus({ preventScroll: true });
    }
  }

  private createCard(person: Person): HTMLElement {
    const { note, isMe } = person;
    const label = personLabel(person);
    this.title.className = `brand-font building-card-title${label ? '' : ' is-anonymous'}`;
    this.title.textContent = label || ANONYMOUS_LABEL;
    const card = el(
      'article',
      { className: 'building-card person-card' },
      ...(note ? [el('p', { className: 'note-text' }, note.text)] : []),
      el('img', { src: this.options.portraitOf(person), alt: '' }),
      this.title,
      this.closeButton
    );
    if (note && !isMe) {
      this.reportButton.onclick = () => this.options.onReport(note.id);
      card.append(this.reportButton);
    }
    return card;
  }
}
