import type { AppearanceMode, AppearancePreferences, FontId, PaletteId } from './appearance.js';

type AppearancePreferenceConfig = {
  storageKey: string;
  legacyPaletteStorageKey: string;
  defaults: AppearancePreferences;
  isAppearanceMode: (value: string) => value is AppearanceMode;
  isPaletteId: (value: string | null | undefined) => value is PaletteId;
  isFontId: (value: string) => value is FontId;
};

export function resolveEffectiveMode(mode: AppearanceMode, systemPrefersDark: boolean): 'light' | 'dark';
export function loadAppearancePreferences(
  storage: Pick<Storage, 'getItem'>,
  config: AppearancePreferenceConfig,
): AppearancePreferences;
export function saveAppearancePreferences(
  storage: Pick<Storage, 'setItem'>,
  preferences: AppearancePreferences,
  config: AppearancePreferenceConfig,
): void;
