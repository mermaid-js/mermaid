/**
 * Plugin config fragments (D153, D177, DESIGN §12.1): a plugin's own config keys with their
 * defaults, its theme variables, and the legacy keys that alias to its own. Core adds the
 * fragments of the registered plugins to the validator, so their keys are known only while
 * the plugin is registered. Core never names a plugin: the fragment carries everything.
 */
import { KEY_TREE } from './generated/keys.ts';
import type { KeyTree } from './keys.ts';
import { INTEGRATOR_ONLY_KEYS } from './secure.ts';

const CORE_KEYS: ReadonlySet<string> = new Set(Object.keys(KEY_TREE as object));
const SECURE: ReadonlySet<string> = new Set(INTEGRATOR_ONLY_KEYS);

/**
 * A legacy key that maps to one of the plugin's keys. In each config source (`initialize()`,
 * front matter, a directive) that sets `from`, the value moves to `to` before the schema
 * check, unless that source sets `to` itself. With `when`, only that value is aliased; other
 * values stay where they are (and are checked as usual).
 */
export interface ConfigAlias {
  /** Dotted path of the legacy key, e.g. `look`. */
  readonly from: string;
  /** Dotted path of the plugin's key, e.g. `handDrawn.enabled`. */
  readonly to: string;
  /** Alias only this value of `from`. */
  readonly when?: string | number | boolean;
  /** What `to` gets; default: the value of `from`. */
  readonly value?: unknown;
}

/** A plugin's config fragment. Generated from its schema fragment by `pnpm gen:config`. */
export interface ConfigFragment {
  /** Who owns it (the plugin id); one fragment per id, a later registration replaces it. */
  readonly id: string;
  /** The plugin's keys by top-level key, as the key tree core's schema generates. */
  readonly keys: Readonly<Record<string, KeyTree>>;
  /** Defaults of those keys, merged over core's defaults and below everything else. */
  readonly defaults?: Readonly<Record<string, unknown>>;
  readonly aliases?: readonly ConfigAlias[];
  /** Top-level keys of `keys` that only the integrator sets: diagram text naming one is `CONFIG_SECURE_KEY`. */
  readonly secure?: readonly string[];
  /**
   * The plugin's own theme variables, each with its default as a derivation rule or a value
   * (`'mix(primaryColor, white, 20%)'`, `'#333'`). A theme variable core already has is an error.
   */
  readonly themeVariables?: Readonly<Record<string, string>>;
}

const RE_KEY = /^[A-Za-z_$][\w$-]*$/;
/** Keys that could reach `Object.prototype` on assignment; dropped from every source. */
export const POLLUTION_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function checkTree(tree: unknown, at: string, id: string): void {
  if (tree === 0 || tree === 'open' || tree === 'removed' || tree === 'moved') return;
  if (!isObject(tree)) throw new TypeError(`Config fragment "${id}": bad key tree at "${at}"`);
  for (const [k, child] of Object.entries(tree)) {
    if (POLLUTION_KEYS.has(k))
      throw new TypeError(`Config fragment "${id}": key "${k}" is not allowed`);
    checkTree(child, at === '' ? k : `${at}.${k}`, id);
  }
}

function checkPath(path: unknown, what: string, id: string): void {
  const ok =
    typeof path === 'string' &&
    path.split('.').every((part) => RE_KEY.test(part) && !POLLUTION_KEYS.has(part));
  if (!ok) throw new TypeError(`Config fragment "${id}": alias ${what} must be a dotted key path`);
}

/**
 * Checks a fragment a plugin brings and returns it. Throws `TypeError` naming the problem.
 * `taken` lists the theme variables core already defines.
 */
export function checkFragment(
  value: unknown,
  taken: ReadonlySet<string> = new Set()
): ConfigFragment {
  if (!isObject(value) || typeof value.id !== 'string' || value.id === '')
    throw new TypeError('A config fragment needs a non-empty string id');
  const id = value.id;
  if (!isObject(value.keys)) throw new TypeError(`Config fragment "${id}": keys must be an object`);
  checkTree(value.keys, '', id);
  for (const key of Object.keys(value.keys))
    if (CORE_KEYS.has(key))
      throw new TypeError(`Config fragment "${id}": "${key}" is a core config key`);
  if (value.defaults !== undefined && !isObject(value.defaults))
    throw new TypeError(`Config fragment "${id}": defaults must be an object`);
  for (const key of Object.keys(value.defaults ?? {}))
    if (!Object.hasOwn(value.keys, key))
      throw new TypeError(`Config fragment "${id}": default "${key}" is not one of its keys`);
  if (value.aliases !== undefined) {
    if (!Array.isArray(value.aliases))
      throw new TypeError(`Config fragment "${id}": aliases must be an array`);
    for (const a of value.aliases as unknown[]) {
      if (!isObject(a)) throw new TypeError(`Config fragment "${id}": an alias must be an object`);
      checkPath(a.from, '"from"', id);
      checkPath(a.to, '"to"', id);
      for (const path of [a.from, a.to] as string[]) {
        const head = path.split('.')[0]!;
        if (SECURE.has(head))
          throw new TypeError(
            `Config fragment "${id}": no alias of "${head}", the integrator's key`
          );
      }
    }
  }
  if (value.themeVariables !== undefined) {
    if (!isObject(value.themeVariables))
      throw new TypeError(`Config fragment "${id}": themeVariables must be an object`);
    for (const [name, rule] of Object.entries(value.themeVariables)) {
      if (typeof rule !== 'string')
        throw new TypeError(`Config fragment "${id}": theme variable "${name}" needs a string`);
      if (taken.has(name) || POLLUTION_KEYS.has(name))
        throw new TypeError(
          `Config fragment "${id}": theme variable "${name}" is core's; name the plugin's own`
        );
    }
  }
  return value as unknown as ConfigFragment;
}

