/**
 * Loads declared `@font-face` web fonts matching a diagram's resolved font stack before
 * synchronous measurement so one-shot renders (`render()`, `run()`, `prepare()`) measure with
 * the loaded glyphs rather than a narrower fallback (#9379).
 */
import type { ResolvedConfig } from '@mermaid-js/core/config';
import { decodeEntities } from '@mermaid-js/core/text';
import { DEFAULT_THEME, loadedTheme, resolveThemeName } from '@mermaid-js/core/theme';
import { sectionOf, type Analysis } from './analysis-cache.ts';

interface BrowserFontFace {
  readonly family: string;
  readonly style?: string;
  readonly status: string;
}

interface BrowserFontSet extends Iterable<BrowserFontFace> {
  readonly size: number;
  check?(font: string, text?: string): boolean;
  load?(font: string, text?: string): Promise<unknown>;
}

/** Shared deadline box across one `prepareWith()` operation (root + embedded blocks). */
export interface FontBudget {
  deadline?: number;
}

export interface LoadWebFontsOptions {
  readonly section?: string | readonly string[];
  readonly timeoutMs?: number;
  readonly budget?: FontBudget;
  readonly labels?: readonly string[];
}

const DEFAULT_WEIGHTS: readonly number[] = [400, 700];

/** Known themeVariables font-family keys from core and diagram theme vocabularies. */
const THEME_FONT_KEYS = ['fontFamily', 'zenumlFontFamily'] as const;

/** Upper bound on waiting for stalled font downloads before falling back to system metrics. */
const FONT_LOAD_TIMEOUT_MS = 3000;

/** CSS Fonts Level 4 angle or angle-range descriptor after `oblique` (e.g. `14deg`, `-10deg 20deg`). */
const OBLIQUE_ANGLES =
  /^([+-]?(?:\d+\.?\d*|\.\d+))(?:deg|grad|rad|turn)?(?:\s+([+-]?(?:\d+\.?\d*|\.\d+))(?:deg|grad|rad|turn)?)?$/i;

const stripQuotes = (name: string): string =>
  name
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim();

const trimSemicolons = (text: string): string => {
  let end = text.length;
  while (text[end - 1] === ';') end--;
  return text.slice(0, end);
};

const stackFamilies = (stack: string): string[] =>
  stack
    .split(',')
    .map((part) => stripQuotes(trimSemicolons(part.trim())).toLowerCase())
    .filter((name) => name !== '');

const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;

function addWeight(value: unknown, weights: Set<number>): void {
  if (typeof value !== 'number' && typeof value !== 'string') return;
  if (typeof value === 'string' && value.trim() === '') return;
  const n = typeof value === 'number' ? value : Number(value);
  if (Number.isInteger(n) && n >= 1 && n <= 1000) weights.add(n);
}

/** Collects `*FontFamily` stacks and `*FontWeight` values from one validated diagram config section. */
function collectObjectFonts(
  sec: Record<string, unknown>,
  stacks: string[],
  weights: Set<number>
): void {
  for (const [key, value] of Object.entries(sec)) {
    if (key === 'fontFamily' || key.endsWith('FontFamily')) {
      const stack = nonEmptyString(value);
      if (stack) stacks.push(stack);
    } else if (key === 'fontWeight' || key.endsWith('FontWeight')) {
      addWeight(value, weights);
    }
  }
}

/** Reads font-family stacks and numeric weights from a diagram's own config section(s), if any. */
function collectSectionFonts(
  config: ResolvedConfig,
  section: string | readonly string[] | undefined,
  stacks: string[],
  weights: Set<number>
): void {
  if (!section) return;
  const names = typeof section === 'string' ? [section] : section;
  for (const name of names) {
    const sec = (config as Record<string, unknown>)[name];
    if (sec && typeof sec === 'object') {
      collectObjectFonts(sec as Record<string, unknown>, stacks, weights);
    }
  }
}

