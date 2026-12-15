import {
  loadAppearancePreferences as loadPreferences,
  resolveEffectiveMode as resolveMode,
  saveAppearancePreferences as savePreferences,
} from './appearance-preferences.mjs';

export type AppearanceMode = 'system' | 'light' | 'dark';
export type PaletteId = 'rafiki' | 'ocean' | 'rose' | 'violet' | 'forest' | 'amber' | 'slate';
export type FontId = 'system-sans' | 'dm-sans' | 'pt-sans' | 'atkinson';

type PaletteVariant = {
  accent: string;
  accentStrong: string;
  accentSoft: string;
  accentBorder: string;
  onAccent: string;
};

type PaletteDefinition = {
  id: PaletteId;
  name: string;
  light: PaletteVariant;
  dark: PaletteVariant;
};

export const appearancePalettes: readonly PaletteDefinition[] = [
  {
    id: 'rafiki',
    name: 'Rafiki',
    light: { accent: '#167c68', accentStrong: '#0d5f50', accentSoft: '#e9f5f1', accentBorder: '#b4d8cb', onAccent: '#ffffff' },
    dark: { accent: '#61d3b0', accentStrong: '#8be6cc', accentSoft: '#18372f', accentBorder: '#386b5b', onAccent: '#08251f' },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    light: { accent: '#197ba8', accentStrong: '#125f85', accentSoft: '#e8f4f8', accentBorder: '#94c8dc', onAccent: '#ffffff' },
    dark: { accent: '#65c7f0', accentStrong: '#8ad8f5', accentSoft: '#142f3c', accentBorder: '#3e7188', onAccent: '#082331' },
  },
  {
    id: 'rose',
    name: 'Rose',
    light: { accent: '#a94e69', accentStrong: '#883b54', accentSoft: '#faeef2', accentBorder: '#e4adc0', onAccent: '#ffffff' },
    dark: { accent: '#f08baa', accentStrong: '#f5aac0', accentSoft: '#3b202b', accentBorder: '#805064', onAccent: '#35151f' },
  },
  {
    id: 'violet',
    name: 'Violet',
    light: { accent: '#6547a5', accentStrong: '#52368a', accentSoft: '#f1edfa', accentBorder: '#c9b9e8', onAccent: '#ffffff' },
    dark: { accent: '#b9a5ff', accentStrong: '#cdc0ff', accentSoft: '#2a2340', accentBorder: '#66578c', onAccent: '#21183a' },
  },
  {
    id: 'forest',
    name: 'Forest',
    light: { accent: '#34734b', accentStrong: '#285c3b', accentSoft: '#edf6ef', accentBorder: '#afd1b7', onAccent: '#ffffff' },
    dark: { accent: '#7ed59a', accentStrong: '#a0e4b3', accentSoft: '#1b3424', accentBorder: '#456b4e', onAccent: '#102619' },
  },
  {
    id: 'amber',
    name: 'Amber',
    light: { accent: '#8c5b0a', accentStrong: '#704800', accentSoft: '#fff4dc', accentBorder: '#e5c27e', onAccent: '#ffffff' },
    dark: { accent: '#f0bd65', accentStrong: '#f6ce8b', accentSoft: '#392d19', accentBorder: '#78613b', onAccent: '#2e210d' },
  },
  {
    id: 'slate',
    name: 'Slate',
    light: { accent: '#4c596a', accentStrong: '#394454', accentSoft: '#eef1f5', accentBorder: '#bec8d3', onAccent: '#ffffff' },
    dark: { accent: '#adbdcf', accentStrong: '#cbd5e1', accentSoft: '#252d38', accentBorder: '#576474', onAccent: '#202936' },
  },
] as const;

export const fontOptions = [
  { id: 'system-sans', name: 'System Sans', description: 'Native system font; smallest and always available.', fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' },
  { id: 'dm-sans', name: 'DM Sans', description: 'Modern, balanced sans-serif; Rafiki default.', fontFamily: '"DM Sans", sans-serif' },
  { id: 'pt-sans', name: 'PT Sans', description: 'Humanist sans-serif used in the Figma reference.', fontFamily: '"PT Sans", sans-serif' },
  { id: 'atkinson', name: 'Atkinson Hyperlegible', description: 'Distinct letterforms designed for legibility.', fontFamily: '"Atkinson Hyperlegible", sans-serif' },
] as const;

export type AppearancePreferences = {
  schemaVersion: 1;
  mode: AppearanceMode;
  paletteId: PaletteId;
  fontId: FontId;
};

export const appearanceStorageKey = 'rafiki-appearance-preferences-v1';
export const legacyPaletteStorageKey = 'rafiki-dashboard-theme';

export const defaultAppearancePreferences: AppearancePreferences = {
  schemaVersion: 1,
  mode: 'light',
  paletteId: 'rafiki',
  fontId: 'dm-sans',
};

export const isAppearanceMode = (value: string): value is AppearanceMode =>
  value === 'system' || value === 'light' || value === 'dark';

export const isPaletteId = (value: string): value is PaletteId =>
  appearancePalettes.some(palette => palette.id === value);

export const isFontId = (value: string): value is FontId =>
  fontOptions.some(font => font.id === value);

const preferenceConfig = {
  storageKey: appearanceStorageKey,
  legacyPaletteStorageKey,
  defaults: defaultAppearancePreferences,
  isAppearanceMode,
  isPaletteId: (value: string | null | undefined): value is PaletteId =>
    typeof value === 'string' && isPaletteId(value),
  isFontId,
};

export function getPalette(paletteId: PaletteId): PaletteDefinition {
  return appearancePalettes.find(palette => palette.id === paletteId) ?? appearancePalettes[0];
}

export function resolveEffectiveMode(mode: AppearanceMode, systemPrefersDark: boolean): 'light' | 'dark' {
  return resolveMode(mode, systemPrefersDark);
}

export function loadAppearancePreferences(
  storage: Pick<Storage, 'getItem'> = localStorage,
): AppearancePreferences {
  return loadPreferences(storage, preferenceConfig);
}

export function saveAppearancePreferences(
  storage: Pick<Storage, 'setItem'>,
  preferences: AppearancePreferences,
): void {
  savePreferences(storage, preferences, preferenceConfig);
}

