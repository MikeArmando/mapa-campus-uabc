import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { isBuildingFeature, type CampusGeoJSON } from '../src/types/campus';
import { getMatchedDetail, matchesQuery } from '../src/ui/SearchPanel';

const campus = JSON.parse(
  fs.readFileSync(
    new URL('../public/data/campus.geojson', import.meta.url),
    'utf-8'
  )
) as CampusGeoJSON;

const buildings = campus.features
  .filter(isBuildingFeature)
  .map((f) => f.properties)
  .filter((b) => !b.isContext);

function search(query: string): string[] {
  return buildings
    .filter((b) => matchesQuery(b, query))
    .map((b) => b.name)
    .sort();
}

test('finds a building by its key or name', () => {
  assert.deepEqual(search('e12'), ['E12']);
  assert.ok(search('e2').includes('E2'));
  assert.deepEqual(search('edificio uabc'), ['Edificio UABC', 'Edificio UABC']);
  assert.deepEqual(search('e25'), ['E25 (IIO)']);
  assert.deepEqual(search('iio'), ['E25 (IIO)']);
  assert.deepEqual(search('e27'), ['E27 (Posgrados)']);
  assert.deepEqual(search('posgrados'), ['E27 (Posgrados)']);
  assert.deepEqual(search('e30'), ['E30 (Sorteos)']);
  assert.deepEqual(search('e31'), ['E31 (Vicerrectoría)']);
  assert.deepEqual(search('e33'), ['E33 (Dirección FIAD)']);
  assert.deepEqual(search('biblioteca'), ['Biblioteca Central']);
});

test('a faculty name returns all of its buildings', () => {
  assert.deepEqual(search('facultad de ingenieria'), [
    'E1',
    'E33 (Dirección FIAD)',
    'E34',
    'E35',
    'E36',
    'E37',
    'E45',
    'E51',
    'E55',
  ]);
});

test('finds a service by its faculty when the list names it once', () => {
  for (const service of ['dirección', 'sala audiovisual', 'becas']) {
    assert.ok(search(`${service} de la fiad`).includes('E33 (Dirección FIAD)'));
  }
  assert.deepEqual(search('becas fiad'), ['E33 (Dirección FIAD)']);
});

test('an institute name returns all of its buildings', () => {
  assert.deepEqual(search('investigaciones oceanologicas'), [
    'E22',
    'E23',
    'E24',
    'E25 (IIO)',
    'E26',
  ]);
});

test('finds a building by a service, ignoring accents and case', () => {
  assert.deepEqual(search('vicerrectoria'), ['E31 (Vicerrectoría)']);
  assert.deepEqual(search('VICERRECTORÍA'), ['E31 (Vicerrectoría)']);
  assert.deepEqual(search('bioterio'), ['E8']);
  assert.ok(search('dirección').includes('E33 (Dirección FIAD)'));
  assert.deepEqual(search('direccion de la fiad'), ['E33 (Dirección FIAD)']);
  assert.deepEqual(search('sorteos'), ['E30 (Sorteos)']);
});

function matchedDetails(query: string): Record<string, string | null> {
  return Object.fromEntries(
    buildings
      .filter((b) => matchesQuery(b, query))
      .map((b) => [b.name, getMatchedDetail(b, query)])
  );
}

test('a result tells the service or faculty that matches', () => {
  assert.deepEqual(matchedDetails('direccion'), {
    E3: 'Dirección de la Facultad de Ciencias',
    E14: 'Dirección de la Facultad de Ciencias Marinas',
    'E33 (Dirección FIAD)': null,
  });
  assert.equal(
    matchedDetails('ingenieria, arquitectura').E1,
    'Facultad de Ingeniería, Arquitectura y Diseño'
  );
  assert.equal(
    matchedDetails('investigaciones oceanologicas').E22,
    'Instituto de Investigaciones Oceanológicas'
  );
});

test('a result tells only the closest of several matches', () => {
  assert.equal(
    matchedDetails('ciencias marinas').E14,
    'Facultad de Ciencias Marinas'
  );
});

test('a result adds nothing when its name already matches', () => {
  const [library] = buildings.filter((b) => b.shortName === 'Biblioteca');
  assert.equal(getMatchedDetail(library, 'biblioteca'), null);
  assert.deepEqual(matchedDetails('e33'), { 'E33 (Dirección FIAD)': null });
  assert.deepEqual(
    buildings.filter((b) => getMatchedDetail(b, '') !== null),
    []
  );
});

test('an empty query matches every building', () => {
  const unmatched = buildings.filter((b) => !matchesQuery(b, ''));
  assert.deepEqual(unmatched, []);
});
