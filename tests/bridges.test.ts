import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { latLonToLocal } from '../src/geo/georef';
import { Bridges } from '../src/scene/bridges';
import { readGround, type GroundLane } from '../src/scene/ground';
import { isEnvironmentFeature, type CampusGeoJSON } from '../src/types/campus';

/** Scaled height of the bus, the tallest vehicle, above the ground. */
const BUS_METERS = 5.4;

const campus = JSON.parse(
  fs.readFileSync(
    new URL('../public/data/campus.geojson', import.meta.url),
    'utf-8'
  )
) as CampusGeoJSON;
const environment = campus.features.filter(isEnvironmentFeature);
const bridges = new Bridges(
  readGround(environment).filter((f): f is GroundLane => f.kind === 'lane')
);

const pointsOf = (id: string) => {
  const road = environment.find(({ properties }) => properties.id === id);
  assert.ok(road && road.geometry.type === 'LineString', `road ${id} exists`);
  return road.geometry.coordinates.map(([lon, lat]) => latLonToLocal(lat, lon));
};

test('the bridges leave room for a bus on the highway', () => {
  for (const id of ['r-11', 'r-219']) {
    const [start, end] = pointsOf(id);
    const [x, z] = [(start.x + end.x) / 2, (start.z + end.z) / 2];
    assert.ok(bridges.heightAt(x, z) > BUS_METERS, id);
  }
});

test('the bridges reach the ground before the highway ramps join', () => {
  // The last point of r-5 lies on r-2, and the first point of r-7 on r-1
  for (const { x, z } of [pointsOf('r-5').slice(-1)[0], pointsOf('r-7')[0]]) {
    assert.equal(bridges.heightAt(x, z), 0);
  }
});

test('the approaches have no steps', () => {
  for (const id of ['r-1', 'r-2', 'r-18']) {
    const points = pointsOf(id);
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const meters = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z));
      const heights = Array.from({ length: meters + 1 }, (_, k) =>
        bridges.heightAt(
          a.x + ((b.x - a.x) * k) / meters,
          a.z + ((b.z - a.z) * k) / meters
        )
      );
      heights.slice(1).forEach((height, k) => {
        assert.ok(Math.abs(height - heights[k]) < 0.3, `${id} at point ${i}`);
      });
    }
  }
});
