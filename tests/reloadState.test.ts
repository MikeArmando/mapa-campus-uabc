import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { saveForReload, takeAfterReload } from '../src/services/reloadState';

let stored: Map<string, string>;

function setGlobal(name: string, value: unknown): void {
  Object.defineProperty(globalThis, name, { value, configurable: true });
}

/** How the browser says that the page was opened. */
function openPage(type: 'navigate' | 'reload' | 'back_forward'): void {
  setGlobal('performance', { getEntriesByType: () => [{ type }] });
}

beforeEach(() => {
  stored = new Map();
  setGlobal('sessionStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
});

test('a reload keeps the own location on', () => {
  saveForReload({ isLocating: true });
  openPage('reload');
  assert.deepEqual(takeAfterReload(), { isLocating: true });
});

for (const type of ['navigate', 'back_forward'] as const) {
  test(`a page opened by "${type}" does not turn anything on`, () => {
    saveForReload({ isLocating: true });
    openPage(type);
    assert.equal(takeAfterReload(), null);
  });
}

test('a later reload does not use what an earlier page saved', () => {
  saveForReload({ isLocating: true });
  openPage('navigate');
  takeAfterReload();
  openPage('reload');
  assert.equal(takeAfterReload(), null);
});

test('a browser that blocks the storage opens the map with everything off', () => {
  const block = (): never => {
    throw new DOMException('Blocked', 'SecurityError');
  };
  setGlobal('sessionStorage', { getItem: block, setItem: block });
  openPage('reload');
  assert.doesNotThrow(() => saveForReload({ isLocating: true }));
  assert.equal(takeAfterReload(), null);
});
