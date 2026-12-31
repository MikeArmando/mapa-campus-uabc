const DESTINATION = 'var(--icon-fill-destination)';
const PRIMARY = 'var(--icon-fill-primary)';
const SECONDARY = 'var(--icon-fill-secondary)';
const TERTIARY = 'var(--icon-fill-tertiary)';
const GLASS = 'var(--icon-fill-glass)';
const PAPER = 'var(--icon-fill-paper)';
const SELF = 'var(--icon-fill-self)';
const OUTLINE = 'var(--icon-outline)';

const line = (d: string): string => `<path d="${d}"/>`;
const dots = (d: string): string => `<path stroke-width="3.4" d="${d}"/>`;
/** A reflection, left out where the icon has a single color. */
const shine = (d: string): string => `<path class="shine" d="${d}"/>`;
/** A stroke with nothing behind it, which the night would hide. */
const air = (d: string): string => `<path class="air" d="${d}"/>`;

const shape = (fill: string, d: string): string =>
  `<path fill="${fill}" d="${d}"/>`;
const circle = (fill: string, x: number, y: number, r: number): string =>
  `<circle fill="${fill}" cx="${x}" cy="${y}" r="${r}"/>`;
const rect = (
  fill: string,
  [x, y, width, height]: [number, number, number, number],
  radius: number,
  transform = ''
): string =>
  `<rect fill="${fill}" x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" transform="${transform}"/>`;

/** A colored stroke with an outline: a wide stroke under a thin one. */
const outlined = (color: string, tag: string, geometry: string): string =>
  `<${tag} class="wide" stroke-width="7.2" ${geometry}/>` +
  `<${tag} class="core" stroke="${color}" stroke-width="2.8" ${geometry}/>`;
const ribbon = (color: string, d: string): string =>
  outlined(color, 'path', `d="${d}"`);
const chainLink = (color: string, x: number): string =>
  outlined(
    color,
    'rect',
    `x="${x}" y="11.5" width="15.5" height="9" rx="4.5" transform="rotate(-45 16 16)"`
  );

const EYE =
  shape(
    PAPER,
    'M2.4 16C5.4 10 10.3 6.8 16 6.8S26.6 10 29.6 16C26.6 22 21.7 25.2 16 25.2S5.4 22 2.4 16z'
  ) +
  circle(GLASS, 16, 16, 5.8) +
  dots('M16 16h.1');

