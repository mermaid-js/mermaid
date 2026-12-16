/**
 * The built-in themes (D64, D151, D909): each spec is its own file behind a dynamic `import()`,
 * so an unused theme costs no bundle size. `default`, the default (D909), is imported statically
 * so `renderSync` always has a theme. `redux-color` and `redux`, which it extends, are in the
 * default theme's closure anyway, so their loaders resolve the modules already loaded: behind an
 * `import()` each was a chunk of its own in that closure, and cost gzip bytes (D161).
 */
import type { ThemeSpec } from './spec.ts';
import defaultTheme from './specs/default.ts';
import reduxColor from './specs/redux-color.ts';
import redux from './specs/redux.ts';
import type { ThemeWarning } from './theme.ts';

/** The themes 13.0 ships (D64, D151, D180, D909). */
export const THEME_NAMES = [
  'default',
  'dark',
  'redux-color',
  'redux',
  'redux-dark',
  'redux-dark-color',
  'classic',
  'classic-dark',
  'forest',
  'neutral',
  'base',
  'neo',
  'neo-dark',
] as const;
export type ThemeName = (typeof THEME_NAMES)[number];

/** The theme used when none is set (D909, amending D151). */
export const DEFAULT_THEME: ThemeName = 'default';

/** The theme `theme: 'auto'` uses under `prefers-color-scheme: dark` (D909). */
const AUTO_DARK_THEME: ThemeName = 'dark';

const LOADERS: Readonly<Record<ThemeName, () => Promise<{ default: ThemeSpec }>>> = {
  'redux-color': () => Promise.resolve({ default: reduxColor }),
  redux: () => Promise.resolve({ default: redux }),
  'redux-dark': () => import('./specs/redux-dark.ts'),
  'redux-dark-color': () => import('./specs/redux-dark-color.ts'),
  default: () => Promise.resolve({ default: defaultTheme }),
  dark: () => import('./specs/dark.ts'),
  classic: () => import('./specs/classic.ts'),
  'classic-dark': () => import('./specs/classic-dark.ts'),
  forest: () => import('./specs/forest.ts'),
  neutral: () => import('./specs/neutral.ts'),
  base: () => import('./specs/base.ts'),
  neo: () => import('./specs/neo.ts'),
  'neo-dark': () => import('./specs/neo-dark.ts'),
};

/**
 * v12 themes that are not shipped yet, and the shipped theme that stands in for each, always
 * with a `THEME_UNAVAILABLE` warning (D151).
 */
const STAND_INS: Readonly<Record<string, ThemeName>> = {
  null: 'base',
};

// `redux-color` and `redux` are in `default`'s closure, so they are loaded too, as
// `redux-color` was while it was the default: `renderSync` draws them without a preload.
const loaded = new Map<ThemeName, ThemeSpec>([
  ['default', defaultTheme],
  ['redux-color', reduxColor],
  ['redux', redux],
]);

const DEFAULT_CHOICE: ThemeChoice = { name: DEFAULT_THEME };
const AUTO_CHOICE: ThemeChoice = { name: DEFAULT_THEME, dark: AUTO_DARK_THEME };
const THEME_CHOICES = new Map<string, ThemeChoice>([
  ['auto', AUTO_CHOICE],
  ...THEME_NAMES.map((name): [string, ThemeChoice] => [
    name,
    name === DEFAULT_THEME ? DEFAULT_CHOICE : { name },
  ]),
]);

export function isThemeName(name: unknown): name is ThemeName {
  return typeof name === 'string' && THEME_CHOICES.has(name) && name !== 'auto';
}

/** What `theme` (and `theme: 'auto'`) resolves to. */
export interface ThemeChoice {
  readonly name: ThemeName;
  /** For `theme: 'auto'`: the theme used under `prefers-color-scheme: dark`. */
  readonly dark?: ThemeName;
}

/**
 * The shipped theme for a config `theme` value. Unknown names fall back to the default with
 * a warning (v12 passed over unknown theme names too).
 */
export function resolveThemeName(theme: unknown, warn?: (w: ThemeWarning) => void): ThemeChoice {
  if (theme === undefined || theme === null || theme === '') return DEFAULT_CHOICE;
  if (typeof theme === 'string') {
    const hit = THEME_CHOICES.get(theme);
    if (hit) return hit;
  }
  const key = String(theme);
  const name = (Object.hasOwn(STAND_INS, key) ? STAND_INS[key] : undefined) ?? DEFAULT_THEME;
  warn?.({
    code: 'THEME_UNAVAILABLE',
    message: `Theme ${JSON.stringify(key.slice(0, 40))} is not available; using ${name}.`,
  });
  return THEME_CHOICES.get(name) ?? DEFAULT_CHOICE;
}

/** Loads a built-in theme spec. */
export async function loadTheme(name: ThemeName): Promise<ThemeSpec> {
  const hit = loaded.get(name);
  if (hit) return hit;
  const spec = (await LOADERS[name]()).default;
  loaded.set(name, spec);
  return spec;
}

/** A theme spec that is already loaded, for synchronous rendering; the default always is. */
export function loadedTheme(name: ThemeName): ThemeSpec | undefined {
  return loaded.get(name);
}
