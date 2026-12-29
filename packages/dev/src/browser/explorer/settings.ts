/**
 * The explorer's page state, outside Lit: URL params, localStorage, the render settings and
 * the ←/→ shortcut guard (v12 `diagram-viewer.ts:250-330`, `compare-versions.ts:224-449`).
 *
 * Tabs may use `readUrlParam` / `setUrlParams` / `readStorage` / `writeStorage` for their own
 * state (e.g. Compare's `left`/`right`/`diff`, ASCII's `asciiCharset` …), with keys of their own. The shell owns `path`,
 * `file`, `tab`, `theme` and `layout`, and the `devExplorer.viewer.*` keys it writes below.
 */
import { loadTheme, THEME_NAMES } from '@mermaid-js/core/theme';
import { sourceTheme } from '../../source-theme.ts';
import type { InitializeConfig } from '../mermaid.ts';

export type ViewerTab = 'diagram' | 'editor' | 'profile' | 'compare' | 'ascii';
/** In tab-strip order. */
export const VIEWER_TABS: readonly ViewerTab[] = [
  'diagram',
  'editor',
  'profile',
  'compare',
  'ascii',
];

export const isViewerTab = (v: unknown): v is ViewerTab =>
  typeof v === 'string' && (VIEWER_TABS as readonly string[]).includes(v);

export type HtmlLabelsSetting = 'on' | 'off';
export const HTML_LABELS_OPTIONS: readonly HtmlLabelsSetting[] = ['on', 'off'];

/**
 * The selectors' values. `undefined` is "not set": the key is left out of the config, so the
 * diagram's front matter and mermaid's defaults decide.
 */
export interface RenderSettings {
  readonly theme?: string;
  readonly layout?: string;
  readonly htmlLabels?: HtmlLabelsSetting;
  readonly imageLabels?: HtmlLabelsSetting;
}

/** The explorer's HTML plugin handles ordinary labels before the SVG image parser (D697, D904). */
export function imageLabelsHelp(settings: RenderSettings): string | undefined {
  return settings.imageLabels === 'on' && settings.htmlLabels !== 'off'
    ? 'SVG images need HTML labels off. Check for overrides in front matter.'
    : undefined;
}

/** The `<select>` value for "not set". */
export const UNSET = 'unset';

export function readUrlParam(name: string): string | null {
  return new URL(window.location.href).searchParams.get(name);
}

/** Whether the URL selects temporary (unsaved) diagram mode (`?temp=1` without `?file=`). */
export function isTempUrl(params = new URL(window.location.href).searchParams): boolean {
  const file = params.get('file') ?? '';
  const raw = params.get('temp');
  return !file && (raw === '1' || raw === 'true');
}

export interface ExplorerUrlState {
  readonly dir: string;
  readonly file: string;
  readonly temp: boolean;
  readonly clearTab?: boolean;
}

/** Builds the next explorer URL, updating `path`/`file`/`temp` while preserving other params. */
export function buildExplorerUrl(href: string, state: ExplorerUrlState): URL {
  const url = new URL(href);
  url.searchParams.delete('path');
  url.searchParams.delete('file');
  url.searchParams.delete('temp');
  if (state.clearTab) url.searchParams.delete('tab');
  if (state.dir) url.searchParams.set('path', state.dir);
  if (state.file) url.searchParams.set('file', state.file);
  else if (state.temp) url.searchParams.set('temp', '1');
  return url;
}