/** Drawn for this map, on a grid of 32. */
const DRAWINGS = {
  search:
    shape(PRIMARY, 'M19 22.2l3.2-3.2 6 5.4a2.6 2.6 0 0 1-3.8 3.8z') +
    circle(GLASS, 13, 13, 9.3) +
    shine('M8 12.6a5.4 5.4 0 0 1 4.2-4.5'),
  destination:
    shape(
      DESTINATION,
      'M16 29.3C11.6 24.8 5.6 18.6 5.6 12.8a10.4 10.4 0 0 1 20.8 0c0 5.8-6 12-10.4 16.5z'
    ) +
    circle(PAPER, 16, 12.6, 3.9) +
    shine('M9.4 12.2a6.6 6.6 0 0 1 2.4-4.6'),
  directions:
    shape(
      DESTINATION,
      'M28 5.6 19.6 27.2c-.6 1.5-2.7 1.4-3.2-.1l-2.6-8.2-8.7-2.8c-1.5-.5-1.6-2.6-.1-3.2L26.4 4c1-.4 2 .6 1.6 1.6z'
    ) + line('M26.6 5.4 13.8 18.9'),
  ownLocation:
    line('M16 2.4v4M16 25.6v4M2.4 16h4M25.6 16h4') +
    circle(PAPER, 16, 16, 9.4) +
    circle(SELF, 16, 16, 4),
  center:
    line(
      'M4 10V7a3 3 0 0 1 3-3h3M22 4h3a3 3 0 0 1 3 3v3M28 22v3a3 3 0 0 1-3 3h-3M10 28H7a3 3 0 0 1-3-3v-3'
    ) +
    circle(PRIMARY, 16, 16, 5.6) +
    shine('M13.4 15.6a2.8 2.8 0 0 1 1.6-2'),
  copyLink: chainLink(GLASS, 2.5) + chainLink(PAPER, 14),
  stop:
    circle(PRIMARY, 16, 16, 12.6) +
    ribbon(PAPER, 'M11.8 11.8l8.4 8.4M20.2 11.8l-8.4 8.4'),
  options:
    line(
      'M3.6 7.6H17M24.2 7.6h4.2M3.6 16h3.6M14.4 16h14M3.6 24.4h14.2M25 24.4h3.4'
    ) +
    circle(PAPER, 20.6, 7.6, 3.6) +
    circle(PAPER, 10.8, 16, 3.6) +
    circle(PAPER, 21.4, 24.4, 3.6),
  library:
    rect(PRIMARY, [3.4, 8, 7.4, 20], 1.8) +
    rect(SECONDARY, [10.8, 4.4, 7.4, 23.6], 1.8) +
    rect(TERTIARY, [20, 7, 7, 20.6], 1.8, 'rotate(-13 23.5 17)') +
    line('M3.4 13.4h7.4M10.8 22.4h7.4'),
  cafeteria:
    air('M10.4 7.6c-1.8-1.7 1.6-2.8 0-4.8M16.8 7.6c-1.8-1.7 1.6-2.8 0-4.8') +
    shape(PAPER, 'M21.4 14h2.2a4.2 4.2 0 0 1 0 8.6h-2.8z') +
    shape(
      PRIMARY,
      'M4.4 11.6h18.2l-.8 10.2a7 7 0 0 1-7 6.4h-2.6a7 7 0 0 1-7-6.4z'
    ) +
    shine('M8.6 15.4l.4 5'),
  gym: `<g transform="rotate(-32 16 16)">${
    rect(PAPER, [9, 14, 14, 4], 0) +
    rect(SECONDARY, [1.6, 11.4, 5, 9.2], 1.8) +
    rect(SECONDARY, [25.4, 11.4, 5, 9.2], 1.8) +
    rect(PRIMARY, [5.4, 7.8, 6, 16.4], 2.4) +
    rect(PRIMARY, [20.6, 7.8, 6, 16.4], 2.4)
  }</g>`,
  administration:
    rect(PAPER, [6, 12, 20, 12], 0) +
    line('M11 13v10M16 13v10M21 13v10') +
    rect(SECONDARY, [3.4, 23.4, 25.2, 5.2], 1.8) +
    shape(
      PRIMARY,
      'M14.8 3.7a2.4 2.4 0 0 1 2.4 0l11 6c1.3.7.8 2.9-.8 2.9H4.6c-1.6 0-2.1-2.2-.8-2.9z'
    ),
  classrooms:
    air('M16 8V2.6') +
    shape(TERTIARY, 'M16 2.6h6.6l-1.8 2 1.8 2H16z') +
    shape(
      SECONDARY,
      'M5.8 15h20.4v12.2a1.4 1.4 0 0 1-1.4 1.4H7.2a1.4 1.4 0 0 1-1.4-1.4z'
    ) +
    shape(
      PRIMARY,
      'M14.8 8.5a2 2 0 0 1 2.4 0l11.2 7c1.3 1 .8 2.6-.8 2.6H4.4c-1.6 0-2.1-1.6-.8-2.6z'
    ) +
    shape(PAPER, 'M12.8 28.6v-3.4a3.2 3.2 0 0 1 6.4 0v3.4z'),
  laboratory:
    shape(
      PAPER,
      'M12.4 5v7L5.3 23.6a3.2 3.2 0 0 0 2.8 4.9h15.8a3.2 3.2 0 0 0 2.8-4.9L19.6 12V5z'
    ) +
    shape(
      TERTIARY,
      'M8.6 18.4c3-1.6 5 1.4 8 .3 2.6-1 4.6-1.4 6.9-.3l3.2 5.2a3.2 3.2 0 0 1-2.8 4.9H8.1a3.2 3.2 0 0 1-2.8-4.9z'
    ) +
    rect(SECONDARY, [10.2, 2.4, 11.6, 4], 2) +
    shine('M10.6 22.4l-1.2 2'),
  otherBuilding:
    rect(PRIMARY, [16, 12, 12, 16.6], 1.8) +
    rect(GLASS, [4.4, 3.6, 14.4, 25], 1.8) +
    shape(PAPER, 'M9.2 28.6v-4.4a2.4 2.4 0 0 1 4.8 0v4.4z') +
    line('M9 9h1M13.5 9h1M9 14.5h1M13.5 14.5h1M23.4 17.5h.2M23.4 22.5h.2'),
  // Two students like the figures of the map: skin and cap have no token
  people:
    shape(
      TERTIARY,
      'M17.6 28.4v-4.2c0-4 2.4-6.4 5.8-6.4s6 2.4 6.2 6.8a1.6 1.6 0 0 1-1.6 1.8z'
    ) +
    circle('#d99a73', 23, 12.4, 4.6) +
    shape(
      OUTLINE,
      'M18.4 12c0-3.4 2-5.4 4.8-5.4s4.6 2 4.5 5c-2.5.2-4.4-.8-5.4-2.4-.7 1.5-2 2.5-3.9 2.8z'
    ) +
    shape(
      PRIMARY,
      'M2.6 28.4v-3c0-4.4 3.6-7 8.2-7s8.2 2.6 8.2 7v1.4a1.6 1.6 0 0 1-1.6 1.6z'
    ) +
    circle('#ffd9bd', 10.8, 13, 5.6) +
    shape('#e8584f', 'M5.2 11.6c0-3.8 2.4-6.4 5.6-6.4s5.6 2.6 5.6 6.4z') +
    circle('#e8584f', 10.8, 4.4, 1.7) +
    '<path stroke-width="2" d="M8.8 14.4h.01M12.8 14.4h.01"/>',
  sharing: EYE + shine('M13.2 15a3 3 0 0 1 1.4-1.7'),
  notSharing: EYE + ribbon(PRIMARY, 'M6.5 26 25.5 6'),
  note:
    shape(
      PAPER,
      'M16 4.2c7.2 0 12.6 4.2 12.6 9.9S23.2 24 16 24c-1.3 0-2.6-.1-3.8-.4L6 28l.9-6.3c-2.2-1.8-3.5-4.5-3.5-7.6 0-5.7 5.4-9.9 12.6-9.9z'
    ) + dots('M10.5 14.2h.1M16 14.2h.1M21.5 14.2h.1'),
  report:
    shape(
      PRIMARY,
      'M8 5.4c4.6-2.6 7.4 1.2 11.6.6 2.2-.3 4-.9 6.8-1.6l-2.4 6.2 2.4 6.6c-6.4 2.8-11-1.8-18.4.6z'
    ) + rect(SECONDARY, [5, 2.6, 3.8, 26.8], 1.9),
  openPage:
    rect(PAPER, [7.6, 2.6, 16.8, 26.8], 3.6) +
    rect(GLASS, [11, 6.8, 10, 15.6], 1) +
    line('M15.2 26h1.6'),
  warning:
    circle(SECONDARY, 16, 16, 12.6) +
    line('M16 9.2v8') +
    dots('M16 22.4h.1') +
    shine('M7.8 14.2a8.6 8.6 0 0 1 4-5.6'),
  reset:
    ribbon(GLASS, 'M9.4 9.2A10 10 0 1 1 6.2 18.4') +
    shape(GLASS, 'M4.2 3.4v10.4h10.4z'),
  done: ribbon(TERTIARY, 'M5.6 17.2l7 7.2L26.4 8.2'),
};

