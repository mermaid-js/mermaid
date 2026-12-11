/**
 * v12's results as literals in the theme specs (D863, in D654's form). Each spec writes what v12
 * 12.2.0 returned for the calls it makes of a v12 function, printed once from v12 (#1613), so the
 * spec runs without v12. At 13.0 they take v13's values where a spec lists a difference (D658).
 *
 * Two forms. A {@link V12Table} holds a function of a theme, such as v12's resolved theme
 * variables: per theme, each value the spec reads with no override, and only the overrides that
 * change it, with the value they change it to (D654). {@link V12Calls} holds any other function:
 * what each call returned.
 */

import { THEME_NAMES, type ThemeName } from '@mermaid-js/core/theme';

/** What v12 returned for each call, by the key {@link callKey} gives the call's arguments. */
export type V12Calls<T> = Readonly<Record<string, T>>;

/**
 * The key of a call's arguments: the argument alone where it is one string (a theme name), the
 * arguments as JSON otherwise. Trailing arguments that are `undefined` or `{}` do not count.
 */
function callKey(args: readonly unknown[]): string {
  const given = [...args];
  while (given.length > 0 && isAbsent(given.at(-1))) given.pop();
  if (given.length === 1 && typeof given[0] === 'string') return v12ThemeName(given[0]);
  return JSON.stringify(given.length === 1 ? given[0] : given);
}

function isAbsent(v: unknown): boolean {
  if (v === undefined) return true;
  return typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length === 0;
}

/**
 * The v12 function `name` as its literal calls: a call returns a copy of what v12 returned, and a
 * call the literals lack throws, since its value was never printed from v12.
 */
export function v12Calls<T>(name: string, calls: V12Calls<T>): (...args: unknown[]) => T {
  return (...args) => {
    const key = callKey(args);
    if (!Object.hasOwn(calls, key)) {
      throw new Error(`${name}(${key}): no v12 value is written in the spec for this call`);
    }
    return defined(calls[key]!);
  };
}

/** A value that some overrides change: its value with no override, and under each that does. */
export class Varies {
  constructor(readonly values: Readonly<Record<string, unknown>>) {}
}

/**
 * A value with no override (`none`, where the spec calls v12 without one), and each override
 * that changes it, keyed by the override as {@link callKey} writes it. An override it does not
 * list leaves it at `none`. `undefined` is a value v12 leaves unset.
 */
export const varies = (values: Readonly<Record<string, unknown>>): Varies => new Varies(values);

/**
 * The v12 name of a v13 theme (D909): v13 calls v12's `default` and `dark` `classic` and
 * `classic-dark`. Any other name is the same in both.
 */
export function v12ThemeName(theme: string): string {
  if (theme === 'classic') return 'default';
  return theme === 'classic-dark' ? 'dark' : theme;
}

/** The v13 themes v12 has too: all but v13's own `default` and `dark` (D909). */
export const V12_THEME_NAMES: readonly ThemeName[] = THEME_NAMES.filter(
  (n) => n !== 'default' && n !== 'dark'
);

/** A v12 function of a theme that returns a `T`, as literals (D654's form). */
export interface V12Table<T extends object = Record<string, unknown>> {
  /** The overrides the spec calls v12 with, as {@link callKey} writes them. */
  readonly overrides: readonly string[];
  /** Per theme, each value the spec reads: one value, or one that {@link varies}. */
  readonly themes: Readonly<Record<string, { readonly [K in keyof T]?: T[K] | Varies }>>;
}

/**
 * The v12 function `name` of a theme and an override, as its literal table: the call returns the
 * theme's values under that override. A theme or an override the table lacks throws, since its
 * values were never printed from v12.
 */
export function v12Table<T extends object = Record<string, unknown>>(
  name: string,
  table: V12Table<T>
): (theme: string, ...overrides: unknown[]) => T {
  return (theme, ...rest) => {
    const given = callKey(rest);
    const label = given === '[]' ? 'none' : given;
    const values = table.themes[v12ThemeName(theme)];
    if (!values || (label !== 'none' && !table.overrides.includes(label))) {
      throw new Error(`${name}(${theme}, ${label}): no v12 value is written in the spec`);
    }
    const out: Record<string, unknown> = {};
    for (const [key, ref] of Object.entries(values)) {
      const v = ref instanceof Varies ? valueAt(ref, label) : ref;
      if (v !== undefined) out[key] = defined(v);
    }
    return out as T;
  };
}

/**
 * A copy of `v` without the object keys whose value is `undefined`: v12 left them unset, and a
 * spread of the copy must not overwrite another value with them.
 */
function defined<T>(v: T): T {
  if (Array.isArray(v)) return v.map(defined) as T;
  if (typeof v !== 'object' || v === null) return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = defined(x);
  return out as T;
}

function valueAt(ref: Varies, label: string): unknown {
  return Object.hasOwn(ref.values, label) ? ref.values[label] : ref.values.none;
}
