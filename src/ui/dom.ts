/** Creates an element with its properties and children in one expression. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Omit<HTMLElementTagNameMap[K], 'style'>> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

/**
 * Replaces the content of `root` and returns the focus to its element if it
 * stays, or to `fallback` if it goes away. `render` runs here because moving
 * that element drops the focus.
 */
export function renderKeepingFocus(
  root: HTMLElement,
  render: () => HTMLElement,
  fallback: HTMLElement
): void {
  const focused = document.activeElement;
  const hadFocus = root.contains(focused);
  root.replaceChildren(render());
  if (!hadFocus || !(focused instanceof HTMLElement)) return;
  const target = root.contains(focused) ? focused : fallback;
  target.focus({ preventScroll: true });
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
