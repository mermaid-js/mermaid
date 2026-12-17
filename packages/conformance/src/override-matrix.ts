/**
 * The override matrix of D568 and D654 and the comparison the override specs make with it: the
 * five classic themes, each under no override, under each of `OVERRIDDEN` set alone to the light
 * and the dark test colour, and under `darkMode`.
 *
 * The reference values are v13's own (D658), as literals in each spec (D654):
 * `theme-overrides.spec.ts` for core's shared variables (D568) and
 * `<type>/theme-overrides.spec.ts` for a diagram type's variables. Per classic theme, a reference
 * table holds each variable's value with no override, and only the overrides that change it, with
 * the value they change it to. An override a variable does not list leaves it unchanged. The
 * capture tool prints a table ready to paste, run by hand from the repository root (not part of
 * `pnpm regen`):
 *
 * ```bash
 * pnpm --silent --filter @mermaid-js/conformance exec tsx --conditions=mermaid-source src/cli/capture-theme-overrides.ts pie
 * ```
 *
 * The argument is a type's folder under `packages/conformance/src/` (`pie`, `gitgraph`,
 * `treeView`), or `shared` for core's shared variables. The tables are found from
 * `packages/diagram-<type>/src/theme/table.ts`. With no argument the tool lists every table and
 * how many of its theme / variable pairs resolve to a colour. `--check` compares every pasted
 * table with a fresh capture and fails on any byte that differs and on a table
 * with no spec. A table that resolves no colour has a spec too, which holds the empty table.
 *
 * The comparison: every variable has the reference's value under every override, and the
 * reference holds every colour variable that resolves. There is no list of differences: a value
 * that changes on purpose is pasted again from the tool, and the change is reviewed like any
 * other change to output (D658).
 */
import {
  createTheme,
  loadTheme,
  THEME_VARIABLES,
  type DiagramThemeTable,
  type ThemeName,
} from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { hex } from './hex.ts';

export const THEMES = [
  'default',
  'dark',
  'forest',
  'neutral',
  'base',
] as const satisfies ThemeName[];
export type Classic = (typeof THEMES)[number];

/**
 * The v13 theme each of `THEMES` is (D909): the tables keep v12's names for the five, and v13
 * calls v12's `default` and `dark` `classic` and `classic-dark`.
 */
const V13_THEME: Readonly<Record<Classic, ThemeName>> = {
  default: 'classic',
  dark: 'classic-dark',
  forest: 'forest',
  neutral: 'neutral',
  base: 'base',
};

/**
 * The base colours an author overrides one at a time, each to a light and a dark test colour,
 * and `mainBkg`, which the named classic themes pin (D570) and v12 derives some fills from.
 */
export const OVERRIDDEN = [
  'primaryColor',
  'secondaryColor',
  'tertiaryColor',
  'background',
  'primaryTextColor',
  'lineColor',
  'mainBkg',
] as const;
export const TEST_COLOURS = { light: '#ffd966', dark: '#2a4d69' } as const;

/** The overrides by label: `none`, `<variable>:light`, `<variable>:dark` and `darkMode`. */
export const CASES: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  none: {},
  ...Object.fromEntries(
    OVERRIDDEN.flatMap((name) =>
      Object.entries(TEST_COLOURS).map(([shade, value]) => [`${name}:${shade}`, { [name]: value }])
    )
  ),
  darkMode: { darkMode: true },
};

/** Every label of `CASES`, `none` first. */
export const ALL: readonly string[] = Object.keys(CASES);

/** A colour as exact hex (D71), or `null` where there is none. */
export type Colour = string | null;

/** One variable's reference: its value with no override, or that and each override that moves it. */
export type Reference = Colour | Readonly<Record<string, Colour>>;
/** One theme's references, by variable. */
export type ThemeReference = Readonly<Record<string, Reference>>;
/** A reference table, per classic theme. */
export type ReferenceTable = Readonly<Record<Classic, ThemeReference>>;

/** The colours of one theme's variables under one label of `CASES`. */
export type Resolve = (label: string) => Readonly<Record<string, Colour | undefined>>;

/** The reference value under one label: the value with no override, unless the label is listed. */
export function referenceAt(ref: Reference, label: string): Colour {
  if (ref === null || typeof ref === 'string') return ref;
  return Object.hasOwn(ref, label) ? ref[label]! : ref.none!;
}

/**
 * One theme's references from a resolver: each named variable that resolves to a colour with no
 * override, with the overrides that move it.
 */
