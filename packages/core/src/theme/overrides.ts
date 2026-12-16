/**
 * Theme variable validation and diagram family entry merging.
 */
import { checkCssColor, checkFilter, checkFontFamily } from '../svg/style.ts';
import type { DiagramThemeFamily, DiagramThemeTable, ThemeFamily } from './diagram.ts';
import { DARK_RULES, LIGHT_RULES, type ThemeRuleTable, type ThemeSpec } from './spec.ts';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';
import type { ThemeVarEntry, ThemeVarKind } from './vocabulary.ts';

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

/** A value of every kind but `palette`, a list that `paletteSource` checks. */
export function checkValue(
  kind: Exclude<ThemeVarKind, 'palette'>,
  raw: unknown
): string | undefined {
  if (typeof raw === 'boolean') return kind === 'flag' ? String(raw) : undefined;
  if (typeof raw === 'number')
    return kind === 'length' || kind === 'padding' || kind === 'weight' || kind === 'opacity'
      ? checkValue(kind, String(raw))
      : undefined;
  if (typeof raw !== 'string') return undefined;
  const v = raw.trim();
  switch (kind) {
    case 'color':
      return checkCssColor(v);
    case 'length':
      return RE_SIZE.test(v) ? v : undefined;
    case 'padding':
      return RE_SIZE.test(v) || RE_PADDING.test(v) ? v : undefined;
    case 'weight':
      return WEIGHTS.has(v.toLowerCase()) ? v.toLowerCase() : undefined;
    case 'font':
      return checkFontFamily(v);
    case 'filter':
      return checkFilter(v);
    case 'flag': {
      const f = v.toLowerCase();
      return f === 'true' || f === 'false' ? f : undefined;
    }
    case 'opacity':
      return checkOpacity(v);
  }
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
  if (rules) {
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
  if (table) {
    for (const [name, v] of Object.entries(table.vars)) {
      if (own(THEME_VARIABLE_TABLE, name)) continue;
      defs[name] = v;
      byName.set(name, makeInfo(v));
      if (v.kind === 'palette') tablePalettes.push(name);
    }
  }
  return { defs, byName, tablePalettes, fragment, table };
}
