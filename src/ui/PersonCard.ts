import { ANONYMOUS_LABEL, personLabel, type Person } from '../scene/person';
import { el, renderKeepingFocus } from './dom';
import { createIcon } from './icon';
import { createIconButton } from './iconButton';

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
  private readonly title = el('h2', {
    className: 'step-title',
    tabIndex: -1,
  });
  private readonly closeButton = createIconButton(
    'close',
    'Cerrar perfil',
    () => this.options.onClose(),
    '-mr-2'
  );
  private readonly reportButton = el(
    'button',
    { type: 'button', className: 'button-quiet' },
    createIcon('report'),
    'Reportar nota'
  );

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
      this.options.onLeave();
      return;
    }
    const content = JSON.stringify(person);
    if (content === this.content) return;
    this.content = content;
    // The button to report goes away with the note
    renderKeepingFocus(this.root, () => this.createCard(person), this.title);
  }

  private createCard(person: Person): HTMLElement {
    const { note, isMe } = person;
    this.title.textContent = personLabel(person) || ANONYMOUS_LABEL;
    const card = el(
      'article',
      {
        className:
          'custom-scroll flex min-h-0 flex-col gap-4 overflow-y-auto p-4 font-body text-body-md [&>*]:shrink-0',
      },
      el(
        'header',
        { className: 'flex items-start gap-2' },
        el('img', {
          src: this.options.portraitOf(person),
          alt: '',
          className:
            'size-[64px] shrink-0 rounded-full border-2 border-outline bg-default',
        }),
        el(
          'div',
          { className: 'min-w-0 flex-1 pt-[6px]' },
          this.title,
          ...(note
            ? []
            : [
                el(
                  'p',
                  { className: 'm-0 mt-[2px] text-body-sm text-secondary' },
                  'Sin nota'
                ),
              ])
        ),
        this.closeButton
      )
    );
    if (note) {
      card.append(
        el(
          'blockquote',
          {
            className: 'm-0 rounded-md bg-bubble px-4 py-3 wrap-anywhere',
          },
          note.text
        )
      );
    }
    if (note && !isMe) {
      this.reportButton.onclick = () => this.options.onReport(note.id);
      card.append(this.reportButton);
    }
    return card;
  }
}