/** Whether `e` is an unmodified Cmd/Ctrl+S save shortcut. */
export const isSaveKey = (
  e: Pick<KeyboardEvent, 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'key'>
): boolean => (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's';

/** Reads a persisted `sl-split-panel` percentage, falling back to `fallback`. */
export function readSplit(key: string, fallback: number): number {
  const stored = Number(readStorage(key));
  return stored > 0 && stored < 100 ? stored : fallback;
}

/** Persists a `sl-split-panel` percentage rounded to one decimal place. */
export function saveSplit(key: string, position: number): void {
  writeStorage(key, String(Math.round(position * 10) / 10));
}

/** An `sl-split-panel` position remembered in localStorage under `key`. */
export class RememberedSplit {
  position: number;
  readonly #key: string;

  constructor(key: string, fallback: number) {
    this.#key = key;
    this.position = readSplit(key, fallback);
  }

  /** The panel's `sl-reposition` listener. */
  readonly onReposition = (e: Event): void => {
    const pos = (e.target as HTMLElement & { position: number }).position;
    if (pos === this.position) return;
    this.position = pos;
    saveSplit(this.#key, pos);
  };
}

/** Sets (or, for `null`/`undefined`/'', removes) params in place: `history.replaceState`. */
export function setUrlParams(pairs: Readonly<Record<string, string | null | undefined>>): void {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(pairs)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  history.replaceState(history.state, '', url);
}

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Writes, or removes for `undefined`. */
export function writeStorage(key: string, value: string | undefined): void {
  try {
    if (value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage may be off (private mode); the URL still carries the state.
  }
}

const KEY = {
  theme: 'devExplorer.viewer.theme',
  layout: 'devExplorer.viewer.layout',
  htmlLabels: 'devExplorer.viewer.htmlLabels',
  imageLabels: 'devExplorer.viewer.imageLabels',
} as const;

/**
 * The settings from the URL, else localStorage, keeping only values this build offers (a
 * theme or layout v13 dropped is ignored rather than rendered as an unknown value).
 */
export function loadSettings(
  themes: readonly string[],
  layouts: readonly string[]
): RenderSettings {
  const pick = (name: keyof typeof KEY, allowed: readonly string[]): string | undefined =>
    [readUrlParam(name), readStorage(KEY[name])].find(
      (v): v is string => v !== null && allowed.includes(v)
    );
  return {
    theme: pick('theme', themes),
    layout: pick('layout', layouts),
    htmlLabels: pick('htmlLabels', HTML_LABELS_OPTIONS) as HtmlLabelsSetting | undefined,
    imageLabels: pick('imageLabels', HTML_LABELS_OPTIONS) as HtmlLabelsSetting | undefined,
  };
}

/** Saves to both the URL and localStorage. */
export function saveSettings(settings: RenderSettings): void {
  writeStorage(KEY.theme, settings.theme);
  writeStorage(KEY.layout, settings.layout);
  writeStorage(KEY.htmlLabels, settings.htmlLabels);
  writeStorage(KEY.imageLabels, settings.imageLabels);
  setUrlParams({
    theme: settings.theme,
    layout: settings.layout,
    htmlLabels: settings.htmlLabels,
    imageLabels: settings.imageLabels,
  });
}

/**
 * The explorer renders local test diagrams, some far past the production limits (the
 * `performance/flowcharts/huge*` sources run to 244k characters), so it lifts them.
 */
export const LOCAL_LIMITS = {
  maxSourceLength: 10_000_000,
  maxEdges: 1_000_000,
  maxNodes: 1_000_000,
  maxOutputLength: 200_000_000,
} as const;

/** The integrator config a render uses: the lifted limits, and only the keys that are set. */
export function renderConfig(settings: RenderSettings): InitializeConfig {
  const base: InitializeConfig = {
    limits: LOCAL_LIMITS,
    ...(settings.theme ? { theme: settings.theme as InitializeConfig['theme'] } : {}),
    ...(settings.layout ? { layout: settings.layout } : {}),
    ...(settings.imageLabels !== undefined ? { imageLabels: settings.imageLabels === 'on' } : {}),
  };
  if (settings.htmlLabels === undefined) return base;
  return { ...base, html: { labels: settings.htmlLabels === 'on' } } as InitializeConfig;
}

/** The shipped themes whose spec is dark (`dark: true`), read as the gallery reads it. */
const DARK_THEMES = new Set<string>(
  (
    await Promise.all(THEME_NAMES.map(async (name) => ((await loadTheme(name)).dark ? [name] : [])))
  ).flat()
);

/**
 * The theme a render most likely uses, for the canvas background only: the selected one, else
 * the one the text picks in its front matter or an init directive.
 */
export function effectiveTheme(theme: string | undefined, source: string): string | undefined {
  return theme ?? sourceTheme(source);
}

export const isDarkTheme = (theme: string | undefined): boolean =>
  theme === 'auto'
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : theme !== undefined && DARK_THEMES.has(theme);

// Elements that own their keystrokes. Buttons are deliberately absent, so the arrows keep
// working right after clicking Prev/Next. `sl-tab` is the tab nav (arrows move between tabs);
// `sl-split-panel` moves its divider.
const KEY_OWNING_TAGS = new Set([
  'input',
  'textarea',
  'select',
  'sl-input',
  'sl-textarea',
  'sl-select',
  'sl-option',
  'sl-checkbox',
  'sl-switch',
  'sl-range',
  'sl-radio',
  'sl-radio-button',
  'sl-radio-group',
  'sl-menu',
  'sl-menu-item',
  'sl-dropdown',
  'sl-split-panel',
  'sl-tab',
]);

/**
 * `prev`/`next` for an unmodified ←/→ that no input, editor (contenteditable, CodeMirror's
 * `.cm-editor`) or Shoelace control on the event's composed path owns; otherwise `null`.
 */
const ARROW_ACTIONS: ReadonlyMap<string, 'prev' | 'next'> = new Map([
  ['ArrowLeft', 'prev'],
  ['ArrowRight', 'next'],
]);

export function arrowAction(e: KeyboardEvent): 'prev' | 'next' | null {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat || e.defaultPrevented) {
    return null;
  }
  const action = ARROW_ACTIONS.get(e.key);
  if (!action) return null;
  const owned = e
    .composedPath()
    .some(
      (n) =>
        n instanceof HTMLElement &&
        (KEY_OWNING_TAGS.has(n.tagName.toLowerCase()) ||
          n.isContentEditable ||
          n.classList.contains('cm-editor'))
    );
  return owned ? null : action;
}