/** Collects the resolved theme's primary (and optional dark) font stacks, allowlisted theme variables and weights. */
function collectThemeFonts(config: ResolvedConfig, stacks: string[], weights: Set<number>): void {
  const vars = config.themeVariables as Record<string, unknown> | undefined;
  const choice = resolveThemeName(config.theme);
  const primary = loadedTheme(choice.name) ?? loadedTheme(DEFAULT_THEME);
  const dark = choice.dark ? loadedTheme(choice.dark) : undefined;
  if (vars) {
    for (const key of THEME_FONT_KEYS) {
      const stack = nonEmptyString(vars[key]);
      if (stack) stacks.push(stack);
    }
    addWeight(vars.fontWeight, weights);
  }
  if (!nonEmptyString(vars?.fontFamily)) {
    if (primary?.base.fontFamily) stacks.push(primary.base.fontFamily);
    if (dark?.base.fontFamily && dark.base.fontFamily !== primary?.base.fontFamily) {
      stacks.push(dark.base.fontFamily);
    }
  }
  addWeight(primary?.tokens.fontWeight, weights);
  addWeight(dark?.tokens.fontWeight, weights);
}

/** Resolves the font-family names (lower-case) and weights a diagram may measure in. */
function diagramFonts(
  config: ResolvedConfig,
  section: string | readonly string[] | undefined
): { readonly families: Set<string>; readonly weights: Set<number> } {
  const stacks: string[] = [];
  const weights = new Set<number>(DEFAULT_WEIGHTS);
  collectThemeFonts(config, stacks, weights);
  const altFont = nonEmptyString(config.altFontFamily);
  if (altFont) stacks.push(altFont);
  collectSectionFonts(config, section, stacks, weights);
  const families = new Set<string>();
  for (const stack of stacks) {
    for (const name of stackFamilies(stack)) families.add(name);
  }
  return { families, weights };
}

function addNonWhitespace(text: string, chars: Set<string>): void {
  for (const ch of text) {
    if (ch > ' ') chars.add(ch);
  }
}

/** Unique non-whitespace characters from `source` and any plugin-generated labels (plus `'a'`). */
function sampleText(source: string, labels?: readonly string[]): string {
  const chars = new Set<string>(['a']);
  addNonWhitespace(source, chars);
  if (labels) {
    for (const label of labels) {
      addNonWhitespace(label, chars);
      if (label.includes('&')) addNonWhitespace(decodeEntities(label), chars);
    }
  }
  return [...chars].join('');
}

/** Returns `document.fonts` when running in a browser with declared `@font-face` rules. */
function browserFonts(): BrowserFontSet | undefined {
  if (typeof document === 'undefined') return undefined;
  const fonts = document.fonts as unknown as BrowserFontSet | undefined;
  if (
    !fonts?.size ||
    typeof fonts.load !== 'function' ||
    typeof fonts[Symbol.iterator] !== 'function'
  ) {
    return undefined;
  }
  return fonts;
}

interface PendingFamily {
  readonly raw: string;
  readonly styles: Set<string>;
}

/** Maps a CSS Fonts Level 4 `oblique [angle [angle]]` descriptor to the styles it covers. */
function obliqueStyles(rest: string): readonly string[] {
  if (rest === '') return ['italic'];
  const m = OBLIQUE_ANGLES.exec(rest);
  if (!m) return ['italic'];
  const first = Number(m[1]);
  if (m[2] === undefined) return first === 0 ? ['normal'] : ['italic'];
  const second = Number(m[2]);
  const min = Math.min(first, second);
  const max = Math.max(first, second);
  if (min === 0 && max === 0) return ['normal'];
  return min <= 0 && max >= 0 ? ['normal', 'italic'] : ['italic'];
}

/** Maps a `FontFace.style` descriptor (`normal`, `italic`, `oblique`, `oblique 14deg`, ranges) to load styles. */
function faceStyles(style: string | undefined): readonly string[] {
  const s = style?.trim().toLowerCase() ?? 'normal';
  if (s === 'italic') return ['italic'];
  if (s === 'oblique' || s.startsWith('oblique ')) return obliqueStyles(s.slice(7).trim());
  return ['normal'];
}

