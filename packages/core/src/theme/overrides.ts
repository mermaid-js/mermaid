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

export interface Resolved {
  /** The fallback inside `var(--mermaid-x, …)`. */
  readonly css: string;
  /** The value in literal mode. */
  readonly lit: string;
  readonly rgba: Rgba | undefined;
  /**
   * khroma's HSL channels, when an HSL step made the colour: the next HSL step starts from
   * them, so a hue survives lightness 0 or 100 as it does in v12 (D258).
   */
  readonly hsl?: Hsl;
  /** True for a computed author colour, or the original CSS colour when it needs a browser. */
  readonly authored?: boolean | string | undefined;
  /** Variables `css` references. */
  readonly deps: readonly string[];
  /** Live luminance partition when `contrast()` made the colour, for outer `contrast()` (#1360). */
  readonly contrast?: ContrastPlan;
}

/** v12's khroma rounds through HSL before a subsequent RGB operation (D258). */
export const rgbChannels = (a: Resolved): Rgba | undefined =>
  a.hsl && a.rgba ? khromaRgb(a.rgba) : a.rgba;

/** Apply one colour operation while keeping the source's author and CSS dependencies. */
export function derived(
  source: Resolved,
  css: string,
  rgba: Rgba | undefined,
  hsl?: Hsl
): Resolved {
  return {
    css,
    lit: rgba ? formatColor(rgba) : source.lit,
    rgba,
    hsl,
    authored: source.authored,
    deps: source.deps,
  };
}

/** Freeze a derived colour to its literal value, discarding CSS dependencies and contrast plans. */
export const asLiteral = (value: Resolved): Resolved => ({
  ...value,
  css: value.lit,
  deps: [],
  contrast: undefined,
});

export const authoredBy = (a: Resolved, b: Resolved): Resolved['authored'] =>
  typeof b.authored === 'string' ? b.authored : a.authored || b.authored;

// A contrast choice depends on both candidates, even when one has no computable channels.
export const contrastSource = (
  on: Resolved,
  a: Resolved,
  b: Resolved,
  pick: Resolved
): Resolved['authored'] => {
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
const WEIGHTS = new Set([
  'normal',
  'bold',
  '100',
  '200',
  '300',
  '400',
  '500',
  '600',
  '700',
  '800',
  '900',
]);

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
    return WEIGHTS.has(lo) ? lo : undefined;
  },
  font: checkFontFamily,
  filter: checkFilter,
  flag: (v) => {
    const f = v.toLowerCase();
    return f === 'true' || f === 'false' ? f : undefined;
  },
  opacity: checkOpacity,
};

const NUMERIC_KINDS = new Set<ThemeVarKind>(['length', 'padding', 'weight', 'opacity']);

/** A value of every kind but `palette`, a list that `paletteSource` checks. */
export function checkValue(
  kind: Exclude<ThemeVarKind, 'palette'>,
  raw: unknown
): string | undefined {
  if (typeof raw === 'boolean') return kind === 'flag' ? String(raw) : undefined;
  if (typeof raw === 'number')
    return NUMERIC_KINDS.has(kind) ? VALUE_CHECKS[kind](String(raw)) : undefined;
  if (typeof raw !== 'string') return undefined;
  return own(VALUE_CHECKS, kind) ? VALUE_CHECKS[kind](raw.trim()) : undefined;
}

/** Literal values and tokens from a diagram table's family entries. */
export type Literals = Readonly<Record<string, string | number | boolean>>;

export interface SpecLayer {
  readonly rules: ThemeRuleTable;
  readonly writes: { readonly lits: Literals; readonly rules: ReadonlySet<string> };
}

/**
 * The family entries of `table` that apply under `spec` (D331): the fallback chain from the
 * deepest fallback up to the spec's own family, each level's dark entries over its own when the
 * spec is a dark theme (its trait, not the author's `darkMode`, as for a spec's own values).
 */
function familyEntries(
  table: DiagramThemeTable | undefined,
  spec: ThemeSpec
): { rules: ThemeRuleTable; lits: Literals } {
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
  return { rules, lits };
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
  const fam = familyEntries(table, spec);
  return {
    rules: {
      ...(dark ? DARK_RULES : LIGHT_RULES),
      ...table?.rules.light,
      ...(dark ? table?.rules.dark : undefined),
      ...spec.rules,
      ...fam.rules,
      ...fragment,
    },
    writes: {
      lits: fam.lits,
      rules: new Set([...Object.keys(spec.rules ?? {}), ...Object.keys(fam.rules)]),
    },
  };
}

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

function addTableVars<V>(
  table: DiagramThemeTable,
  defs: Record<string, ThemeVarEntry>,
  byName: Map<string, V>,
  tablePalettes: string[],
  makeInfo: (v: ThemeVarEntry) => V
): void {
  for (const [name, v] of Object.entries(table.vars)) {
    if (own(THEME_VARIABLE_TABLE, name)) continue;
    defs[name] = v;
    byName.set(name, makeInfo(v));
    if (v.kind === 'palette') tablePalettes.push(name);
  }
}

export function mergeBaseEntries<V>(
  table: DiagramThemeTable | undefined,
  rules: ThemeRuleTable | undefined,
  coreByName: ReadonlyMap<string, V>,
  corePalettes: readonly string[],
  makeInfo: (v: ThemeVarEntry) => V
): {
  readonly defs: Readonly<Record<string, ThemeVarEntry>>;
  readonly byName: ReadonlyMap<string, V>;
  readonly tablePalettes: readonly string[];
  readonly fragment: ThemeRuleTable;
  readonly table: DiagramThemeTable | undefined;
} {
  if (!table && !rules) {
    return {
      defs: THEME_VARIABLE_TABLE,
      byName: coreByName,
      tablePalettes: corePalettes,
      fragment: {},
      table: undefined,
    };
  }
  const defs: Record<string, ThemeVarEntry> = { ...THEME_VARIABLE_TABLE };
  const byName = new Map(coreByName);
  const tablePalettes: string[] = [...corePalettes];
  const fragment: Record<string, string> = {};
  if (rules) addFragmentRules(rules, table, defs, byName, fragment, makeInfo);
  if (table) addTableVars(table, defs, byName, tablePalettes, makeInfo);
  return { defs, byName, tablePalettes, fragment, table };
}
