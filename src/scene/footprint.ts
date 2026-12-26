import { isPointInPolygon, latLonToLocal } from '../geo/georef';
import type { LonLat } from '../types/campus';

/** Point on the ground in scene meters: [x, z]. */
export type Pt2 = [number, number];

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function ringToLocal(ring: LonLat[]): Pt2[] {
  return ring.map(([lon, lat]) => {
    const { x, z } = latLonToLocal(lat, lon);
    return [x, z];
  });
}

export function signedArea(pts: Pt2[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    area += x1 * z2 - x2 * z1;
  }
  return area * 0.5;
}

/** Open outline of a GeoJSON polygon, without repeated points. */
export function polygonToFootprint([ring = []]: LonLat[][]): Pt2[] {
  return cleanRing(ring);
}

/** Courtyards of a GeoJSON polygon, wound so that outward is into them. */
export function polygonToHoles([, ...rings]: LonLat[][]): Pt2[][] {
  return rings.map((ring) => cleanRing(ring).reverse());
}

function cleanRing(ring: LonLat[]): Pt2[] {
  const cleaned: Pt2[] = [];
  for (const p of ringToLocal(ring)) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.15) {
      cleaned.push(p);
    }
  }
  if (cleaned.length > 2) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.15) {
      cleaned.pop();
    }
  }
  // Standardize winding so signedArea > 0 => outward normal is (dz/len, -dx/len)
  if (signedArea(cleaned) < 0) cleaned.reverse();
  return cleaned;
}

export function boundsOf(pts: Pt2[]): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  const xs = pts.map(([x]) => x);
  const zs = pts.map(([, z]) => z);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  };
}

/** Moves every edge outward by `dist`, or inward if it is negative. */
export function offsetPolygon(pts: Pt2[], dist: number): Pt2[] {
  const n = pts.length;
  return pts.map((curr, i) => {
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];

    const d1x = curr[0] - prev[0];
    const d1z = curr[1] - prev[1];
    const l1 = Math.hypot(d1x, d1z) || 1;
    const n1x = d1z / l1;
    const n1z = -d1x / l1;

    const d2x = next[0] - curr[0];
    const d2z = next[1] - curr[1];
    const l2 = Math.hypot(d2x, d2z) || 1;
    const n2x = d2z / l2;
    const n2z = -d2x / l2;

    let bx = n1x + n2x;
    let bz = n1z + n2z;
    const bl = Math.hypot(bx, bz);
    if (bl < 0.05) return [curr[0] + n1x * dist, curr[1] + n1z * dist];
    bx /= bl;
    bz /= bl;
    const dot = Math.max(0.55, bx * n1x + bz * n1z);
    const scale = Math.min(1.65, 1 / dot) * dist;
    return [curr[0] + bx * scale, curr[1] + bz * scale];
  });
}

export function isInsidePolygon(x: number, z: number, pts: Pt2[]): boolean {
  return isPointInPolygon(z, x, pts);
}

export function distanceToSegment(
  x: number,
  z: number,
  [x1, z1]: Pt2,
  [x2, z2]: Pt2
): number {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const along = ((x - x1) * dx + (z - z1) * dz) / (dx * dx + dz * dz || 1e-9);
  const t = Math.max(0, Math.min(1, along));
  return Math.hypot(x - x1 - dx * t, z - z1 - dz * t);
}

/** Adds points to a line so that none is farther than `step` from the next. */
export function subdivide(pts: Pt2[], step: number): Pt2[] {
  return pts.flatMap((b, i) => {
    if (i === 0) return [b];
    const a = pts[i - 1];
    const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step) || 1;
    return Array.from({ length: count }, (_, k): Pt2 => [
      lerp(a[0], b[0], (k + 1) / count),
      lerp(a[1], b[1], (k + 1) / count),
    ]);
  });
}

/** True inside the polygon or closer than `margin` to its edges. */
export function isNearPolygon(
  x: number,
  z: number,
  pts: Pt2[],
  margin: number
): boolean {
  return (
    isInsidePolygon(x, z, pts) ||
    pts.some(
      (p, i) => distanceToSegment(x, z, p, pts[(i + 1) % pts.length]) < margin
    )
  );
}

/** Clips a polygon to the rectangle centered at the origin. */
export function clipToRect(poly: Pt2[], halfX: number, halfZ: number): Pt2[] {
  const sides: [axis: 0 | 1, limit: number][] = [
    [0, -halfX],
    [0, halfX],
    [1, -halfZ],
    [1, halfZ],
  ];
  let output = poly;
  for (const [axis, limit] of sides) {
    const isInside = (p: Pt2): boolean =>
      limit < 0 ? p[axis] >= limit : p[axis] <= limit;
    const cross = (a: Pt2, b: Pt2): Pt2 => {
      const t = (limit - a[axis]) / (b[axis] - a[axis] || 1e-9);
      const other = 1 - axis;
      const value = a[other] + t * (b[other] - a[other]);
      return axis === 0 ? [limit, value] : [value, limit];
    };
    const input = output;
    output = [];
    for (let i = 0; i < input.length; i++) {
      const curr = input[i];
      const prev = input[(i + input.length - 1) % input.length];
      if (isInside(curr) !== isInside(prev)) output.push(cross(prev, curr));
      if (isInside(curr)) output.push(curr);
    }
  }
  return output;
}
