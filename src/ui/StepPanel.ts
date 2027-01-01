export type Step =
  | 'search'
  | 'building'
  | 'notice'
  | 'navigation'
  | 'people'
  | 'consent'
  | 'privacy'
  | 'person';

export interface ShowStepOptions {
  /** For a change that the person did not ask for. */
  keepFocusOutside?: boolean;
}

/** Shows one step at a time, each in its own `data-step` element. */
export class StepPanel {
  private readonly root: HTMLElement;
  private readonly steps: HTMLElement[];

  constructor(root: HTMLElement) {
    this.root = root;
    this.steps = [...root.querySelectorAll<HTMLElement>('[data-step]')];
  }

  get current(): Step {
    return this.root.dataset.current as Step;
  }

  show(step: Step, { keepFocusOutside = false }: ShowStepOptions = {}): void {
    const focused = document.activeElement;
    const isFocusOutside =
      focused !== document.body && !this.root.contains(focused);
    this.root.dataset.current = step;
    for (const element of this.steps) {
      element.classList.toggle('hidden', element.dataset.step !== step);
    }
    if (keepFocusOutside && isFocusOutside) return;
    this.getTitle()?.focus({ preventScroll: true });
  }

  hasTitleFocus(): boolean {
    return document.activeElement === this.getTitle();
  }

  private getTitle(): HTMLElement | null {
    const step = this.steps.find(
      (element) => element.dataset.step === this.current
    );
    return step?.querySelector<HTMLElement>('h1, h2') ?? null;
  }
}
