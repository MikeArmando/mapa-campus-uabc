import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getDetailRows } from '../src/ui/BuildingCard';

test('a building with services and no faculty leaves the faculty out', () => {
  assert.deepEqual(getDetailRows({ services: 'Biblioteca' }), [
    ['Servicios', 'Biblioteca'],
  ]);
});

test('a building with unknown services says so', () => {
  assert.deepEqual(getDetailRows({ faculty: 'Facultad de Ciencias Marinas' }), [
    ['Facultad', 'Facultad de Ciencias Marinas'],
    ['Servicios', 'Sin información por ahora'],
  ]);
  assert.deepEqual(
    getDetailRows({ institute: 'Instituto de Investigaciones Oceanológicas' }),
    [
      ['Instituto', 'Instituto de Investigaciones Oceanológicas'],
      ['Servicios', 'Sin información por ahora'],
    ]
  );
});

test('a building without any data shows a single line', () => {
  assert.deepEqual(getDetailRows({}), [
    ['Facultad y servicios', 'Sin información por ahora'],
  ]);
});
