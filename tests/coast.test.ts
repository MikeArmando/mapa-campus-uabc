import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { distanceToSegment, isInsidePolygon } from '../src/scene/footprint';
import { readGround } from '../src/scene/ground';
import { isEnvironmentFeature, type CampusGeoJSON } from '../src/types/campus';

const campus = JSON.parse(
  fs.readFileSync(
    new URL('../public/data/campus.geojson', import.meta.url),
    'utf-8'
  )
) as CampusGeoJSON;

const environment = campus.features.filter(isEnvironmentFeature);
const seas = readGround(environment).flatMap((area) =>
  area.kind === 'water' ? [area] : []
);

test('roads end before the sea', () => {
  const wet = environment.flatMap((feature) => {
    if (feature.properties.kind !== 'road') return [];
    const [road] = readGround([feature]);
    if (road.kind !== 'lane') return [];
    const isWet = seas.some(({ outline }) =>
      road.pts.some(
        ([x, z]) =>
          isInsidePolygon(x, z, outline) ||
          outline.some(
            (p, i) =>
              distanceToSegment(x, z, p, outline[(i + 1) % outline.length]) <
              road.width / 2
          )
      )
    );
    return isWet ? [feature.properties.id] : [];
  });
  assert.deepEqual(wet, []);
});
