import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildSnapshot,
  normalizeDisplayName,
} from '../src/services/presenceSnapshot';

const ana = { userId: 'id-ana', lat: 31.8648, lng: -116.6672, acc: 8 };
const luis = { userId: 'id-luis', lat: 31.8637, lng: -116.6671, acc: 12 };

test('snapshots are anonymous by default', () => {
  const snapshot = buildSnapshot([ana, luis], 'id-ana', 1000);
  assert.deepEqual(snapshot, {
    t: 'snap',
    ts: 1000,
    n: 2,
    p: [
      [31.8648, -116.6672],
      [31.8637, -116.6671],
    ],
    acc: [8, 12],
    me: 0,
  });
});

test('people who are not sharing see the others without a position of their own', () => {
  const named = { ...luis, name: 'Luis Pérez' };
  assert.deepEqual(buildSnapshot([ana, named], 'id-viewer', 1000), {
    t: 'snap',
    ts: 1000,
    n: 2,
    p: [
      [31.8648, -116.6672],
      [31.8637, -116.6671],
    ],
    acc: [8, 12],
    names: [null, 'Luis Pérez'],
  });
});

test('only people who choose to show their name are named', () => {
  const snapshot = buildSnapshot(
    [ana, { ...luis, name: 'Luis Pérez' }],
    'id-ana',
    1000
  );
  assert.deepEqual(snapshot.names, [null, 'Luis Pérez']);
});

test('each recipient learns only which position is their own', () => {
  const snapshot = buildSnapshot([ana, luis], 'id-luis', 1000);
  assert.equal(snapshot.me, 1);
  assert.doesNotMatch(JSON.stringify(snapshot), /id-/);
});

test('display names are trimmed and limited', () => {
  assert.equal(normalizeDisplayName('  Ana \n  López '), 'Ana López');
  assert.equal(normalizeDisplayName('a'.repeat(200)).length, 60);
  assert.equal(normalizeDisplayName(undefined), '');
});
