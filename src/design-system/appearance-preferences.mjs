export function resolveEffectiveMode(mode, systemPrefersDark) {
  return mode === 'system' ? (systemPrefersDark ? 'dark' : 'light') : mode;
}

export function loadAppearancePreferences(storage, config) {
  try {
    const stored = storage.getItem(config.storageKey);
    const legacyPalette = storage.getItem(config.legacyPaletteStorageKey);
    const fallbackPalette = config.isPaletteId(legacyPalette) ? legacyPalette : config.defaults.paletteId;
    if (!stored) return { ...config.defaults, paletteId: fallbackPalette };

    const parsed = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== 1) {
      return { ...config.defaults, paletteId: fallbackPalette };
    }

    return {
      schemaVersion: 1,
      mode: config.isAppearanceMode(parsed.mode) ? parsed.mode : config.defaults.mode,
      paletteId: config.isPaletteId(parsed.paletteId) ? parsed.paletteId : fallbackPalette,
      fontId: config.isFontId(parsed.fontId) ? parsed.fontId : config.defaults.fontId,
    };
  } catch {
    return { ...config.defaults };
  }
}

export function saveAppearancePreferences(storage, preferences, config) {
  storage.setItem(config.storageKey, JSON.stringify(preferences));
  storage.setItem(config.legacyPaletteStorageKey, preferences.paletteId);
}
