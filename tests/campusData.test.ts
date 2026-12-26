import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import type { BuildingProperties, CampusGeoJSON } from '../src/types/campus';
import { isBuildingFeature } from '../src/types/campus';

// Categories listed in the data schema of docs/campus-data.md
const CATEGORIES = [
  'aulas',
  'laboratorios',
  'administracion',
  'biblioteca',
  'cafeteria',
  'deportivo',
  'otro',
];

const campus = JSON.parse(
  fs.readFileSync(
    new URL('../public/data/campus.geojson', import.meta.url),
    'utf-8'
  )
) as CampusGeoJSON;

const buildings: BuildingProperties[] = campus.features
  .filter(isBuildingFeature)
  .map((f) => f.properties);

test('building ids are unique', () => {
  assert.ok(buildings.length > 0);
  assert.equal(new Set(buildings.map((b) => b.id)).size, buildings.length);
});

test('every building has a known category', () => {
  const unknown = buildings
    .filter((b) => !CATEGORIES.includes(b.category))
    .map((b) => b.id);
  assert.deepEqual(unknown, []);
});

test('short names differ from the full name', () => {
  const repeated = buildings
    .filter((b) => b.shortName === b.name)
    .map((b) => b.id);
  assert.deepEqual(repeated, []);
});

test('a building belongs to a faculty or an institute, not both', () => {
  const both = buildings
    .filter((b) => b.faculty && b.institute)
    .map((b) => b.id);
  assert.deepEqual(both, []);
});

test('the administration category has the offices of the campus', () => {
  const names = buildings
    .filter((b) => b.category === 'administracion')
    .map((b) => b.name)
    .sort();
  assert.deepEqual(names, [
    'E27 (Posgrados)',
    'E30 (Sorteos)',
    'E31 (Vicerrectoría)',
    'E33 (Dirección FIAD)',
    'E40 (DIB)',
  ]);
});
