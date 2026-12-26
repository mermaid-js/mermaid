/**
 * #449: radar's ten theme variables (its own `DiagramPlugin.theme` table, D322, D331) against
 * their expected values, in the eleven themes v12 has too. The values are the expected values
 * (D658): v12 12.2.0's `getThemeVariables()` as printed from v12, with v13's value where a
 * decision made v13 differ: D333(b) (the axes of the six redux and neo themes, which v12 gives
 * no `radar` block, take the theme's own `lineColor`) and D351 (the axes follow an author's
 * `lineColor` in every theme). v12 keeps the variables in a nested `radar` object, and its
 * styles merge the theme's object over theme-default's (`styles.ts:34`); the table has that
 * form. Colours compare as hex, lengths as px numbers, opacities (D221) as numbers.
 */
import { radar } from '@mermaid-js/diagram-radar';
import { createTheme, loadTheme, type Theme, type ThemeName } from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { hex } from '../hex.ts';
import { v12Table, varies, type V12Table, V12_THEME_NAMES } from '../v12-calls.ts';

/**
 * The expected values of the theme variables this spec reads (D658), per theme, each value with
 * no override and the overrides that change it (D654’s form): v12 12.2.0's resolved theme
 * variables (`getConfig().themeVariables`) as printed from v12 (#1613, D863), with v13's value
 * where D333(b) or D351 made v13 differ. The `radar` of a redux or neo theme holds only the keys
 * that are not `default`'s.
 */
