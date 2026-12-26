/**
 * #497: wardley's thirteen theme variables (its own `DiagramPlugin.theme` table, D322, D331) in
 * all eleven themes, against the expected values (D658): v12 12.2.0's, with v13's value where a
 * decision made v13 differ. v12's renderer read each colour as
 * `themeVariables.wardley?.<key> ?? <fallback>` (`wardleyRenderer.ts:31-50`), and only the five
 * classic themes set a `wardley` block (`theme-default.js:356-371`, …), so a key the table leaves
 * `undefined` takes the renderer's fallback: `background` and `primaryTextColor`, else black
 * strokes, white fills and `#dc3545` trends. `wardleyEvolutionColor` is v12's flat variable, which
 * only the classic blocks read; where the table sets none, its value is the `#dc3545` the trends
 * fell back to. Colours compare as hex.
 *
 * The three annotation variables are compared as resolved, not as v12 drew them: v12's renderer
 * read `annotationStroke`, `annotationTextColor` and `annotationFill` and never used them, drawing
 * the markers and box with literal `white` and the axis colours in every theme. What v13 draws
 * there instead (D426) is the "D426 colours" test below; the render spec (`render.spec.ts`,
 * paints) checks the drawn attributes.
 *
 * The decisions:
 * - D333(b): the redux and neo themes, for which v12 set no `wardley` block, take the family's
 *   rules: a `lightgrey` grid, and in the dark ones `lineColor` strokes, `mainBkg` fills (the
 *   annotation fill too, D426) and `#ff6b6b` trends;
 * - GAPS #430: `wardleyGridColor` is gantt's literal `lightgrey` in every theme, neutral included;
 * - D571: base's `primaryTextColor` is fixed, so `darkMode` leaves the three text colours;
 * - R-THEME-4: an author's `wardleyEvolutionColor` moves the trends in `classic` as in the other
 *   themes.
 *
 * `OVERRIDES` are author overrides of shared variables, compared as exactly as the rest.
 * `classic` ignores an author's `background`, since it pins `canvasBkg` (D656). Base's `lineColor`
 * follows `background` (#797) and dark's `mainBkg` is pinned (#798), both as in v12.
 */
import { wardley } from '@mermaid-js/diagram-wardley';
import { createTheme, loadTheme, type Theme, type ThemeName } from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { hex } from '../hex.ts';
import { v12Table, varies, type V12Table, V12_THEME_NAMES } from '../v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863). The entries a decision made v13 resolve otherwise hold v13's colour
 * (D658): in the redux and neo themes the grid, and in the dark ones the strokes, fills and trends
 * too (D333(b), D426); neutral's grid (GAPS #430); base's text colours under `darkMode` (D571);
 * `default`'s trends under an author's `wardleyEvolutionColor` (R-THEME-4).
 */
