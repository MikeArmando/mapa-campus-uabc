import fs from 'node:fs';
import { latLonToLocal } from '../src/geo/georef';
import type { CampusGeoJSON } from '../src/types/campus';

export const HIGHWAY = 'Carretera Tijuana–Ensenada';
/** The campus roundabout and the two roads that join it to the highway. */
export const ROUNDABOUT = 'r-10';
const ACCESS_ROADS = ['r-1', 'r-2'];

export const campus = JSON.parse(
  fs.readFileSync(
    new URL('../public/data/campus.geojson', import.meta.url),
    'utf-8'
  )
) as CampusGeoJSON;

export interface Road {
  id: string;
  name?: string;
  half: number;
  points: { x: number; z: number }[];
}

export const roads: Road[] = campus.features.flatMap(
  ({ geometry, properties }) => {
    if (geometry.type !== 'LineString' || !('kind' in properties)) return [];
    const { id, name, width = 0 } = properties;
    const points = geometry.coordinates.map(([lon, lat]) =>
      latLonToLocal(lat, lon)
    );
    return [{ id, name, half: width / 2, points }];
  }
);
/** The highway with its ramps, the roundabout and its access roads. */
export const trafficRoads = roads.filter(
  ({ id, name }) =>
    name === HIGHWAY || id === ROUNDABOUT || ACCESS_ROADS.includes(id)
);

export function isOnRoad(
  { x, z }: { x: number; z: number },
  { points, half }: Road
): boolean {
  return points.slice(1).some((b, i) => {
    const a = points[i];
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const along = ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz);
    const t = Math.max(0, Math.min(1, along));
    return Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < half;
  });
}
