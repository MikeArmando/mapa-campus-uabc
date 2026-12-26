import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildingAt, rooftopHeightAt } from '../src/geo/rooftops';
import type { CampusGeoJSON } from '../src/types/campus';

const campus = JSON.parse(
  readFileSync(
    new URL('../public/data/campus.geojson', import.meta.url),
    'utf8'
  )
) as CampusGeoJSON;

test('a person inside a building stands on its rooftop', () => {
  const library = campus.features.find((f) => f.properties.id === 'b-42');
  assert.ok(library && 'height' in library.properties);
  assert.equal(
    rooftopHeightAt(campus.features, 31.8648, -116.6672),
    library.properties.height
  );
});

test('a person outdoors stays on the ground', () => {
  assert.equal(rooftopHeightAt(campus.features, 31.8643, -116.6675), 0);
});

const nameAt = (lat: number, lon: number) =>
  buildingAt(campus.features, lat, lon)?.properties.name;

test('E1 is one building around an open courtyard', () => {
  const parts = {
    west: nameAt(31.8659, -116.66844),
    east: nameAt(31.8659, -116.66819),
    north: nameAt(31.866, -116.66831),
    south: nameAt(31.86581, -116.66831),
  };
  assert.deepEqual(parts, { west: 'E1', east: 'E1', north: 'E1', south: 'E1' });
  assert.equal(nameAt(31.8659, -116.66831), undefined);
  assert.equal(rooftopHeightAt(campus.features, 31.8659, -116.66831), 0);
});

test('E2 and E3 are two buildings', () => {
  assert.equal(nameAt(31.86565, -116.66831), 'E2');
  assert.equal(nameAt(31.86555, -116.66831), 'E3');
});

test('the ground beside E23 and E24 is open', () => {
  assert.equal(nameAt(31.86297, -116.66736), 'E23');
  assert.equal(nameAt(31.86279, -116.66706), 'E24');
  assert.equal(nameAt(31.86282, -116.66732), undefined);
  assert.equal(nameAt(31.8626, -116.6669), undefined);
});
