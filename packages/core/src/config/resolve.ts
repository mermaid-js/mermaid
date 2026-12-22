/**
 * `resolveConfig`: one render's config sources merged in v12's order into a frozen object
 * (DESIGN §9, R-CONF-1…5, R-ARCH-5, D72).
 *
 * Merge order, lowest first: core defaults, the diagram plugin's section defaults,
 * `initialize()`, front matter `config`, then each `%%{init}%%` directive in source order.
 * This mirrors v12's `config.ts` (`setSiteConfig`, `addDirective`, `updateCurrentConfig`,
 * `resolveAppearance`) and `utils/sanitizeDirective.ts`, without global state.
 */
import {
  applyAliases,
  expandSecure,
  isObject as isPlainObject,
  withFragments,
  type ConfigAlias,
  type ConfigFragment,
} from './fragment.ts';
import { deepFreeze } from './freeze.ts';
import { INTEGRATOR_ONLY_KEYS } from './secure.ts';
import { KEY_NOTES, KEY_TREE } from './generated/keys.ts';
import type { MermaidConfig } from './generated/config.type.ts';
import type { KeyTree } from './keys.ts';

export { INTEGRATOR_ONLY_KEYS };

export type DeepReadonly<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends readonly (infer U)[]
    ? readonly DeepReadonly<U>[]
    : T extends object
      ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
      : T;

/** The frozen config every stage of one render reads. */
export type ResolvedConfig = DeepReadonly<MermaidConfig>;

/** Config as read from diagram text: any shape, checked against the schema here. */
export type ConfigInput = Readonly<Record<string, unknown>>;

export type ConfigSource = 'initialize' | 'frontMatter' | 'directive';

export type ConfigWarningCode =
  /** The key is not in the schema. Dropped when it comes from diagram text. */
  | 'CONFIG_UNKNOWN_KEY'
  /** The key was removed in v13 and has no effect. */
  | 'CONFIG_REMOVED_KEY'
  /** The key now belongs to another package (`movedTo`). */
  | 'CONFIG_MOVED_KEY'
  /** Diagram text tried to set a secure or integrator-only key. */
  | 'CONFIG_SECURE_KEY'
  /** Diagram text gave a value v12's directive sanitiser rejects. */
  | 'CONFIG_UNSAFE_VALUE'
  /** `look` was set somewhere; it is ignored (D153). At most one per resolve. */
  | 'LOOK_REMOVED'
  /** Diagram text set a theme variable to a colour function v12's sanitiser blanks (#1442). */
  | 'THEME_VARIABLE_DROPPED';

export interface ConfigWarning {
  readonly code: ConfigWarningCode;
  readonly message: string;
  /** Dotted key path, e.g. `flowchart.htmlLabels`. */
  readonly path: string;
  /** The original segments when an unknown key itself contains dots. */
  readonly pathSegments?: readonly string[];
  readonly source: ConfigSource;
}

export interface ResolveConfigOptions {
  /** Receives every warning; a render passes `ctx.warn`. */
  readonly warn?: (warning: ConfigWarning) => void;
  /**
   * The config section of the diagram being rendered (e.g. `flowchart`), for the
   * diagram-scoped `theme`, `layout` and `markdownAlwaysOn`. Defaults to the single top-level key
   * of `pluginDefaults`, when it has exactly one. A type that reads its own section on top of
   * its plugin's gives both, highest first (`['swimlane', 'flowchart']`, D534): in each source
   * the first section's key wins over the second's, over the top-level one, and a key both
   * sections have takes that value in both. `curve` is not chained (D761): each section keeps
   * its own.
   */
  readonly section?: string | readonly string[];
  /**
   * The config fragments of the registered plugins (D153): their keys are known, their
   * defaults merged over `defaults`, their aliases applied to every source.
   */
  readonly fragments?: readonly ConfigFragment[];
}

/** Never copied from any source: they would reach `Object.prototype` on assignment. */
const POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * The keys a diagram section may set over the top-level one (v12's `theme` and `layout`, and
 * `markdownAlwaysOn`, D799), each with the type a value must have to count. They are resolved
 * onto the top level, so a stage reads one key whatever section set it.
 */
const APPEARANCE: Readonly<Record<string, string>> = {
  theme: 'string',
  layout: 'string',
  markdownAlwaysOn: 'boolean',
};
const APPEARANCE_KEYS = Object.keys(APPEARANCE);

