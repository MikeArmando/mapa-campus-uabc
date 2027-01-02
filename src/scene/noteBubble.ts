const DRAWING =
  '<path stroke-width="2" d="M5.77 9.01A5.3 5.3 0 0 1 14.3 5.15A5.78 5.78 0 0 1 25.3 8.32A5.57 5.57 0 0 1 24.75 19.33A4.95 4.95 0 0 1 15.54 20.56A4.82 4.82 0 0 1 6.73 19.33A5.3 5.3 0 0 1 5.77 9.01z"/>' +
  '<circle stroke-width="1.4" cx="5.4" cy="25.2" r="1.9"/>' +
  '<circle stroke-width="1.2" cx="8" cy="29.6" r="1"/>';

/** The cloud over a person with a note. `position` sets its height. */
export function createNoteBubble(position: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '33');
  svg.setAttribute('height', '31');
  svg.setAttribute('viewBox', '0 0 33 31');
  svg.setAttribute(
    'class',
    `note-bubble absolute left-1/2 -translate-x-1/2 overflow-visible fill-(--bg-bubble) stroke-(--border-outline) [stroke-linecap:round] [stroke-linejoin:round] ${position}`
  );
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = DRAWING;
  return svg;
}
