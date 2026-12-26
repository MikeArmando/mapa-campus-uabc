import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { OwnLocation, type DeviceLocation } from '../src/services/ownLocation';

let watches: Map<number, PositionCallback>;
let page: EventTarget & { visibilityState: string };
let locations: (DeviceLocation | null)[];
let ownLocation: OwnLocation;

function setGlobal(name: string, value: unknown): void {
  Object.defineProperty(globalThis, name, { value, configurable: true });
}

function locate(): void {
  for (const report of watches.values()) {
    report({
      coords: { latitude: 31.86481, longitude: -116.66721, accuracy: 8 },
    } as GeolocationPosition);
  }
}

function setVisibility(state: 'visible' | 'hidden'): void {
  page.visibilityState = state;
  page.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  let nextId = 1;
  watches = new Map();
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  setGlobal('document', page);
  setGlobal('navigator', {
    geolocation: {
      watchPosition: (onPosition: PositionCallback) => {
        watches.set(nextId, onPosition);
        return nextId++;
      },
      clearWatch: (id: number) => watches.delete(id),
    },
  });
  locations = [];
  ownLocation = new OwnLocation({
    onActiveChange: () => {},
    onLocation: (location) => locations.push(location),
    onNotice: () => {},
  });
});

test('the location is not read until the person asks for it', () => {
  assert.equal(watches.size, 0);
  ownLocation.start();
  assert.equal(watches.size, 1);
});

test('stopping turns off the GPS and removes the location', () => {
  ownLocation.start();
  locate();
  ownLocation.stop();
  assert.equal(watches.size, 0);
  assert.deepEqual(locations, [
    { lat: 31.86481, lng: -116.66721, acc: 8 },
    null,
  ]);
});

test('the GPS is off while the page is hidden', () => {
  ownLocation.start();
  setVisibility('hidden');
  assert.equal(watches.size, 0);
  setVisibility('visible');
  assert.equal(watches.size, 1);
});

test('a stopped location stays off when the page is visible again', () => {
  ownLocation.start();
  ownLocation.stop();
  setVisibility('hidden');
  setVisibility('visible');
  assert.equal(watches.size, 0);
});
