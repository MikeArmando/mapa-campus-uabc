/**
 * Georeferencing and geofence helpers for UABC Campus Sauzal.
 * Uses the equirectangular local-meter projection:
 *   x = (lon - origin.lon) * 111320 * cos(origin.lat * PI / 180)
 *   z = -(lat - origin.lat) * 110540
 */

export interface GeoOrigin {
  lat: number;
  lon: number;
}

/**
 * Center of the campus diorama (Ensenada, B.C.), aligned with
 * the OpenStreetMap footprints in `export.geojson` (see `tests/georef.test.ts`).
 */
export const CAMPUS_CENTER: GeoOrigin = {
  lat: 31.865118,
  lon: -116.667179,
};

/** Half-extents in meters of the rectangular campus diorama (540 m x 904 m). */
export const CAMPUS_HALF_EXTENT_X = 270;
export const CAMPUS_HALF_EXTENT_Z = 452;

const METERS_PER_DEG_LAT = 110540;
const METERS_PER_DEG_LON_EQUATOR = 111320;

/**
 * GeoJSON exterior ring ([lon, lat]) matching the `campus_boundary` feature
 * in `public/data/campus.geojson` (enclosing the main campus south
 * of the highway plus Escuela de Enología y Gastronomía and northern pitches,
 * without the houses next to the campus).
 */
export const CAMPUS_BOUNDARY_RING: [number, number][] = [
  [-116.668766, 31.861635],
  [-116.667814, 31.861635],
  [-116.666544, 31.862042],
  [-116.665751, 31.862268],
  [-116.665373, 31.862766],
  [-116.665373, 31.863425],
  [-116.665445, 31.8636],
  [-116.665445, 31.86428],
  [-116.665565, 31.8644],
  [-116.665565, 31.8651],
  [-116.66594, 31.86514],
  [-116.66594, 31.86585],
  [-116.6657, 31.86592],
  [-116.6657, 31.86652],
  [-116.665222, 31.866746],
  [-116.665222, 31.867968],
  [-116.668078, 31.867968],
  [-116.668078, 31.86842],
  [-116.669083, 31.86842],
  [-116.669083, 31.867741],
  [-116.668766, 31.866701],
  [-116.668766, 31.86278],
  [-116.668519, 31.86278],
  [-116.668519, 31.86229],
  [-116.668582, 31.86229],
  [-116.668582, 31.862175],
  [-116.668766, 31.862175],
  [-116.668766, 31.861635],
];

/**
 * Converts WGS84 (lat, lon) coordinates to local Three.js scene meters (x, z),
 * where +x is East and +z is South.
 */
export function latLonToLocal(
  lat: number,
  lon: number,
  origin: GeoOrigin = CAMPUS_CENTER
): { x: number; z: number } {
  const x =
    (lon - origin.lon) *
    METERS_PER_DEG_LON_EQUATOR *
    Math.cos((origin.lat * Math.PI) / 180);
  const z = -(lat - origin.lat) * METERS_PER_DEG_LAT;
  return { x, z };
}

/**
 * Inverse of `latLonToLocal`: converts local scene meters (x, z) back to WGS84 (lat, lon).
 */
export function localToLatLon(
  x: number,
  z: number,
  origin: GeoOrigin = CAMPUS_CENTER
): { lat: number; lon: number } {
  const lat = origin.lat - z / METERS_PER_DEG_LAT;
  const lon =
    origin.lon +
    x / (METERS_PER_DEG_LON_EQUATOR * Math.cos((origin.lat * Math.PI) / 180));
  return { lat, lon };
}

/**
 * Rounds a geographic coordinate to 5 decimal places (~1.1 m precision)
 * for privacy data minimization.
 */
export function roundCoord5(n: number): number {
  return Math.round(n * 1e5) / 1e5;
}

/**
 * Ray-casting point-in-polygon check.
 * Note: GeoJSON rings store vertices as `[lon, lat]`.
 */
export function isPointInPolygon(
  lat: number,
  lon: number,
  ring: [number, number][]
): boolean {
  if (ring.length < 3) {
    return false;
  }

  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersects =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Convenience geofence check against `CAMPUS_BOUNDARY_RING`.
 */
export function isInsideCampus(lat: number, lon: number): boolean {
  return isPointInPolygon(lat, lon, CAMPUS_BOUNDARY_RING);
}