const V12_VARS: V12Table = {
  overrides: [
    '{"radar":{"axisColor":"#123456","curveOpacity":0.8,"graticuleColor":"#abcdef","legendFontSize":15,"axisStrokeWidth":3}}',
    '{"lineColor":"#ff00ff"}',
  ],
  themes: {
    default: {
      radar: varies({
        none: {
          axisColor: '#333333',
          axisStrokeWidth: 2,
          axisLabelFontSize: 12,
          curveOpacity: 0.5,
          curveStrokeWidth: 2,
          graticuleColor: '#DEDEDE',
          graticuleStrokeWidth: 1,
          graticuleOpacity: 0.3,
          legendBoxSize: 12,
          legendFontSize: 12,
        },
        '{"radar":{"axisColor":"#123456","curveOpacity":0.8,"graticuleColor":"#abcdef","legendFontSize":15,"axisStrokeWidth":3}}':
          {
            axisColor: '#123456',
            axisStrokeWidth: 3,
            axisLabelFontSize: 12,
            curveOpacity: 0.8,
            curveStrokeWidth: 2,
            graticuleColor: '#abcdef',
            graticuleStrokeWidth: 1,
            graticuleOpacity: 0.3,
            legendBoxSize: 12,
            legendFontSize: 15,
          },
        '{"lineColor":"#ff00ff"}': {
          axisColor: '#ff00ff',
          axisStrokeWidth: 2,
          axisLabelFontSize: 12,
          curveOpacity: 0.5,
          curveStrokeWidth: 2,
          graticuleColor: '#DEDEDE',
          graticuleStrokeWidth: 1,
          graticuleOpacity: 0.3,
          legendBoxSize: 12,
          legendFontSize: 12,
        },
      }),
    },
    'redux-color': {
      radar: varies({
        none: { axisColor: '#000000' },
        '{"radar":{"axisColor":"#123456","curveOpacity":0.8,"graticuleColor":"#abcdef","legendFontSize":15,"axisStrokeWidth":3}}':
          {
            axisColor: '#123456',
            curveOpacity: 0.8,
            graticuleColor: '#abcdef',
            legendFontSize: 15,
            axisStrokeWidth: 3,
          },
        '{"lineColor":"#ff00ff"}': { axisColor: '#ff00ff' },
      }),
    },
    redux: {
      radar: varies({
        none: { axisColor: '#000000' },
        '{"radar":{"axisColor":"#123456","curveOpacity":0.8,"graticuleColor":"#abcdef","legendFontSize":15,"axisStrokeWidth":3}}':
          {
            axisColor: '#123456',
            curveOpacity: 0.8,
            graticuleColor: '#abcdef',
            legendFontSize: 15,
            axisStrokeWidth: 3,
          },
        '{"lineColor":"#ff00ff"}': { axisColor: '#ff00ff' },
      }),
    },
    'redux-dark': {
      radar: varies({
        none: { axisColor: '#cccccc' },
        '{"radar":{"axisColor":"#123456","curveOpacity":0.8,"graticuleColor":"#abcdef","legendFontSize":15,"axisStrokeWidth":3}}':
          {
            axisColor: '#123456',
            curveOpacity: 0.8,
            graticuleColor: '#abcdef',
            legendFontSize: 15,
            axisStrokeWidth: 3,
          },
        '{"lineColor":"#ff00ff"}': { axisColor: '#ff00ff' },
      }),
    },
    'redux-dark-color': {
      radar: varies({
        none: { axisColor: '#cccccc' },
        '{"radar":{"axisColor":"#123456","curveOpacity":0.8,"graticuleColor":"#abcdef","legendFontSize":15,"axisStrokeWidth":3}}':
          {
            axisColor: '#123456',
            curveOpacity: 0.8,
            graticuleColor: '#abcdef',
            legendFontSize: 15,
            axisStrokeWidth: 3,
          },
        '{"lineColor":"#ff00ff"}': { axisColor: '#ff00ff' },
      }),
    },
    dark: {
      radar: varies({
        none: {
          axisColor: 'lightgrey',
          axisStrokeWidth: 2,
          axisLabelFontSize: 12,
          curveOpacity: 0.5,
          curveStrokeWidth: 2,
          graticuleColor: '#DEDEDE',
          graticuleStrokeWidth: 1,
          graticuleOpacity: 0.3,
          legendBoxSize: 12,
          legendFontSize: 12,
        },
        '{"radar":{"axisColor":"#123456","curveOpacity":0.8,"graticuleColor":"#abcdef","legendFontSize":15,"axisStrokeWidth":3}}':
          {
            axisColor: '#123456',
            axisStrokeWidth: 3,
            axisLabelFontSize: 12,
            curveOpacity: 0.8,
            curveStrokeWidth: 2,
            graticuleColor: '#abcdef',
            graticuleStrokeWidth: 1,
            graticuleOpacity: 0.3,
            legendBoxSize: 12,
            legendFontSize: 15,
          },
        '{"lineColor":"#ff00ff"}': {
          axisColor: '#ff00ff',
          axisStrokeWidth: 2,
          axisLabelFontSize: 12,
          curveOpacity: 0.5,
          curveStrokeWidth: 2,
          graticuleColor: '#DEDEDE',
          graticuleStrokeWidth: 1,
          graticuleOpacity: 0.3,
          legendBoxSize: 12,
          legendFontSize: 12,
        },
      }),
    },
    forest: {
      radar: varies({
        none: {
          axisColor: '#000000',
          axisStrokeWidth: 2,
          axisLabelFontSize: 12,
          curveOpacity: 0.5,
          curveStrokeWidth: 2,
          graticuleColor: '#DEDEDE',
          graticuleStrokeWidth: 1,
          graticuleOpacity: 0.3,
          legendBoxSize: 12,
          legendFontSize: 12,
        },
        '{"radar":{"axisColor":"#123456","curveOpacity":0.8,"graticuleColor":"#abcdef","legendFontSize":15,"axisStrokeWidth":3}}':
          {
            axisColor: '#123456',
            axisStrokeWidth: 3,
            axisLabelFontSize: 12,
            curveOpacity: 0.8,
            curveStrokeWidth: 2,
            graticuleColor: '#abcdef',
            graticuleStrokeWidth: 1,
            graticuleOpacity: 0.3,
            legendBoxSize: 12,
            legendFontSize: 15,
          },
        '{"lineColor":"#ff00ff"}': {
          axisColor: '#ff00ff',
          axisStrokeWidth: 2,
          axisLabelFontSize: 12,
          curveOpacity: 0.5,
          curveStrokeWidth: 2,
          graticuleColor: '#DEDEDE',
          graticuleStrokeWidth: 1,
          graticuleOpacity: 0.3,
          legendBoxSize: 12,
          legendFontSize: 12,
        },
      }),
    },
    neutral: {
      radar: varies({
        none: {
          axisColor: '#666',
          axisStrokeWidth: 2,
          axisLabelFontSize: 12,
          curveOpacity: 0.5,
          curveStrokeWidth: 2,
          graticuleColor: '#DEDEDE',
          graticuleStrokeWidth: 1,
          graticuleOpacity: 0.3,
          legendBoxSize: 12,
          legendFontSize: 12,
        },
        '{"radar":{"axisColor":"#123456","curveOpacity":0.8,"graticuleColor":"#abcdef","legendFontSize":15,"axisStrokeWidth":3}}':
          {
            axisColor: '#123456',
            axisStrokeWidth: 3,
            axisLabelFontSize: 12,
            curveOpacity: 0.8,
            curveStrokeWidth: 2,
            graticuleColor: '#abcdef',
            graticuleStrokeWidth: 1,
            graticuleOpacity: 0.3,
            legendBoxSize: 12,
            legendFontSize: 15,
          },
        '{"lineColor":"#ff00ff"}': {
          axisColor: '#ff00ff',
          axisStrokeWidth: 2,
          axisLabelFontSize: 12,
          curveOpacity: 0.5,
          curveStrokeWidth: 2,
          graticuleColor: '#DEDEDE',
          graticuleStrokeWidth: 1,
          graticuleOpacity: 0.3,
          legendBoxSize: 12,
          legendFontSize: 12,
        },
      }),
    },
    base: {
      radar: varies({
        none: {
          axisColor: '#0b0b0b',
          axisStrokeWidth: 2,
          axisLabelFontSize: 12,
          curveOpacity: 0.5,
          curveStrokeWidth: 2,
          graticuleColor: '#DEDEDE',
          graticuleStrokeWidth: 1,
          graticuleOpacity: 0.3,
          legendBoxSize: 12,
          legendFontSize: 12,
        },
        '{"radar":{"axisColor":"#123456","curveOpacity":0.8,"graticuleColor":"#abcdef","legendFontSize":15,"axisStrokeWidth":3}}':
          {
            axisColor: '#123456',
            axisStrokeWidth: 3,
            axisLabelFontSize: 12,
            curveOpacity: 0.8,
            curveStrokeWidth: 2,
            graticuleColor: '#abcdef',
            graticuleStrokeWidth: 1,
            graticuleOpacity: 0.3,
            legendBoxSize: 12,
            legendFontSize: 15,
          },
        '{"lineColor":"#ff00ff"}': {
          axisColor: '#ff00ff',
          axisStrokeWidth: 2,
          axisLabelFontSize: 12,
          curveOpacity: 0.5,
          curveStrokeWidth: 2,
          graticuleColor: '#DEDEDE',
          graticuleStrokeWidth: 1,
          graticuleOpacity: 0.3,
          legendBoxSize: 12,
          legendFontSize: 12,
        },
      }),
    },
    neo: {
      radar: varies({
        none: { axisColor: '#000000' },
        '{"radar":{"axisColor":"#123456","curveOpacity":0.8,"graticuleColor":"#abcdef","legendFontSize":15,"axisStrokeWidth":3}}':
          {
            axisColor: '#123456',
            curveOpacity: 0.8,
            graticuleColor: '#abcdef',
            legendFontSize: 15,
            axisStrokeWidth: 3,
          },
        '{"lineColor":"#ff00ff"}': { axisColor: '#ff00ff' },
      }),
    },
    'neo-dark': {
      radar: varies({
        none: { axisColor: '#cccccc' },
        '{"radar":{"axisColor":"#123456","curveOpacity":0.8,"graticuleColor":"#abcdef","legendFontSize":15,"axisStrokeWidth":3}}':
          {
            axisColor: '#123456',
            curveOpacity: 0.8,
            graticuleColor: '#abcdef',
            legendFontSize: 15,
            axisStrokeWidth: 3,
          },
        '{"lineColor":"#ff00ff"}': { axisColor: '#ff00ff' },
      }),
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

type Block = Readonly<Record<string, unknown>>;

/**
 * A theme's expected radar block: its `radar` over `default`'s, as v12's styles merge them
 * (`styles.ts:34`).
 */
function v12Radar(theme: string, themeVariables?: object): Block {
  const fallback = v12Vars('default').radar as Block;
  const own = v12Vars(theme, themeVariables).radar as Block | undefined;
  return { ...fallback, ...own };
}

const VARS = radar.theme.vars;
/**
 * Flat v13 name → v12's nested `radar` key (the table's `nested`, D335). A var without one maps
 * to `''`, which no v12 key equals, so the coverage test below fails on it.
 */
const NESTED = Object.entries(VARS).map(([name, v]) => [name, v.nested ?? ''] as const);
const isColour = (name: string): boolean => VARS[name]?.kind === 'color';

const v13Theme = async (
  name: ThemeName,
  themeVariables?: Readonly<Record<string, unknown>>
): Promise<Theme> =>
  createTheme(await loadTheme(name), {
    cssVariables: false,
    diagram: radar.theme,
    ...(themeVariables ? { themeVariables } : {}),
  });

const now = (t: Theme, name: string): string | number | undefined =>
  isColour(name) ? hex(t.value(name)) : t.number(name);
const then = (block: Block, key: string, name: string): string | number | undefined =>
  isColour(name) ? hex(block[key]) : Number.parseFloat(String(block[key]));

/** The themes v12 gives no radar block: their axes take the theme's own `lineColor` (D333(b)). */
const UNTHEMED: readonly ThemeName[] = [
  'redux',
  'redux-color',
  'redux-dark',
  'redux-dark-color',
  'neo',
  'neo-dark',
];

/** The variables whose v13 value is not the expected one, in one theme. */
async function differing(
  name: ThemeName,
  themeVariables?: Readonly<Record<string, unknown>>
): Promise<string[]> {
  const old = v12Radar(name, themeVariables);
  const theme = await v13Theme(name, themeVariables);
  return NESTED.filter(([n, key]) => now(theme, n) !== then(old, key, n)).map(([n]) => n);
}

describe('radar theme variables against their expected values (#449, D333(b), D335, D351, D540, D658)', () => {
  it("covers v12's ten radar keys, each a flat radar variable nested under `radar`", () => {
    const keys = Object.keys(v12Vars('default').radar as Block).sort();
    expect(NESTED.map(([, key]) => key).sort()).toEqual(keys);
    expect(radar.theme.section).toBe('radar');
    expect(NESTED.every(([n, key]) => n === `radar${key[0]!.toUpperCase()}${key.slice(1)}`)).toBe(
      true
    );
  });

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: every radar variable is the expected value',
    async (name) => {
      expect(await differing(name)).toEqual([]);
      const old = v12Radar(name);
      const theme = await v13Theme(name);
      expect(Object.fromEntries(NESTED.map(([n]) => [n, now(theme, n)]))).toEqual(
        Object.fromEntries(NESTED.map(([n, key]) => [n, then(old, key, n)]))
      );
    }
  );

  it.each(UNTHEMED.map((n) => [n]))(
    '%s: the axes are the theme’s lineColor (D333(b))',
    async (name) => {
      const theme = await v13Theme(name);
      expect(hex(theme.value('radarAxisColor'))).toBe(hex(theme.value('lineColor')));
    }
  );

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: an author `themeVariables.radar` object wins key by key, as in v12 (D335)',
    async (name) => {
      const nested = {
        axisColor: '#123456',
        curveOpacity: 0.8,
        graticuleColor: '#abcdef',
        legendFontSize: 15,
        axisStrokeWidth: 3,
      };
      expect(await differing(name, { radar: nested })).toEqual([]);
      const theme = await v13Theme(name, { radar: nested });
      expect(hex(theme.value('radarAxisColor'))).toBe('#123456');
      expect(theme.number('radarCurveOpacity')).toBe(0.8);
      expect(theme.number('radarLegendFontSize')).toBe(15);
      // The keys not set keep the theme's values.
      expect(theme.number('radarGraticuleOpacity')).toBe(0.3);
    }
  );

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: a flat radar variable wins over the nested key (D540)',
    async (name) => {
      const theme = await v13Theme(name, {
        radarAxisColor: '#ff0000',
        radarCurveStrokeWidth: 5,
        radar: { axisColor: '#00ff00', curveStrokeWidth: 1, graticuleColor: '#0000ff' },
      });
      expect(hex(theme.value('radarAxisColor'))).toBe('#ff0000');
      expect(theme.number('radarCurveStrokeWidth')).toBe(5);
      expect(hex(theme.value('radarGraticuleColor'))).toBe('#0000ff');
    }
  );

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: the axes follow an author lineColor in every theme (D351)',
    async (name) => {
      expect(await differing(name, { lineColor: '#ff00ff' })).toEqual([]);
      const theme = await v13Theme(name, { lineColor: '#ff00ff' });
      expect(hex(theme.value('radarAxisColor'))).toBe('#ff00ff');
    }
  );
});
