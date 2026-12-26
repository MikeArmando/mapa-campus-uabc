import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getDestinationDetail } from '../src/ui/NavigationPanel';

test('the services of the destination go before its faculty', () => {
  assert.equal(
    getDestinationDetail({
      name: 'E4',
      faculty: 'Facultad de Ciencias',
      services: 'Aulas D1 a D8',
    }),
    'Aulas D1 a D8'
  );
});

test('a destination with unknown services shows its faculty or institute', () => {
  assert.equal(
    getDestinationDetail({
      name: 'E19',
      faculty: 'Facultad de Ciencias Marinas',
    }),
    'Facultad de Ciencias Marinas'
  );
  assert.equal(
    getDestinationDetail({
      name: 'E26',
      institute: 'Instituto de Investigaciones Oceanológicas',
    }),
    'Instituto de Investigaciones Oceanológicas'
  );
});

test('a destination without data, or that only repeats its name, shows nothing', () => {
  assert.equal(getDestinationDetail({ name: 'E11' }), '');
  assert.equal(
    getDestinationDetail({ name: 'Cafetería', services: 'Cafetería' }),
    ''
  );
});