export function captureReference(names: readonly string[], resolve: Resolve): ThemeReference {
  const at = ALL.map((label) => [label, resolve(label)] as const);
  const out: Record<string, Reference> = {};
  for (const name of names) {
    const none = at[0]![1][name] ?? null;
    if (none === null) continue;
    const moved = at.filter(([, vars]) => (vars[name] ?? null) !== none);
    out[name] =
      moved.length === 0
        ? none
        : {
            none,
            ...Object.fromEntries(moved.map(([label, vars]) => [label, vars[name] ?? null])),
          };
  }
  return out;
}

const WIDTH = 100;
const prop = (key: string): string => (/^[A-Za-z_$][\w$]*$/.test(key) ? key : `'${key}'`);
const literal = (c: Colour): string => (c === null ? 'null' : `'${c}'`);

function formatEntry(name: string, ref: Reference): string {
  const indent = '    ';
  if (ref === null || typeof ref === 'string') return `${indent}${prop(name)}: ${literal(ref)},`;
  const props = Object.entries(ref).map(([k, v]) => `${prop(k)}: ${literal(v)}`);
  const line = `${indent}${prop(name)}: { ${props.join(', ')} },`;
  if (line.length <= WIDTH) return line;
  return [`${indent}${prop(name)}: {`, ...props.map((p) => `${indent}  ${p},`), `${indent}},`].join(
    '\n'
  );
}

/**
 * A reference table as one TypeScript statement, `const <name>: ReferenceTable = {…};`, in the
 * form Prettier leaves alone, so the capture tool's output is pasted byte for byte.
 */
export function formatReference(name: string, table: ReferenceTable): string {
  const lines = [`const ${name}: ReferenceTable = {`];
  for (const theme of THEMES) {
    const entries = Object.entries(table[theme]);
    if (entries.length === 0) lines.push(`  ${theme}: {},`);
    else lines.push(`  ${theme}: {`, ...entries.map(([n, r]) => formatEntry(n, r)), '  },');
  }
  lines.push('};', '');
  return lines.join('\n');
}

/** The colour variables of a diagram table (D331). */
export const tableColours = (table: DiagramThemeTable): string[] =>
  Object.entries(table.vars)
    .filter(([, d]) => d.kind === 'color')
    .map(([name]) => name);

/** Every colour variable in core's vocabulary: the shared variables D568 compares. */
export const SHARED_COLOURS: readonly string[] = Object.entries(THEME_VARIABLES)
  .filter(([, d]) => d.kind === 'color')
  .map(([name]) => name);

/**
 * v13's colours of `names` in one classic theme (named as v12 names it), under each label of
 * `CASES`: core's shared variables, or with `table`, that diagram table's variables.
 */
export async function v13Resolver(
  theme: Classic,
  names: readonly string[],
  table?: DiagramThemeTable
): Promise<Resolve> {
  const spec = await loadTheme(V13_THEME[theme]);
  const at = new Map(
    ALL.map((label) => {
      const t = createTheme(spec, {
        cssVariables: false,
        themeVariables: CASES[label] as Record<string, unknown>,
        ...(table ? { diagram: table } : {}),
      });
      return [
        label,
        Object.fromEntries(names.map((n) => [n, hex(t.value(n), () => null)])),
      ] as const;
    })
  );
  return (label) => at.get(label)!;
}

/** The tests of D568's spec: core's shared colour variables under every override. */
export function describeSharedOverrides(reference: ReferenceTable): void {
  describeOverrides(reference, undefined);
}

/** The tests of a diagram type's override spec (D654): its table's colours under every override. */
export function describeDiagramOverrides(
  table: DiagramThemeTable | undefined,
  reference: ReferenceTable
): void {
  if (!table) throw new Error('the diagram has no theme table');
  describeOverrides(reference, table);
}

/**
 * The tests of one override spec: in each theme the reference holds exactly the colour variables
 * that resolve, and under each override every one of them has the reference's value.
 */
function describeOverrides(reference: ReferenceTable, table: DiagramThemeTable | undefined): void {
  const colours = table ? tableColours(table) : SHARED_COLOURS;

  describe.each(THEMES)('%s', (theme) => {
    let resolved: Promise<Resolve> | undefined;
    const resolver = (): Promise<Resolve> => (resolved ??= v13Resolver(theme, colours, table));

    it('holds every colour variable that resolves, and no other', async () => {
      const now = captureReference(colours, await resolver());
      expect(Object.keys(reference[theme]).sort()).toEqual(Object.keys(now).sort());
    });

    it.each(ALL)('%s: every colour has the reference value', async (label) => {
      const now = (await resolver())(label);
      const names = Object.keys(reference[theme]);
      expect(Object.fromEntries(names.map((n) => [n, now[n] ?? null]))).toEqual(
        Object.fromEntries(names.map((n) => [n, referenceAt(reference[theme][n]!, label)]))
      );
    });
  });
}
