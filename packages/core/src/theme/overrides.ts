/**
 * Theme variable validation and diagram family entry merging.
 */
import { checkCssColor, checkFilter, checkFontFamily } from '../svg/style.ts';
import { num } from '../svg/escape.ts';
import { formatColor, khromaRgb, type Hsl, type Rgba } from './color.ts';
import type { ContrastPlan } from './contrast-css.ts';
import type { DiagramThemeFamily, DiagramThemeTable, ThemeFamily } from './diagram.ts';
import { parseRule, type Expr } from './dsl.ts';
import { DARK_RULES, LIGHT_RULES, type ThemeRuleTable, type ThemeSpec } from './spec.ts';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';
import type { ThemeVarEntry, ThemeVarKind } from './vocabulary.ts';

// Resolved theme variable: `[css, lit, rgba, deps, authored?, hsl?, contrast?]`.
export type Resolved = readonly [
  css: string,
  lit: string,
  rgba: Rgba | undefined,
  deps: readonly string[],
  authored?: boolean | string | undefined,
  hsl?: Hsl,
  contrast?: ContrastPlan,
];

/** v12's khroma rounds through HSL before a subsequent RGB operation (D258). */
export const rgbChannels = (a: Resolved): Rgba | undefined =>
  a[5] && a[2] ? khromaRgb(a[2]) : a[2];

/** Apply one colour operation while keeping the source's author and CSS dependencies. */
export const derived = (
  source: Resolved,
  css: string,
  rgba: Rgba | undefined,
  hsl?: Hsl
): Resolved => [css, rgba ? formatColor(rgba) : source[1], rgba, source[3], source[4], hsl];

/** Freeze a derived colour to its literal value, discarding CSS dependencies and contrast plans. */
export const asLiteral = (v: Resolved): Resolved => [v[1], v[1], v[2], [], v[4], v[5]];

export const authoredBy = (a: Resolved, b: Resolved): Resolved[4] =>
  typeof b[4] === 'string' ? b[4] : a[4] || b[4];

// A contrast choice depends on both candidates, even when one has no computable channels.
export const contrastSource = (
  on: Resolved,
  a: Resolved,
  b: Resolved,
  pick: Resolved
): Resolved[4] => {
  const c = authoredBy(a, b);
  return typeof c === 'string' ? c : authoredBy(pick, on);
};

const parsed = new Map<string, Expr>();
export function rule(source: string): Expr {
  let e = parsed.get(source);
  if (!e) parsed.set(source, (e = parseRule(source)));
  return e;
}

export const signed = (d: number): string => `${d < 0 ? '-' : '+'} ${num(Math.abs(d))}`;

export const RE_SIZE = /^(\d{1,6}(?:\.\d{1,6})?)(?:px)?$/;
const RE_PERCENT = /^(\d{1,3}(?:\.\d{1,6})?)%$/;
/** A multiple of the diagram's padding: `padding` or `<n> * padding`. */
export const RE_PADDING = /^(?:(\d{1,6}(?:\.\d{1,6})?)\s*\*\s*)?padding$/;
const RE_WEIGHT = /^(?:normal|bold|[1-9]00)$/;

const own = (o: object, k: string): boolean => Object.hasOwn(o, k);

/**
 * An opacity: a plain number from 0 to 1 (D221), `RE_SIZE` without its `px`, or a percentage from
 * 0% to 100%, kept as N/100 to 6 decimals so that `number()` still reads 0 to 1 (D707).
 */
function checkOpacity(v: string): string | undefined {
  const pct = RE_PERCENT.exec(v);
  if (pct) return +pct[1]! <= 100 ? String(Math.round(+pct[1]! * 1e4) / 1e6) : undefined;
  return RE_SIZE.test(v) && +v <= 1 ? v : undefined;
}

const VALUE_CHECKS: Readonly<
  Record<Exclude<ThemeVarKind, 'palette'>, (v: string) => string | undefined>
> = {
  color: checkCssColor,
  length: (v) => (RE_SIZE.test(v) ? v : undefined),
  padding: (v) => (RE_SIZE.test(v) || RE_PADDING.test(v) ? v : undefined),
  weight: (v) => {
    const lo = v.toLowerCase();
    return RE_WEIGHT.test(lo) ? lo : undefined;
  },
  font: checkFontFamily,
  filter: checkFilter,
  flag: (v) => {
    const f = v.toLowerCase();
    return f === 'true' || f === 'false' ? f : undefined;
  },
  opacity: checkOpacity,
};

/** A value of every kind but `palette`, a list that `paletteSource` checks. */
export function checkValue(
  kind: Exclude<ThemeVarKind, 'palette'>,
  raw: unknown
): string | undefined {
  if (typeof raw === 'boolean') return kind === 'flag' ? String(raw) : undefined;
  if (typeof raw === 'number')
    return kind === 'length' || kind === 'padding' || kind === 'weight' || kind === 'opacity'
      ? VALUE_CHECKS[kind](String(raw))
      : undefined;
  return typeof raw === 'string' && own(VALUE_CHECKS, kind)
    ? VALUE_CHECKS[kind](raw.trim())
    : undefined;
}