/** `tree` with each fragment's keys merged in (objects merge; a fragment's leaf wins). */
export function withFragments(
  tree: Readonly<Record<string, KeyTree>>,
  fragments: readonly ConfigFragment[]
): Record<string, KeyTree> {
  const merged = (a: KeyTree | undefined, b: KeyTree): KeyTree => {
    if (typeof a !== 'object' || typeof b !== 'object') return b;
    const out: Record<string, KeyTree> = { ...a };
    for (const [k, v] of Object.entries(b)) out[k] = merged(out[k], v);
    return out;
  };
  const out: Record<string, KeyTree> = { ...tree };
  for (const f of fragments)
    for (const [k, v] of Object.entries(f.keys)) out[k] = merged(out[k], v);
  return out;
}

/**
 * Applies the aliases to one config source: returns a copy with each aliased `from` moved to
 * its `to`, or `input` itself when no alias applies.
 */
export function applyAliases(
  input: Readonly<Record<string, unknown>>,
  aliases: readonly ConfigAlias[],
  keep = false
): Readonly<Record<string, unknown>> {
  let out: Record<string, unknown> | undefined;
  for (const a of aliases) {
    const from = a.from.split('.');
    const v = get(out ?? input, from);
    if (v === undefined || (a.when !== undefined && v !== a.when)) continue;
    out ??= copy(input);
    if (!keep) remove(out, from);
    assignAlias(out, a, v);
  }
  return out ?? input;
}

function assignAlias(out: Record<string, unknown>, a: ConfigAlias, v: unknown): void {
  const to = a.to.split('.');
  if (get(out, to) !== undefined) return;
  const next = a.value === undefined ? v : a.value;
  set(out, to, isObject(next) ? copy(next) : next);
}

function get(obj: Readonly<Record<string, unknown>>, path: readonly string[]): unknown {
  let at: unknown = obj;
  for (const p of path) {
    if (!isObject(at) || !Object.hasOwn(at, p)) return undefined;
    at = at[p];
  }
  return at;
}

// Copies along `path` (shallow per level), so the caller's objects are never changed.
function copy(obj: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj))
    if (!POLLUTION_KEYS.has(k)) out[k] = isObject(v) ? copy(v) : v;
  return out;
}

function remove(obj: Record<string, unknown>, path: readonly string[]): void {
  let at: Record<string, unknown> = obj;
  for (const p of path.slice(0, -1)) {
    const next = at[p];
    if (!isObject(next)) return;
    at = next;
  }
  delete at[path[path.length - 1]!];
}

function set(obj: Record<string, unknown>, path: readonly string[], value: unknown): void {
  let at: Record<string, unknown> = obj;
  for (const p of path.slice(0, -1)) {
    const next = at[p];
    at = at[p] = isObject(next) ? next : {};
  }
  at[path[path.length - 1]!] = value;
}

function aliasSecured(
  a: ConfigAlias,
  covered: ReadonlySet<string>,
  secure: ReadonlySet<string>,
  initialize?: Readonly<Record<string, unknown>>
): boolean {
  if (covered.has(a.from)) return true;
  if (!initialize) return false;
  const from = a.from.split('.');
  return secure.has(from[0]!) && get(initialize, from) !== undefined;
}

/**
 * Adds each alias's target top-level key to `secure` when `secure` names its `from` path
 * (e.g. `htmlLabels` → `html`) or names the section of an alias `initialize` set
 * (e.g. `initialize({ flowchart: { htmlLabels: false }, secure: ['flowchart'] })`).
 */
export function expandSecure(
  secure: Set<string>,
  aliases: readonly ConfigAlias[],
  initialize?: Readonly<Record<string, unknown>>
): void {
  if (aliases.length === 0) return;
  const init = initialize ? applyAliases(initialize, aliases, true) : undefined;
  const covered = new Set<string>(secure);
  let added = true;
  while (added) {
    added = false;
    for (const a of aliases) {
      const to = a.to.split('.')[0]!;
      if ((secure.has(to) && covered.has(a.to)) || !aliasSecured(a, covered, secure, init))
        continue;
      covered.add(a.to);
      covered.add(to);
      secure.add(to);
      added = true;
    }
  }
}
