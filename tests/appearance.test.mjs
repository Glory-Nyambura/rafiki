import assert from 'node:assert/strict';
import test from 'node:test';
import {
  loadAppearancePreferences,
  resolveEffectiveMode,
  saveAppearancePreferences,
} from '../src/design-system/appearance-preferences.mjs';

const appearanceStorageKey = 'rafiki-appearance-preferences-v1';
const legacyPaletteStorageKey = 'rafiki-dashboard-theme';
const defaultAppearancePreferences = { schemaVersion: 1, mode: 'light', paletteId: 'rafiki', fontId: 'dm-sans' };
const config = {
  storageKey: appearanceStorageKey,
  legacyPaletteStorageKey,
  defaults: defaultAppearancePreferences,
  isAppearanceMode: value => value === 'system' || value === 'light' || value === 'dark',
  isPaletteId: value => ['rafiki', 'ocean', 'rose', 'violet', 'forest', 'amber', 'slate'].includes(value),
  isFontId: value => ['system-sans', 'dm-sans', 'pt-sans', 'atkinson'].includes(value),
};

function createStorage(values = {}) {
  const entries = new Map(Object.entries(values));
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
  };
}

test('migrates the existing palette without changing its id', () => {
  const storage = createStorage({ [legacyPaletteStorageKey]: 'ocean' });
  assert.deepEqual(loadAppearancePreferences(storage, config), {
    ...defaultAppearancePreferences,
    paletteId: 'ocean',
  });
});

test('persists mode, palette and font independently', () => {
  const storage = createStorage();
  const preferences = { schemaVersion: 1, mode: 'dark', paletteId: 'violet', fontId: 'pt-sans' };
  saveAppearancePreferences(storage, preferences, config);
  assert.deepEqual(loadAppearancePreferences(storage, config), preferences);
  assert.equal(storage.getItem(legacyPaletteStorageKey), 'violet');
  assert.ok(storage.getItem(appearanceStorageKey));
});

test('falls back safely when saved values or storage are invalid', () => {
  const invalid = createStorage({
    [appearanceStorageKey]: JSON.stringify({ schemaVersion: 1, mode: 'sepia', paletteId: 'invalid', fontId: 'missing' }),
  });
  assert.deepEqual(loadAppearancePreferences(invalid, config), defaultAppearancePreferences);

  assert.deepEqual(loadAppearancePreferences({ getItem: () => { throw new Error('storage unavailable'); } }, config), defaultAppearancePreferences);
});

test('system mode follows the system preference while explicit modes remain fixed', () => {
  assert.equal(resolveEffectiveMode('system', true), 'dark');
  assert.equal(resolveEffectiveMode('system', false), 'light');
  assert.equal(resolveEffectiveMode('light', true), 'light');
  assert.equal(resolveEffectiveMode('dark', false), 'dark');
});