/** Literal values and tokens from a diagram table's family entries. */
export type Literals = Readonly<Record<string, string | number | boolean>>;

// `[rules, lits, written]`
export type SpecLayer = readonly [
  rules: ThemeRuleTable,
  lits: Literals,
  written: ReadonlySet<string>,
];

/**
 * The family entries of `table` that apply under `spec` (D331): the fallback chain from the
 * deepest fallback up to the spec's own family, each level's dark entries over its own when the
 * spec is a dark theme (its trait, not the author's `darkMode`, as for a spec's own values).
 */
function familyEntries(
  table: DiagramThemeTable | undefined,
  spec: ThemeSpec
): readonly [rules: ThemeRuleTable, lits: Literals] {
  const chain: DiagramThemeFamily[] = [];
  for (let f: ThemeFamily | undefined = spec.family; f; ) {
    const e: DiagramThemeFamily | undefined = table?.families?.[f];
    if (!e || chain.includes(e)) break;
    chain.unshift(e);
    f = e.fallback;
  }
  const rules: Record<string, string> = {};
  const lits: Record<string, string | number | boolean> = {};
  for (const e of chain)
    for (const x of [e, spec.dark ? e.dark : undefined]) {
      Object.assign(rules, x?.rules);
      Object.assign(lits, x?.values, x?.tokens);
    }
  return [rules, lits];
}

/** An author's value that sets nothing: absent, empty, or an empty list (D545). */
const unset = (v: unknown): boolean =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/**
 * `themeVariables` with the table's nested section (`themeVariables.packet.startByteColor`)
 * mapped onto its flat names key by key (D335, D540). A flat name the author set wins; one
 * {@link unset} leaves the nested key to apply.
 */
export function flatten(
  tv: Readonly<Record<string, unknown>> | undefined,
  table: DiagramThemeTable | undefined
): Readonly<Record<string, unknown>> | undefined {
  const sec = table?.section !== undefined ? tv?.[table.section] : undefined;
  if (!tv || typeof sec !== 'object' || sec === null) return tv;
  const out: Record<string, unknown> = { ...tv };
  for (const [name, { nested: key }] of Object.entries(table!.vars))
    if (key !== undefined && own(sec, key) && unset(out[name]))
      out[name] = (sec as Record<string, unknown>)[key];
  return out;
}

export function makeLayer(
  table: DiagramThemeTable | undefined,
  fragment: ThemeRuleTable,
  spec: ThemeSpec,
  dark: boolean
): SpecLayer {
  const [famRules, famLits] = familyEntries(table, spec);
  return [
    {
      ...(dark ? DARK_RULES : LIGHT_RULES),
      ...table?.rules.light,
      ...(dark ? table?.rules.dark : undefined),
      ...spec.rules,
      ...famRules,
      ...fragment,
    },
    famLits,
    new Set([...Object.keys(spec.rules ?? {}), ...Object.keys(famRules)]),
  ];
}

export type MergedBase<V> = [
  defs: Readonly<Record<string, ThemeVarEntry>>,
  byName: ReadonlyMap<string, V>,
  tablePalettes: readonly string[],
  fragment: ThemeRuleTable,
  table: DiagramThemeTable | undefined,
  l?: SpecLayer,
  d?: SpecLayer,
  nd?: SpecLayer,
];

function addFragmentRules<V>(
  rules: ThemeRuleTable,
  table: DiagramThemeTable | undefined,
  defs: Record<string, ThemeVarEntry>,
  byName: Map<string, V>,
  fragment: Record<string, string>,
  makeInfo: (v: ThemeVarEntry) => V
): void {
  for (const [name, r] of Object.entries(rules)) {
    if (table && own(table.vars, name) && !own(THEME_VARIABLE_TABLE, name)) continue;
    fragment[name] = r;
    if (!own(defs, name)) {
      const entry: ThemeVarEntry = { alias: name, kind: 'color' };
      defs[name] = entry;
      byName.set(name, makeInfo(entry));
    }
  }
}

export function mergeBaseEntries<V>(
  table: DiagramThemeTable | undefined,
  rules: ThemeRuleTable | undefined,
  coreByName: ReadonlyMap<string, V>,
  corePalettes: readonly string[],
  makeInfo: (v: ThemeVarEntry) => V
): MergedBase<V> {
  if (!table && !rules) return [THEME_VARIABLE_TABLE, coreByName, corePalettes, {}, undefined];
  const defs: Record<string, ThemeVarEntry> = { ...THEME_VARIABLE_TABLE };
  const byName = new Map(coreByName);
  const tablePalettes: string[] = [...corePalettes];
  const fragment: Record<string, string> = {};
  if (rules) addFragmentRules(rules, table, defs, byName, fragment, makeInfo);
  if (table) {
    for (const [name, v] of Object.entries(table.vars)) {
      if (own(THEME_VARIABLE_TABLE, name)) continue;
      defs[name] = v;
      byName.set(name, makeInfo(v));
      if (v.kind === 'palette') tablePalettes.push(name);
    }
  }
  return [defs, byName, tablePalettes, fragment, table];
}
