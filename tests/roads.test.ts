import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import type { LonLat } from '../src/types/campus';

interface Road {
  id: string;
  points: LonLat[];
}

/** Rounding of the campus data, in degrees. */
const TOLERANCE = 4e-6;

function readRoads(
  file: string,
  toId: (properties: Record<string, unknown>) => unknown
): Road[] {
  const { features } = JSON.parse(
    fs.readFileSync(new URL(file, import.meta.url), 'utf-8')
  ) as {
    features: {
      geometry: { type: string; coordinates: LonLat[] };
      properties: Record<string, unknown>;
    }[];
  };
  return features.flatMap(({ geometry, properties }) => {
    const id = toId(properties);
    return geometry.type === 'LineString' && id
      ? [{ id: String(id), points: geometry.coordinates }]
      : [];
  });
}

const PATHS = /footway|path|steps|cycleway|pedestrian/;
const osmRoads = readRoads('../export.geojson', (p) =>
  p.highway && !PATHS.test(String(p.highway)) ? p['@id'] : null
);
const mapRoads = readRoads('../public/data/campus.geojson', (p) =>
  p.kind === 'road' ? p.id : null
);

const passesThrough = ({ points }: Road, [lon, lat]: LonLat): boolean =>
  points.some(
    (p) => Math.abs(p[0] - lon) < TOLERANCE && Math.abs(p[1] - lat) < TOLERANCE
  );

test('a road that continues in OpenStreetMap does not end alone', () => {
  const broken = mapRoads.flatMap((road) =>
    [road.points[0], road.points[road.points.length - 1]]
      .filter((end) => osmRoads.filter((r) => passesThrough(r, end)).length > 1)
      .filter(
        (end) => !mapRoads.some((r) => r !== road && passesThrough(r, end))
      )
      .map((end) => `${road.id} at ${end.join()}`)
  );
  assert.deepEqual(broken, []);
});