/** Unquoted names and declared styles of pending `@font-face` rules matching `families`. */
function pendingFamilies(fonts: BrowserFontSet, families: ReadonlySet<string>): PendingFamily[] {
  const pending = new Map<string, PendingFamily>();
  for (const face of fonts) {
    if (face.status !== 'unloaded' && face.status !== 'loading') continue;
    const raw = stripQuotes(face.family);
    const norm = raw.toLowerCase();
    if (!families.has(norm)) continue;
    let entry = pending.get(norm);
    if (!entry) pending.set(norm, (entry = { raw, styles: new Set() }));
    for (const st of faceStyles(face.style)) entry.styles.add(st);
  }
  return [...pending.values()];
}

/** Whether `fonts.check()` reports every subset for `spec` and `sample` as already loaded. */
function isFontReady(fonts: BrowserFontSet, spec: string, sample: string): boolean {
  if (typeof fonts.check !== 'function') return false;
  try {
    return fonts.check(spec, sample);
  } catch {
    return false;
  }
}

/** Queues `fonts.load()` calls for every unloaded `(family, style, weight)` overlapping `sample`. */
function queueFontLoads(
  fonts: BrowserFontSet,
  entries: readonly PendingFamily[],
  weights: ReadonlySet<number>,
  sample: string
): Promise<unknown>[] {
  const loads: Promise<unknown>[] = [];
  for (const { raw, styles } of entries) {
    const quoted = JSON.stringify(raw);
    for (const style of styles) {
      const prefix = style === 'italic' ? 'italic ' : '';
      for (const weight of weights) {
        const spec = `${prefix}${weight} 16px ${quoted}`;
        if (isFontReady(fonts, spec, sample)) continue;
        loads.push(
          Promise.resolve()
            .then(() => fonts.load!(spec, sample))
            .catch(() => undefined)
        );
      }
    }
  }
  return loads;
}

/** Computes remaining milliseconds for `budget` (initialising its deadline on first use). */
function remainingMs(timeoutMs: number, budget?: FontBudget): number | undefined {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return undefined;
  if (!budget) return timeoutMs;
  budget.deadline ??= Date.now() + timeoutMs;
  return Math.max(0, budget.deadline - Date.now());
}

/** Awaits `promise`, releasing once `waitMs` elapses so stalled font requests fall back cleanly. */
async function waitBounded(promise: Promise<unknown>, waitMs: number | undefined): Promise<void> {
  if (waitMs === undefined) {
    await promise;
    return;
  }
  if (waitMs <= 0) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, waitMs);
  });
  try {
    await Promise.race([promise, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Triggers and awaits browser `@font-face` downloads for any unloaded or loading web font in the
 * diagram's resolved font stack whose `unicode-range` overlaps `source` or its plugin-generated
 * labels. No-op in Node, when no `@font-face` matches, once the needed subsets are already loaded,
 * or once a shared `budget` deadline has expired.
 */
export async function loadWebFonts(
  config: ResolvedConfig,
  source: string,
  options: LoadWebFontsOptions = {}
): Promise<void> {
  const { section, timeoutMs = FONT_LOAD_TIMEOUT_MS, budget, labels } = options;
  if (budget?.deadline !== undefined && Date.now() >= budget.deadline) return;
  const fonts = browserFonts();
  if (!fonts) return;
  const { families, weights } = diagramFonts(config, section);
  if (families.size === 0) return;
  const pending = pendingFamilies(fonts, families);
  if (pending.length === 0) return;
  const loads = queueFontLoads(fonts, pending, weights, sampleText(source, labels));
  if (loads.length > 0) await waitBounded(Promise.all(loads), remainingMs(timeoutMs, budget));
}

/** Default entry for `prepareWith()`'s and `block-pass`'s dynamic imports. */
export default function (a: Analysis, budget?: FontBudget): Promise<void> {
  return loadWebFonts(a.prepared.config, a.source, {
    section: sectionOf(a.detected, a.plugin),
    budget,
    labels: a.plugin.labels?.(a.prepared.parse.model),
  });
}