/** From Lucide (ISC license), on a grid of 24. */
const CONTROLS = {
  back: line('m12 19-7-7 7-7') + line('M19 12H5'),
  close: line('M18 6 6 18') + line('m6 6 12 12'),
  fold: line('m6 9 6 6 6-6'),
};

/** Mostly strokes, so the night turns their ink light instead of adding a halo. */
const LINE_STYLES: Partial<Record<keyof typeof DRAWINGS, string>> = {
  ownLocation: 'ink line open',
  options: 'ink line open',
  center: 'ink line',
};

export type IconName = keyof typeof DRAWINGS | keyof typeof CONTROLS;

const isControl = (name: IconName): name is keyof typeof CONTROLS =>
  name in CONTROLS;

function getMarkup(name: IconName): string {
  if (isControl(name)) return CONTROLS[name];
  const drawing = DRAWINGS[name];
  const lineStyle = LINE_STYLES[name];
  if (lineStyle) return `<g class="${lineStyle}">${drawing}</g>`;
  return `<g class="halo">${drawing}</g><g class="ink">${drawing}</g>`;
}

/** A decorative icon: the text or the `aria-label` of its button names it. */
export function createIcon(name: IconName): SVGSVGElement {
  const [viewBox, style] = isControl(name)
    ? ['0 0 24 24', 'control-icon']
    : ['-1 -1 34 34', 'drawn-icon'];
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('class', `icon ${style}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = getMarkup(name);
  return svg;
}
