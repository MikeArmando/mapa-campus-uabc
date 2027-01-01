import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getBuildingDetail } from '../src/ui/NavigationPanel';

test('the services of the destination go before its faculty', () => {
  assert.equal(
    getBuildingDetail({
      name: 'E4',
      faculty: 'Facultad de Ciencias',
      services: 'Aulas D1 a D8',
    }),
    'Aulas D1 a D8'
  );
});

test('a destination with unknown services shows its faculty or institute', () => {
  assert.equal(
    getBuildingDetail({
      name: 'E19',
      faculty: 'Facultad de Ciencias Marinas',
    }),
    'Facultad de Ciencias Marinas'
  );
  assert.equal(
    getBuildingDetail({
      name: 'E26',
      institute: 'Instituto de Investigaciones Oceanológicas',
    }),
    'Instituto de Investigaciones Oceanológicas'
  );
});

test('a destination without data, or that only repeats its name, shows nothing', () => {
  assert.equal(getBuildingDetail({ name: 'E11' }), '');
  assert.equal(
    getBuildingDetail({ name: 'Cafetería', services: 'Cafetería' }),
    ''
  );
});
