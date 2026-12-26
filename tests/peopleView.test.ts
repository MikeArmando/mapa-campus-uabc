import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withOwnLocation } from '../src/scene/peopleView';

const LIBRARY = { lat: 31.86481, lng: -116.66721, acc: 8 };

test('a person who does not share is the only figure on their map', () => {
  assert.deepEqual(withOwnLocation({ p: [] }, LIBRARY), {
    p: [[31.86481, -116.66721]],
    acc: [8],
    me: 0,
  });
});

test('a person who shares in Presence has one figure', () => {
  const shared = {
    p: [
      [31.8655, -116.6671],
      [31.8648, -116.6672],
    ] as [number, number][],
    acc: [5, 9],
    me: 1,
  };
  assert.deepEqual(withOwnLocation(shared, LIBRARY), shared);
});

test('the notes are still there when a person who shares turns on their location', () => {
  const shared = {
    p: [
      [31.8655, -116.6671],
      [31.8648, -116.6672],
    ] as [number, number][],
    acc: [5, 9],
    notes: [{ id: 'note-1', text: 'Hola' }, null],
    me: 1,
  };
  assert.deepEqual(withOwnLocation(shared, LIBRARY).notes, [
    { id: 'note-1', text: 'Hola' },
    null,
  ]);
});

test('without an own location the map shows only Presence', () => {
  assert.deepEqual(withOwnLocation({ p: [] }, null), { p: [] });
});

test('a person who does not share sees their own figure next to the others', () => {
  const others = {
    p: [[31.8655, -116.6671]] as [number, number][],
    acc: [5],
    names: ['Luis'],
  };
  assert.deepEqual(withOwnLocation(others, LIBRARY), {
    p: [
      [31.8655, -116.6671],
      [31.86481, -116.66721],
    ],
    acc: [5, 8],
    names: ['Luis'],
    me: 1,
  });
});