const ignore = (): void => undefined;

/** v12 `sanitizeDirective`: theme variables from diagram text must match this. */
const THEME_VARIABLE_VALUE = /^[\d "#%(),.;A-Za-z]+$/;
/** CSS colour functions (`checkCssColor` in `svg/style.ts`) that diagram text cannot hold (#1442). */
const COLOR_FUNCTION =
  /(?:^|,)\s*(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color(?:-mix)?|light-dark)\(/i;
const CSS_KEYS = ['themeCSS', 'fontFamily', 'altFontFamily'];

type Plain = Record<string, unknown>;

/**
 * Merges one render's config sources into a new, deep-frozen config.
 *
 * Never throws on bad config: unknown, removed and secure keys, and unsafe values, are
 * reported through `options.warn`. Diagram text (front matter and directives) cannot set
 * secure or integrator-only keys and loses its unknown keys; `initialize()` keeps its
 * unknown keys, as v12 did, but is still warned about them. Keys of diagram types that are
 * not ported yet are schema keys and pass silently (R-CONF-5).
 *
 * The same as `resolveText(resolveSite(…), …)`; a caller rendering many diagrams with one
 * `initialize()` keeps the site and resolves only the text.
 *
 * @param defaults - core defaults, normally `CORE_DEFAULTS`.
 * @param initialize - what the integrator passed to `initialize()`.
 * @param frontMatter - the `config` object of the diagram's front matter, already parsed.
 * @param directives - the objects of `%%{init}%%` directives, already parsed, in source order.
 * @param pluginDefaults - the diagram plugin's section defaults, e.g. `{ flowchart: {...} }`.
 */
export function resolveConfig(
  defaults: DeepReadonly<MermaidConfig>,
  initialize?: DeepReadonly<MermaidConfig>,
  frontMatter?: ConfigInput,
  directives: readonly ConfigInput[] = [],
  pluginDefaults?: DeepReadonly<MermaidConfig>,
  options: ResolveConfigOptions = {}
): ResolvedConfig {
  const site = resolveSite(defaults, initialize, pluginDefaults, options);
  return resolveText(site, frontMatter, directives, options);
}

/**
 * The integrator's side of a config, before any diagram text: core defaults, the plugin's
 * section defaults and `initialize()`, merged and frozen. Its warnings went to the `warn` it
 * was resolved with; a caller that keeps a site replays them itself.
 */
export interface ResolvedSite {
  /** The config when the diagram text sets none. */
  readonly plain: ResolvedConfig;
  readonly base: Readonly<Plain>;
  readonly site: Readonly<Plain>;
  readonly plugin: Readonly<Plain>;
  readonly defaults: Readonly<Plain>;
  readonly tree: Readonly<Record<string, KeyTree>>;
  /**
   * The keys `theme`/`layout` resolution covers: those two, or for a chained type (D534) every
   * key all its sections' schemas have. Worked out once per site, not per diagram text.
   */
  readonly keys: readonly string[];
  /** `section` as a list, highest first. */
  readonly sections: readonly string[];
  readonly secure: ReadonlySet<string>;
  readonly section: string | readonly string[] | undefined;
  /** Whether `initialize()` already earned the one `LOOK_REMOVED` warning. */
  readonly lookWarned: boolean;
  /** The fragments' legacy aliases, applied to diagram text too. */
  readonly aliases: readonly ConfigAlias[];
}

/** Resolves the integrator's side of a config (see {@link resolveConfig}). */
export function resolveSite(
  defaults: DeepReadonly<MermaidConfig>,
  initialize?: DeepReadonly<MermaidConfig>,
  pluginDefaults?: DeepReadonly<MermaidConfig>,
  options: ResolveConfigOptions = {}
): ResolvedSite {
  const warn = options.warn ?? ignore;
  const looks = lookStripper(warn);
  const fragments = options.fragments ?? [];
  const aliases = fragments.flatMap((f) => f.aliases ?? []);
  const plugin = looks.strip(clone(pluginDefaults ?? {}) as Plain);
  // A section the plugin brings that the schema does not know (a third-party diagram)
  // is its own business: accept whatever keys it gets.
  const tree = withFragments(KEY_TREE as Record<string, KeyTree>, fragments);
  for (const key of Object.keys(plugin)) {
    tree[key] ??= 'open';
  }

  const coreDefaults = clone(defaults) as Plain;
  for (const f of fragments) if (f.defaults) merge(coreDefaults, clone(f.defaults) as Plain);
  const base = looks.strip(clone(coreDefaults) as Plain);
  merge(base, plugin);
  const site = check(
    looks.strip(clone(applyAliases(initialize ?? {}, aliases)) as Plain, 'initialize'),
    tree,
    'initialize',
    warn
  );
  merge(base, site);

  // Secure keys come from the integrator's side only, merged as v12 merged arrays (union),
  // so `initialize({ secure })` can extend the list but not shrink it.
  const secure = new Set<string>([
    ...INTEGRATOR_ONLY_KEYS,
    ...stringList(base.secure),
    ...fragments.flatMap((f) => f.secure ?? []),
  ]);
  expandSecure(secure, aliases, initialize as Plain | undefined);
  const section = options.section ?? soleKey(plugin);
  // A chained type (D534) resolves every key all its sections' schemas have (`theme`, `layout`,
  // `useMaxWidth`, `useWidth`), each written into every section, so only where the schema has it.
  // Not `curve` (D761): `swimlane.curve` is a diagram-specific key, not a layout-specific one,
  // so the diagram reads each section's own value and orders them itself.
  const sections = [section ?? []].flat();
  const keys = sections[1]
    ? Object.keys(Object(tree[sections[0]!]) as object).filter(
        (k) => k !== 'curve' && sections.every((s) => k in Object(tree[s]))
      )
    : APPEARANCE_KEYS;
  const layers = {
    // A copy: `base` grew key by key and may hold its keys in V8's slow dictionary mode, which
    // every `resolveText` would pay for when it copies the base.
    base: deepFreeze({ ...base }),
    site: deepFreeze(site),
    plugin: deepFreeze(plugin),
    defaults: deepFreeze(looks.strip(coreDefaults)),
    keys,
    sections,
  };
  return {
    plain: layered(layers, {}),
    ...layers,
    tree,
    secure,
    section,
    lookWarned: looks.warned(),
    aliases,
  };
}

/**
 * Merges diagram text (front matter, then directives) over a resolved site. With `under` (an
 * embedded diagram's host config, ADR-15), the text goes over that, and that over the site.
 * `theme` and `layout` still resolve from the text and the site.
 */
export function resolveText(
  site: ResolvedSite,
  frontMatter?: ConfigInput,
  directives: readonly ConfigInput[] = [],
  options: Pick<ResolveConfigOptions, 'warn'> & { readonly under?: ResolvedConfig } = {}
): ResolvedConfig {
  const { under } = options;
  if (frontMatter === undefined && directives.length === 0 && !under) return site.plain;
  const warn = options.warn ?? ignore;
  const looks = lookStripper(warn, site.lookWarned);
  // v12 fed front matter and directives through one `addDirective` layer.
  const text: Plain = {};
  const sources: [ConfigInput | undefined, ConfigSource][] = [
    [frontMatter, 'frontMatter'],
    ...directives.map((d): [ConfigInput, ConfigSource] => [d, 'directive']),
  ];
  for (const [input, source] of sources) {
    if (!isPlainObject(input)) {
      continue;
    }
    // Check raw keys before plugin aliases and `look` stripping so a secured source or section
    // key (e.g. `htmlLabels`, `flowchart`, `look`) cannot escape through an alias rewrite.
    const rawAllowed = stripSecureKeys(input, site.secure, source, warn);
    const aliased = site.aliases.length > 0 ? applyAliases(rawAllowed, site.aliases) : rawAllowed;
    const allowed =
      aliased === rawAllowed ? rawAllowed : stripSecureKeys(aliased, site.secure, source, warn);
    const stripped = stripSecureAppearance(looks.strip(allowed, source), site, source, warn);
    merge(text, check(stripped, site.tree, source, warn));
  }
  if (typeof text.fontFamily === 'string' && !site.secure.has('themeVariables')) {
    const vars = isPlainObject(text.themeVariables) ? text.themeVariables : {};
    if (vars.fontFamily === undefined) {
      text.themeVariables = { ...vars, fontFamily: text.fontFamily };
    }
  }
  return layered(site, text, under);
}

function warnSecure(path: string, source: ConfigSource, warn: (w: ConfigWarning) => void): void {
  warn({
    code: 'CONFIG_SECURE_KEY',
    path,
    source,
    message: `Config key "${path}" can only be set by the integrator, not by diagram text; ignored.`,
  });
}

function stripSecureKeys(
  input: ConfigInput,
  secure: ReadonlySet<string>,
  source: ConfigSource,
  warn: (w: ConfigWarning) => void
): Plain {
  const out: Plain = {};
  for (const [key, value] of Object.entries(input)) {
    if (POLLUTION_KEYS.has(key)) continue;
    if (secure.has(key)) {
      warnSecure(key, source, warn);
    } else {
      out[key] = value;
    }
  }
  return out;
}

/** Drops section-scoped appearance keys (`flowchart.theme`, …) whose top-level key is secure. */
function stripSecureAppearance(
  config: Plain,
  { sections, secure }: Pick<ResolvedSite, 'sections' | 'secure'>,
  source: ConfigSource,
  warn: (w: ConfigWarning) => void
): Plain {
  if (sections.length === 0) return config;
  const blocked = APPEARANCE_KEYS.filter((k) => secure.has(k));
  if (blocked.length === 0) return config;
  for (const section of sections) {
    const value = config[section];
    if (!isPlainObject(value)) continue;
    let copy: Plain | undefined;
    for (const k of blocked) {
      if (!Object.hasOwn(value, k)) continue;
      copy ??= { ...value };
      delete copy[k];
      warnSecure(`${section}.${k}`, source, warn);
    }
    if (copy !== undefined) config[section] = copy;
  }
  return config;
}

// The site's base with `under` and `text` merged over it, appearance resolved, frozen. Parts
// they do not touch stay shared with the (frozen) site.
function layered(
  layers: Pick<ResolvedSite, 'base' | 'site' | 'plugin' | 'defaults' | 'keys' | 'sections'>,
  text: Plain,
  under?: Plain
): ResolvedConfig {
  const config: Plain = { ...layers.base };
  if (under) merge(config, under);
  merge(config, text);
  resolveAppearance(config, [text, layers.site, layers.plugin, layers.defaults], layers);
  return deepFreeze(config) as ResolvedConfig;
}

/**
 * `look` is removed (D153): whatever value it has, at the top level or in any section, it
 * is dropped before the schema check, so it is never a `CONFIG_UNKNOWN_KEY` and never reaches
 * the resolved config. The first one a user source sets earns one `LOOK_REMOVED` warning;
 * defaults (core or plugin) are stripped silently. A plugin that wants `look: handDrawn` as
 * an alias claims it through the plugin config mechanism (D153), not here.
 */
function lookStripper(warn: (w: ConfigWarning) => void, already = false) {
  let warned = already;
  const report = (path: string, source: ConfigSource | undefined) => {
    if (warned || source === undefined) {
      return;
    }
    warned = true;
    const note = KEY_NOTES.look;
    warn({
      code: 'LOOK_REMOVED',
      path,
      source,
      message: [
        `Config key "${path}" is ignored: \`look\` was removed in ${note?.since ?? 'v13'}.`,
        note?.replacement === undefined ? undefined : `Replacement: ${note.replacement}.`,
      ]
        .filter((s) => s !== undefined)
        .join(' '),
    });
  };
  /** Removes `look` from `config` and its sections in place; `source` undefined = silent. */
  const strip = (config: Plain, source?: ConfigSource): Plain => {
    if ('look' in config) {
      delete config.look;
      report('look', source);
    }
    for (const [key, value] of Object.entries(config)) {
      if (key !== 'themeVariables' && isPlainObject(value) && 'look' in value) {
        const copy = { ...value };
        delete copy.look;
        config[key] = copy;
        report(`${key}.look`, source);
      }
    }
    return config;
  };
  return { strip, warned: () => warned };
}

/**
 * v12 `resolveAppearance`: `theme` and `layout` (and `markdownAlwaysOn`, which the label
 * handler reads at the top level only) land on the top level, highest first:
 * diagram text, `initialize()`, the diagram's default, the global default. Within a layer
 * the diagram-scoped value beats the global one. (v12 also passed over unknown theme names;
 * that check belongs with the theme registry, core/theme.)
 */
function resolveAppearance(
  config: Plain,
  layers: Plain[],
  { sections, keys }: Pick<ResolvedSite, 'keys' | 'sections'>
) {
  for (const key of keys) {
    const top = APPEARANCE[key];
    const value = appearanceOf(layers, sections, key, top);
    if (value === undefined) continue;
    if (top) config[key] = value;
    // A chained type's keys (`ResolvedSite.keys`) are written into every section.
    for (const s of sections) {
      const scoped = scopedOf(config, s);
      if ((sections[1] || scoped?.[key] !== undefined) && scoped?.[key] !== value)
        config[s] = { ...scoped, [key]: value };
    }
  }
}

function scopedOf(layer: Plain, s: string): Plain | undefined {
  const value = layer[s];
  return isPlainObject(value) ? value : undefined;
}

/** The first value of `key` in `layers`, each layer's sections before its top level. */
function appearanceOf(
  layers: readonly Plain[],
  sections: readonly string[],
  key: string,
  top: string | undefined
): unknown {
  for (const layer of layers) {
    for (const s of sections) {
      const v = scopedOf(layer, s)?.[key];
      if (top ? typeof v === top : v !== undefined) return v;
    }
    if (top && typeof layer[key] === top) return layer[key];
  }
  return undefined;
}

// Splitting the display path would turn a single dotted key into several keys.
function literalKeyPath(parent: string, key: string) {
  if (!key.includes('.')) return undefined;
  return { pathSegments: parent ? [...parent.split('.'), key] : [key] };
}

/** Copies `input`, checking every key against the schema tree and sanitising diagram text. */
function check(
  input: unknown,
  tree: Record<string, KeyTree>,
  source: ConfigSource,
  warn: (w: ConfigWarning) => void
): Plain {
  const fromText = source !== 'initialize';

  const walkObject = (value: Plain, node: KeyTree, path: string): Plain => {
    const out: Plain = {};
    for (const [key, child] of Object.entries(value)) {
      // A `null` in a `grid.placements` entry is kept, to become `NaN` below: `merge` keeps that,
      // and the grid engine rejects it as v12 rejected the `null` (D879). Every other `null` is
      // dropped, here and by `merge`. The test is on the entry's path, so a key whose name holds
      // a dot (`grid: { 'placements.x': ~ }`) is no entry.
      if (
        POLLUTION_KEYS.has(key) ||
        child === undefined ||
        (child === null && !path.startsWith('grid.placements.'))
      ) {
        continue;
      }
      const at = path === '' ? key : `${path}.${key}`;
      const childNode = typeof node === 'object' ? node[key] : 'open';
      if (childNode === undefined) {
        warn({
          code: 'CONFIG_UNKNOWN_KEY',
          path: at,
          ...literalKeyPath(path, key),
          source,
          message: fromText
            ? `Unknown config key "${at}"; ignored.`
            : `Unknown config key "${at}".`,
        });
        if (!fromText) {
          out[key] = clone(child);
        }
        continue;
      }
      if (childNode === 'removed' || childNode === 'moved') {
        const note = KEY_NOTES[at];
        const moved = childNode === 'moved';
        warn({
          code: moved ? 'CONFIG_MOVED_KEY' : 'CONFIG_REMOVED_KEY',
          path: at,
          source,
          message: [
            moved
              ? `Config key "${at}" moved to ${note?.movedTo ?? 'another package'}.`
              : `Config key "${at}" was removed in ${note?.since ?? 'v13'} and has no effect.`,
            note?.reason,
            note?.replacement === undefined ? undefined : `Replacement: ${note.replacement}.`,
          ]
            .filter((s) => s !== undefined)
            .join(' '),
        });
        if (moved) {
          out[key] = clone(child);
        }
        continue;
      }
      const kept = walkValue(child, childNode, at, key);
      if (kept !== undefined) {
        out[key] = kept ?? NaN;
      }
    }
    return out;
  };

  const walkValue = (value: unknown, node: KeyTree, path: string, key: string): unknown => {
    if (isPlainObject(value)) {
      const out = walkObject(value, node, path);
      if (fromText && path === 'themeVariables') {
        sanitizeThemeVariables(out, source, warn);
      }
      return out;
    }
    if (Array.isArray(value)) {
      return value.map((item, i) => walkValue(item, node, `${path}.${i}`, key));
    }
    if (fromText && typeof value === 'string') {
      if (value.includes('<') || value.includes('>') || value.includes('url(data:')) {
        warn({
          code: 'CONFIG_UNSAFE_VALUE',
          path,
          source,
          message: `Config value of "${path}" contains markup or a data URL; ignored.`,
        });
        return undefined;
      }
      if (CSS_KEYS.some((css) => key.includes(css))) {
        return balancedCss(value);
      }
    }
    return value;
  };

  return isPlainObject(input) ? walkObject(input, tree as KeyTree, '') : {};
}

/** Advances paren depth, returning -1 on unbalanced parens or tokens after a closing `)`. */
function parenStep(d: number, closed: boolean, ch: string): number {
  if (ch === '(') return closed ? -1 : d + 1;
  if (ch === ')') return d - 1;
  return d === 0 && closed && ch !== ',' && ch > ' ' ? -1 : d;
}

/**
 * True when `value` is a CSS colour function (or a comma-separated palette containing one)
 * with balanced parentheses, no `;` or `:` declaration syntax, and no trailing tokens (#1442).
 */
function isColorFunction(value: string): boolean {
  if (/[;:]/.test(value) || !COLOR_FUNCTION.test(value)) return false;
  let d = 0;
  let closed = false;
  for (const ch of value) {
    d = parenStep(d, closed, ch);
    if (d < 0) return false;
    closed = d === 0 && (ch === ')' || (closed && ch !== ','));
  }
  return d === 0;
}

/**
 * v12 `sanitizeDirective`: blank diagram-text `themeVariables` outside its character set.
 * A colour function (e.g. `color-mix()`, `light-dark()`, `color(display-p3 …)`, or alpha `/`)
 * warns `THEME_VARIABLE_DROPPED` instead of falling back silently (#1442).
 */
function sanitizeThemeVariables(
  out: Plain,
  source: ConfigSource,
  warn: (w: ConfigWarning) => void
): void {
  for (const [name, v] of Object.entries(out)) {
    if (typeof v !== 'string' || THEME_VARIABLE_VALUE.test(v)) continue;
    if (isColorFunction(v)) {
      warn({
        code: 'THEME_VARIABLE_DROPPED',
        path: `themeVariables.${name}`,
        source,
        message: `themeVariables.${name} value ${JSON.stringify(v.slice(0, 60))} is not allowed and was dropped.`,
      });
    }
    out[name] = '';
  }
}

/** v12 `sanitizeCss`. */
function balancedCss(value: string): string {
  let open = 0;
  let close = 0;
  for (const ch of value) {
    if (open < close) {
      return '{ /* ERROR: Unbalanced CSS */ }';
    }
    if (ch === '{') {
      open++;
    } else if (ch === '}') {
      close++;
    }
  }
  return open === close ? value : '{ /* ERROR: Unbalanced CSS */ }';
}

/**
 * Deep-merges `src` into `dst` as v12's `assignWithDepth` did: arrays union, nullish skipped.
 * Frozen objects and arrays in `dst` are shared with a resolved site: they are copied, not changed.
 */
function merge(dst: Plain, src: Plain): void {
  for (const [key, value] of Object.entries(src)) {
    if (value === undefined || value === null || POLLUTION_KEYS.has(key)) {
      continue;
    }
    const current = dst[key];
    if (isPlainObject(value)) {
      if (isPlainObject(current)) {
        const into = Object.isFrozen(current) ? { ...current } : current;
        dst[key] = into;
        merge(into, value);
      } else {
        const fresh: Plain = {};
        merge(fresh, value);
        dst[key] = fresh;
      }
    } else if (Array.isArray(value) && Array.isArray(current)) {
      const into = Object.isFrozen(current) ? [...(current as unknown[])] : current;
      dst[key] = into;
      for (const item of value) {
        if (!into.includes(item)) {
          into.push(clone(item));
        }
      }
    } else {
      dst[key] = clone(value);
    }
  }
}

/** A mutable deep copy of plain data, skipping pollution keys. */
function clone(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(clone);
  }
  if (isPlainObject(value)) {
    const out: Plain = {};
    for (const [key, child] of Object.entries(value)) {
      if (!POLLUTION_KEYS.has(key)) {
        out[key] = clone(child);
      }
    }
    return out;
  }
  return value;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function soleKey(value: Plain): string | undefined {
  const keys = Object.keys(value);
  return keys.length === 1 ? keys[0] : undefined;
}
