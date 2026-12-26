import * as THREE from 'three';
import { lerp, offsetPolygon, type Pt2 } from './footprint';
import { createQuadGeometry, mergeParts, paintGeometry } from './geometry';

const WINDOW_WIDTH = 2;
const WINDOW_HEIGHT = 1.75;

/** Raised rim that follows a footprint, open in the middle. */
export function createRimGeometry(
  outer: Pt2[],
  inner: Pt2[],
  y0: number,
  y1: number,
  innerY: number
): THREE.BufferGeometry {
  const quads: number[][][] = [];
  for (let i = 0; i < outer.length; i++) {
    const k = (i + 1) % outer.length;
    const [ax, az] = outer[i];
    const [bx, bz] = outer[k];
    const [cx, cz] = inner[k];
    const [dx, dz] = inner[i];
    quads.push(
      [
        [ax, y0, az],
        [ax, y1, az],
        [bx, y1, bz],
        [bx, y0, bz],
      ],
      [
        [ax, y1, az],
        [dx, y1, dz],
        [cx, y1, cz],
        [bx, y1, bz],
      ],
      [
        [dx, y1, dz],
        [dx, innerY, dz],
        [cx, innerY, cz],
        [cx, y1, cz],
      ]
    );
  }
  return createQuadGeometry(quads);
}

/** Side walls for the ink hull; the normal holds the outward direction. */
export function createHullGeometry(
  pts: Pt2[],
  y0: number,
  y1: number
): THREE.BufferGeometry {
  const out = offsetPolygon(pts, 1);
  const positions: number[] = [];
  const normals: number[] = [];
  const push = (i: number, top: boolean): void => {
    positions.push(pts[i][0], top ? y1 : y0, pts[i][1]);
    normals.push(out[i][0] - pts[i][0], top ? 0.8 : 0, out[i][1] - pts[i][1]);
  };
  for (let i = 0; i < pts.length; i++) {
    const k = (i + 1) % pts.length;
    push(i, false);
    push(i, true);
    push(k, true);
    push(i, false);
    push(k, true);
    push(k, false);
  }
  if (y0 <= 0.1) {
    // Contact line around the base, just above the road paint
    for (let i = 0; i < pts.length; i++) {
      const k = (i + 1) % pts.length;
      const [ax, az] = pts[i];
      const [bx, bz] = pts[k];
      const an = [out[i][0] - ax, 0, out[i][1] - az];
      const bn = [out[k][0] - bx, 0, out[k][1] - bz];
      const y = 0.5;
      positions.push(ax, y, az, bx, y, bz, bx, y, bz);
      normals.push(0, 0, 0, ...bn, 0, 0, 0);
      positions.push(ax, y, az, ax, y, az, bx, y, bz);
      normals.push(0, 0, 0, ...an, ...bn);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

export function createWindowGlassGeometry(): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(WINDOW_WIDTH, WINDOW_HEIGHT).translate(
    0,
    0,
    0.16
  );
}

export function createWindowFrameGeometry(): THREE.BufferGeometry {
  const w = WINDOW_WIDTH;
  const h = WINDOW_HEIGHT;
  const boxes = [
    new THREE.BoxGeometry(w + 0.4, h + 0.4, 0.16).translate(0, 0, 0.06),
    new THREE.BoxGeometry(w + 0.8, 0.24, 0.44).translate(
      0,
      -h * 0.5 - 0.22,
      0.2
    ),
  ];
  for (const box of boxes) {
    // The last face looks into the wall
    box.setIndex(Array.from(box.index!.array).slice(0, 30));
  }
  return mergeParts([
    ...boxes,
    new THREE.PlaneGeometry(0.13, h).translate(0, 0, 0.2),
    new THREE.PlaneGeometry(w, 0.13).translate(0, h * 0.14, 0.2),
  ]);
}

/** Striped sloped awning that hangs over a window, in local wall space. */
export function createAwningGeometry(
  stripeColor: THREE.Color,
  creamColor: THREE.Color
): THREE.BufferGeometry {
  const stripes = 5;
  const half = 1.45;
  const top = WINDOW_HEIGHT * 0.5 + 0.5;
  const low = top - 0.62;
  const depth = 1.25;
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < stripes; i++) {
    const x1 = lerp(-half, half, i / stripes);
    const x2 = lerp(-half, half, (i + 1) / stripes);
    parts.push(
      paintGeometry(
        createQuadGeometry([
          [
            [x1, low, depth],
            [x2, low, depth],
            [x2, top, 0.05],
            [x1, top, 0.05],
          ],
          [
            [x1, low - 0.32, depth],
            [x2, low - 0.32, depth],
            [x2, low, depth],
            [x1, low, depth],
          ],
        ]),
        i % 2 === 0 ? stripeColor : creamColor
      )
    );
  }
  const side = createQuadGeometry([
    [
      [-half, low, 0.05],
      [-half, low, depth],
      [-half, top, 0.05],
      [-half, top, 0.05],
    ],
    [
      [half, low, depth],
      [half, low, 0.05],
      [half, top, 0.05],
      [half, top, 0.05],
    ],
  ]);
  parts.push(paintGeometry(side, stripeColor));
  return mergeParts(parts);
}