const V12_VARS: V12Table = {
  overrides: [
    '{"wardley":{"axisColor":"#123456","gridColor":"#abcdef","componentFill":"#fedcba","evolutionStroke":"#00ff00","annotationFill":"#654321"}}',
    '{"background":"#abcdef"}',
    '{"darkMode":true}',
    '{"primaryColor":"#123456"}',
    '{"wardleyEvolutionColor":"#00ff00"}',
    '{"lineColor":"#ff00ff"}',
  ],
  themes: {
    default: {
      wardley: varies({
        none: {
          backgroundColor: 'white',
          axisColor: '#333333',
          axisTextColor: '#131300',
          gridColor: 'lightgrey',
          componentFill: 'white',
          componentStroke: '#333333',
          componentLabelColor: '#131300',
          linkStroke: '#333333',
          evolutionStroke: '#dc3545',
          annotationStroke: '#333333',
          annotationTextColor: '#131300',
          annotationFill: 'white',
        },
        '{"wardley":{"axisColor":"#123456","gridColor":"#abcdef","componentFill":"#fedcba","evolutionStroke":"#00ff00","annotationFill":"#654321"}}':
          {
            backgroundColor: 'white',
            axisColor: '#123456',
            axisTextColor: '#131300',
            gridColor: '#abcdef',
            componentFill: '#fedcba',
            componentStroke: '#333333',
            componentLabelColor: '#131300',
            linkStroke: '#333333',
            evolutionStroke: '#00ff00',
            annotationStroke: '#333333',
            annotationTextColor: '#131300',
            annotationFill: '#654321',
          },
        '{"wardleyEvolutionColor":"#00ff00"}': {
          backgroundColor: 'white',
          axisColor: '#333333',
          axisTextColor: '#131300',
          gridColor: 'lightgrey',
          componentFill: 'white',
          componentStroke: '#333333',
          componentLabelColor: '#131300',
          linkStroke: '#333333',
          evolutionStroke: '#00ff00',
          annotationStroke: '#333333',
          annotationTextColor: '#131300',
          annotationFill: 'white',
        },
      }),
      wardleyEvolutionColor: varies({
        none: '#dc3545',
        '{"wardleyEvolutionColor":"#00ff00"}': '#00ff00',
      }),
    },
    'redux-color': {
      wardley: varies({
        none: {
          backgroundColor: undefined,
          axisColor: undefined,
          axisTextColor: undefined,
          gridColor: '#d3d3d3',
          componentFill: undefined,
          componentStroke: undefined,
          componentLabelColor: undefined,
          linkStroke: undefined,
          evolutionStroke: undefined,
          annotationStroke: undefined,
          annotationTextColor: undefined,
          annotationFill: undefined,
        },
        '{"wardley":{"axisColor":"#123456","gridColor":"#abcdef","componentFill":"#fedcba","evolutionStroke":"#00ff00","annotationFill":"#654321"}}':
          {
            backgroundColor: undefined,
            axisColor: '#123456',
            axisTextColor: undefined,
            gridColor: '#abcdef',
            componentFill: '#fedcba',
            componentStroke: undefined,
            componentLabelColor: undefined,
            linkStroke: undefined,
            evolutionStroke: '#00ff00',
            annotationStroke: undefined,
            annotationTextColor: undefined,
            annotationFill: '#654321',
          },
      }),
      background: '#ffffff',
      primaryTextColor: '#28253D',
      wardleyEvolutionColor: undefined,
    },
    redux: {
      wardley: varies({
        none: {
          backgroundColor: undefined,
          axisColor: undefined,
          axisTextColor: undefined,
          gridColor: '#d3d3d3',
          componentFill: undefined,
          componentStroke: undefined,
          componentLabelColor: undefined,
          linkStroke: undefined,
          evolutionStroke: undefined,
          annotationStroke: undefined,
          annotationTextColor: undefined,
          annotationFill: undefined,
        },
        '{"wardley":{"axisColor":"#123456","gridColor":"#abcdef","componentFill":"#fedcba","evolutionStroke":"#00ff00","annotationFill":"#654321"}}':
          {
            backgroundColor: undefined,
            axisColor: '#123456',
            axisTextColor: undefined,
            gridColor: '#abcdef',
            componentFill: '#fedcba',
            componentStroke: undefined,
            componentLabelColor: undefined,
            linkStroke: undefined,
            evolutionStroke: '#00ff00',
            annotationStroke: undefined,
            annotationTextColor: undefined,
            annotationFill: '#654321',
          },
      }),
      background: '#ffffff',
      primaryTextColor: '#28253D',
      wardleyEvolutionColor: undefined,
    },
    'redux-dark': {
      wardley: varies({
        none: {
          backgroundColor: undefined,
          axisColor: '#cccccc',
          axisTextColor: undefined,
          gridColor: '#d3d3d3',
          componentFill: '#111113',
          componentStroke: '#cccccc',
          componentLabelColor: undefined,
          linkStroke: '#cccccc',
          evolutionStroke: '#ff6b6b',
          annotationStroke: '#cccccc',
          annotationTextColor: undefined,
          annotationFill: '#111113',
        },
        '{"wardley":{"axisColor":"#123456","gridColor":"#abcdef","componentFill":"#fedcba","evolutionStroke":"#00ff00","annotationFill":"#654321"}}':
          {
            backgroundColor: undefined,
            axisColor: '#123456',
            axisTextColor: undefined,
            gridColor: '#abcdef',
            componentFill: '#fedcba',
            componentStroke: '#cccccc',
            componentLabelColor: undefined,
            linkStroke: '#cccccc',
            evolutionStroke: '#00ff00',
            annotationStroke: '#cccccc',
            annotationTextColor: undefined,
            annotationFill: '#654321',
          },
      }),
      background: '#333',
      primaryTextColor: '#e0dfdf',
      wardleyEvolutionColor: '#ff6b6b',
    },
    'redux-dark-color': {
      wardley: varies({
        none: {
          backgroundColor: undefined,
          axisColor: '#cccccc',
          axisTextColor: undefined,
          gridColor: '#d3d3d3',
          componentFill: '#111113',
          componentStroke: '#cccccc',
          componentLabelColor: undefined,
          linkStroke: '#cccccc',
          evolutionStroke: '#ff6b6b',
          annotationStroke: '#cccccc',
          annotationTextColor: undefined,
          annotationFill: '#111113',
        },
        '{"wardley":{"axisColor":"#123456","gridColor":"#abcdef","componentFill":"#fedcba","evolutionStroke":"#00ff00","annotationFill":"#654321"}}':
          {
            backgroundColor: undefined,
            axisColor: '#123456',
            axisTextColor: undefined,
            gridColor: '#abcdef',
            componentFill: '#fedcba',
            componentStroke: '#cccccc',
            componentLabelColor: undefined,
            linkStroke: '#cccccc',
            evolutionStroke: '#00ff00',
            annotationStroke: '#cccccc',
            annotationTextColor: undefined,
            annotationFill: '#654321',
          },
      }),
      background: '#333',
      primaryTextColor: '#e0dfdf',
      wardleyEvolutionColor: '#ff6b6b',
    },
    dark: {
      wardley: varies({
        none: {
          backgroundColor: '#333',
          axisColor: 'lightgrey',
          axisTextColor: '#e0dfdf',
          gridColor: 'lightgrey',
          componentFill: '#1f2020',
          componentStroke: 'lightgrey',
          componentLabelColor: '#e0dfdf',
          linkStroke: 'lightgrey',
          evolutionStroke: '#ff6b6b',
          annotationStroke: 'lightgrey',
          annotationTextColor: '#e0dfdf',
          annotationFill: '#1f2020',
        },
        '{"wardley":{"axisColor":"#123456","gridColor":"#abcdef","componentFill":"#fedcba","evolutionStroke":"#00ff00","annotationFill":"#654321"}}':
          {
            backgroundColor: '#333',
            axisColor: '#123456',
            axisTextColor: '#e0dfdf',
            gridColor: '#abcdef',
            componentFill: '#fedcba',
            componentStroke: 'lightgrey',
            componentLabelColor: '#e0dfdf',
            linkStroke: 'lightgrey',
            evolutionStroke: '#00ff00',
            annotationStroke: 'lightgrey',
            annotationTextColor: '#e0dfdf',
            annotationFill: '#654321',
          },
      }),
      wardleyEvolutionColor: '#ff6b6b',
    },
    forest: {
      wardley: varies({
        none: {
          backgroundColor: 'white',
          axisColor: '#000000',
          axisTextColor: '#321b67',
          gridColor: 'lightgrey',
          componentFill: 'white',
          componentStroke: '#000000',
          componentLabelColor: '#321b67',
          linkStroke: '#000000',
          evolutionStroke: '#dc3545',
          annotationStroke: '#000000',
          annotationTextColor: '#321b67',
          annotationFill: 'white',
        },
        '{"wardley":{"axisColor":"#123456","gridColor":"#abcdef","componentFill":"#fedcba","evolutionStroke":"#00ff00","annotationFill":"#654321"}}':
          {
            backgroundColor: 'white',
            axisColor: '#123456',
            axisTextColor: '#321b67',
            gridColor: '#abcdef',
            componentFill: '#fedcba',
            componentStroke: '#000000',
            componentLabelColor: '#321b67',
            linkStroke: '#000000',
            evolutionStroke: '#00ff00',
            annotationStroke: '#000000',
            annotationTextColor: '#321b67',
            annotationFill: '#654321',
          },
        '{"background":"#abcdef"}': {
          backgroundColor: '#abcdef',
          axisColor: '#000000',
          axisTextColor: '#321b67',
          gridColor: 'lightgrey',
          componentFill: '#abcdef',
          componentStroke: '#000000',
          componentLabelColor: '#321b67',
          linkStroke: '#000000',
          evolutionStroke: '#dc3545',
          annotationStroke: '#000000',
          annotationTextColor: '#321b67',
          annotationFill: '#abcdef',
        },
      }),
      wardleyEvolutionColor: '#dc3545',
    },
    neutral: {
      wardley: varies({
        none: {
          backgroundColor: '#ffffff',
          axisColor: '#666',
          axisTextColor: '#111111',
          gridColor: '#d3d3d3',
          componentFill: '#ffffff',
          componentStroke: '#666',
          componentLabelColor: '#111111',
          linkStroke: '#666',
          evolutionStroke: '#dc3545',
          annotationStroke: '#666',
          annotationTextColor: '#111111',
          annotationFill: '#ffffff',
        },
        '{"wardley":{"axisColor":"#123456","gridColor":"#abcdef","componentFill":"#fedcba","evolutionStroke":"#00ff00","annotationFill":"#654321"}}':
          {
            backgroundColor: '#ffffff',
            axisColor: '#123456',
            axisTextColor: '#111111',
            gridColor: '#abcdef',
            componentFill: '#fedcba',
            componentStroke: '#666',
            componentLabelColor: '#111111',
            linkStroke: '#666',
            evolutionStroke: '#00ff00',
            annotationStroke: '#666',
            annotationTextColor: '#111111',
            annotationFill: '#654321',
          },
        '{"lineColor":"#ff00ff"}': {
          backgroundColor: '#ffffff',
          axisColor: '#ff00ff',
          axisTextColor: '#111111',
          gridColor: '#d3d3d3',
          componentFill: '#ffffff',
          componentStroke: '#ff00ff',
          componentLabelColor: '#111111',
          linkStroke: '#ff00ff',
          evolutionStroke: '#dc3545',
          annotationStroke: '#ff00ff',
          annotationTextColor: '#111111',
          annotationFill: '#ffffff',
        },
      }),
      wardleyEvolutionColor: '#dc3545',
    },
    base: {
      wardley: varies({
        none: {
          backgroundColor: '#f4f4f4',
          axisColor: '#0b0b0b',
          axisTextColor: '#333',
          gridColor: 'lightgrey',
          componentFill: '#f4f4f4',
          componentStroke: '#0b0b0b',
          componentLabelColor: '#333',
          linkStroke: '#0b0b0b',
          evolutionStroke: '#dc3545',
          annotationStroke: '#0b0b0b',
          annotationTextColor: '#333',
          annotationFill: '#f4f4f4',
        },
        '{"wardley":{"axisColor":"#123456","gridColor":"#abcdef","componentFill":"#fedcba","evolutionStroke":"#00ff00","annotationFill":"#654321"}}':
          {
            backgroundColor: '#f4f4f4',
            axisColor: '#123456',
            axisTextColor: '#333',
            gridColor: '#abcdef',
            componentFill: '#fedcba',
            componentStroke: '#0b0b0b',
            componentLabelColor: '#333',
            linkStroke: '#0b0b0b',
            evolutionStroke: '#00ff00',
            annotationStroke: '#0b0b0b',
            annotationTextColor: '#333',
            annotationFill: '#654321',
          },
        '{"background":"#abcdef"}': {
          backgroundColor: '#abcdef',
          axisColor: '#543210',
          axisTextColor: '#333',
          gridColor: 'lightgrey',
          componentFill: '#abcdef',
          componentStroke: '#543210',
          componentLabelColor: '#333',
          linkStroke: '#543210',
          evolutionStroke: '#dc3545',
          annotationStroke: '#543210',
          annotationTextColor: '#333',
          annotationFill: '#abcdef',
        },
        '{"darkMode":true}': {
          backgroundColor: '#f4f4f4',
          axisColor: '#0b0b0b',
          axisTextColor: '#333333',
          gridColor: 'lightgrey',
          componentFill: '#f4f4f4',
          componentStroke: '#0b0b0b',
          componentLabelColor: '#333333',
          linkStroke: '#0b0b0b',
          evolutionStroke: '#dc3545',
          annotationStroke: '#0b0b0b',
          annotationTextColor: '#333333',
          annotationFill: '#f4f4f4',
        },
      }),
      wardleyEvolutionColor: '#dc3545',
    },
    neo: {
      wardley: varies({
        none: {
          backgroundColor: undefined,
          axisColor: undefined,
          axisTextColor: undefined,
          gridColor: '#d3d3d3',
          componentFill: undefined,
          componentStroke: undefined,
          componentLabelColor: undefined,
          linkStroke: undefined,
          evolutionStroke: undefined,
          annotationStroke: undefined,
          annotationTextColor: undefined,
          annotationFill: undefined,
        },
        '{"wardley":{"axisColor":"#123456","gridColor":"#abcdef","componentFill":"#fedcba","evolutionStroke":"#00ff00","annotationFill":"#654321"}}':
          {
            backgroundColor: undefined,
            axisColor: '#123456',
            axisTextColor: undefined,
            gridColor: '#abcdef',
            componentFill: '#fedcba',
            componentStroke: undefined,
            componentLabelColor: undefined,
            linkStroke: undefined,
            evolutionStroke: '#00ff00',
            annotationStroke: undefined,
            annotationTextColor: undefined,
            annotationFill: '#654321',
          },
      }),
      background: '#ffffff',
      primaryTextColor: '#333',
      wardleyEvolutionColor: undefined,
    },
    'neo-dark': {
      wardley: varies({
        none: {
          backgroundColor: undefined,
          axisColor: '#cccccc',
          axisTextColor: undefined,
          gridColor: '#d3d3d3',
          componentFill: '#2a2020',
          componentStroke: '#cccccc',
          componentLabelColor: undefined,
          linkStroke: '#cccccc',
          evolutionStroke: '#ff6b6b',
          annotationStroke: '#cccccc',
          annotationTextColor: undefined,
          annotationFill: '#2a2020',
        },
        '{"wardley":{"axisColor":"#123456","gridColor":"#abcdef","componentFill":"#fedcba","evolutionStroke":"#00ff00","annotationFill":"#654321"}}':
          {
            backgroundColor: undefined,
            axisColor: '#123456',
            axisTextColor: undefined,
            gridColor: '#abcdef',
            componentFill: '#fedcba',
            componentStroke: '#cccccc',
            componentLabelColor: undefined,
            linkStroke: '#cccccc',
            evolutionStroke: '#00ff00',
            annotationStroke: '#cccccc',
            annotationTextColor: undefined,
            annotationFill: '#654321',
          },
      }),
      background: '#333',
      primaryTextColor: '#e0dfdf',
      wardleyEvolutionColor: '#ff6b6b',
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

type Block = Readonly<Record<string, unknown>>;
type Vars = Readonly<Record<string, unknown>>;

/** v12's renderer fallback for each nested key (`wardleyRenderer.ts:31-50`). */
const FALLBACK: Readonly<Record<string, (vars: Vars) => unknown>> = {
  backgroundColor: (v) => v.background ?? '#fff',
  axisColor: () => '#000',
  axisTextColor: (v) => v.primaryTextColor ?? '#222',
  gridColor: () => 'rgba(100, 100, 100, 0.2)',
  componentFill: () => '#fff',
  componentStroke: () => '#000',
  componentLabelColor: (v) => v.primaryTextColor ?? '#222',
  linkStroke: () => '#000',
  evolutionStroke: () => '#dc3545',
  annotationStroke: () => '#000',
  annotationTextColor: (v) => v.primaryTextColor ?? '#222',
  annotationFill: (v) => v.background ?? '#fff',
};

const VARS = wardley.theme.vars;
const NAMES = Object.keys(VARS);

/**
 * The expected colour of each flat variable in `theme` with author `themeVariables`: the table's,
 * or the renderer's fallback for a key the table leaves unset.
 */
function v12Wardley(theme: string, themeVariables?: object): Record<string, string | undefined> {
  const vars = v12Vars(theme, themeVariables);
  const block = (vars.wardley ?? {}) as Block;
  const out: Record<string, string | undefined> = {};
  for (const name of NAMES) {
    const key = VARS[name]!.nested;
    out[name] =
      key === undefined ? hex(vars[name] ?? '#dc3545') : hex(block[key] ?? FALLBACK[key]!(vars));
  }
  return out;
}

const v13Theme = async (name: ThemeName, themeVariables?: Vars): Promise<Theme> =>
  createTheme(await loadTheme(name), {
    cssVariables: false,
    diagram: wardley.theme,
    ...(themeVariables ? { themeVariables } : {}),
  });

const v13Wardley = async (name: ThemeName, themeVariables?: Vars) => {
  const theme = await v13Theme(name, themeVariables);
  return Object.fromEntries(NAMES.map((n) => [n, hex(theme.value(n))]));
};

/** The variables whose v13 colour is not the expected one, in one theme. */
async function differing(name: ThemeName, themeVariables?: Vars): Promise<string[]> {
  const old = v12Wardley(name, themeVariables);
  const now = await v13Wardley(name, themeVariables);
  return NAMES.filter((n) => now[n] !== old[n]);
}

/** The themes for which v12 set no `wardley` block: v13 draws them with the family rules. */
const UNTHEMED: readonly ThemeName[] = [
  'redux',
  'redux-color',
  'neo',
  'redux-dark',
  'redux-dark-color',
  'neo-dark',
];

const STROKES = [
  'wardleyAxisColor',
  'wardleyComponentStroke',
  'wardleyLinkStroke',
  'wardleyAnnotationStroke',
];

/** An author override of a shared variable, in one theme. */
interface Override {
  readonly label: string;
  readonly theme: ThemeName;
  readonly vars: Vars;
}

const OVERRIDES: readonly Override[] = [
  // base derives lineColor as invert(background), as v12 does (#797).
  { label: 'base + background', theme: 'base', vars: { background: '#abcdef' } },
  // base's primaryTextColor is its own #333333 under darkMode too (D571).
  { label: 'base + darkMode', theme: 'base', vars: { darkMode: true } },
  // dark pins v12's mainBkg #1f2020 (#798), so primaryColor leaves the fills as v12 did.
  { label: 'dark + primaryColor', theme: 'classic-dark', vars: { primaryColor: '#123456' } },
  // default pins canvasBkg, so background leaves the canvas and fills as v12 did (D656).
  { label: 'default + background', theme: 'classic', vars: { background: '#abcdef' } },
  // The trends follow an author's wardleyEvolutionColor (R-THEME-4).
  {
    label: 'default + wardleyEvolutionColor',
    theme: 'classic',
    vars: { wardleyEvolutionColor: '#00ff00' },
  },
  // Shared overrides v12 followed as v13 does.
  { label: 'forest + background', theme: 'forest', vars: { background: '#abcdef' } },
  { label: 'neutral + lineColor', theme: 'neutral', vars: { lineColor: '#ff00ff' } },
];

describe('wardley theme variables against the expected values (#497, D333(b), D335, D426, D540)', () => {
  it("covers v12's twelve wardley keys, each nested under `wardley`, and the flat evolution colour", () => {
    const keys = Object.keys(v12Vars('default').wardley as Block).sort();
    const nested = NAMES.map((n) => VARS[n]!.nested).filter((k) => k !== undefined);
    expect(nested.sort()).toEqual(keys);
    expect(Object.keys(FALLBACK).sort()).toEqual(keys);
    expect(NAMES.filter((n) => VARS[n]!.nested === undefined)).toEqual(['wardleyEvolutionColor']);
    expect(wardley.theme.section).toBe('wardley');
  });

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: every wardley colour is the expected one',
    async (name) => {
      expect(await differing(name)).toEqual([]);
      expect(await v13Wardley(name)).toEqual(v12Wardley(name));
    }
  );

  it.each(UNTHEMED.map((n) => [n]))('%s: draws with the family rules (D333(b))', async (name) => {
    const theme = await v13Theme(name);
    const spec = await loadTheme(name);
    for (const n of STROKES) expect(hex(theme.value(n)), n).toBe(hex(theme.value('lineColor')));
    expect(hex(theme.value('wardleyGridColor'))).toBe('#d3d3d3');
    const fill = spec.dark ? 'mainBkg' : 'background';
    expect(hex(theme.value('wardleyComponentFill'))).toBe(hex(theme.value(fill)));
    expect(hex(theme.value('wardleyEvolutionStroke'))).toBe(spec.dark ? '#ff6b6b' : '#dc3545');
  });

  // D426: anchor labels, stage dividers and the annotation markers and box, v12's literals
  // (`#000`, `#000`, `white`), take the axis and annotation variables. They equal v12's white
  // annotation fill in the light themes but base, and are readable on the dark pages.
  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: the D426 colours are the axis and annotation variables',
    async (name) => {
      const theme = await v13Theme(name);
      const spec = await loadTheme(name);
      const fill = hex(theme.value('wardleyAnnotationFill'));
      const white = !spec.dark && name !== 'base';
      expect(fill === '#ffffff', String(fill)).toBe(white);
      if (spec.dark) {
        expect(hex(theme.value('wardleyAxisTextColor'))).not.toBe('#000000');
        expect(hex(theme.value('wardleyAxisColor'))).not.toBe('#000000');
      }
    }
  );

  const NESTED = {
    axisColor: '#123456',
    gridColor: '#abcdef',
    componentFill: '#fedcba',
    evolutionStroke: '#00ff00',
    annotationFill: '#654321',
  };

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: an author `themeVariables.wardley` object wins key by key, as in v12 (D335)',
    async (name) => {
      const set = NAMES.filter((n) => Object.hasOwn(NESTED, VARS[n]!.nested ?? ''));
      expect(set).toHaveLength(Object.keys(NESTED).length);
      expect(await differing(name, { wardley: NESTED })).toEqual([]);
      const theme = await v13Theme(name, { wardley: NESTED });
      expect(hex(theme.value('wardleyAxisColor'))).toBe('#123456');
      expect(hex(theme.value('wardleyEvolutionStroke'))).toBe('#00ff00');
    }
  );

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: a flat wardley variable wins over the nested key (D540)',
    async (name) => {
      const theme = await v13Theme(name, {
        wardleyAxisColor: '#ff0000',
        wardley: { axisColor: '#00ff00', linkStroke: '#0000ff' },
      });
      expect(hex(theme.value('wardleyAxisColor'))).toBe('#ff0000');
      expect(hex(theme.value('wardleyLinkStroke'))).toBe('#0000ff');
    }
  );

  it.each(OVERRIDES.map((o) => [o.label, o]))(
    '%s: every wardley colour is the expected one under the override',
    async (_label, o) => {
      expect(await differing(o.theme, o.vars)).toEqual([]);
    }
  );
});
