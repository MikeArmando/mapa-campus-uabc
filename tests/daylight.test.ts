import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nightFactor, sunElevation } from '../src/geo/daylight';

const SUNRISE_ELEVATION = -0.833;

// Reference times for the campus from https://sunrise-sunset.org/api
const horizonTimes = [
  '2026-03-20T13:49:48Z',
  '2026-03-21T01:58:15Z',
  '2026-06-21T12:41:31Z',
  '2026-06-22T02:55:36Z',
  '2026-12-21T14:42:52Z',
  '2026-12-22T00:46:54Z',
];

for (const time of horizonTimes) {
  test(`the sun is at the horizon at ${time}`, () => {
    const elevation = sunElevation(new Date(time));
    assert.ok(
      Math.abs(elevation - SUNRISE_ELEVATION) < 0.3,
      `elevation was ${elevation.toFixed(2)}`
    );
  });
}

test('daylight follows the campus time, including summer evenings', () => {
  assert.equal(nightFactor(new Date('2026-12-21T12:00:00-08:00')), 0);
  assert.equal(nightFactor(new Date('2026-12-21T19:00:00-08:00')), 1);
  assert.equal(nightFactor(new Date('2026-06-21T19:00:00-07:00')), 0);
  assert.equal(nightFactor(new Date('2026-06-21T23:00:00-07:00')), 1);
});

test('twilight is neither full day nor full night', () => {
  const factor = nightFactor(new Date('2026-12-22T00:46:54Z'));
  assert.ok(factor > 0 && factor < 1);
});
