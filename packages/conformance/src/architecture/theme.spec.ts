/**
 * #618: architecture's five theme variables (its own `DiagramPlugin.theme` table, D322, D331)
 * against their expected values, in the eleven themes v12 has too. The values are the expected
 * values (D658): v12 12.2.0's `getThemeVariables()` as printed from v12, with v13's value where
 * a decision made v13 differ: D541 (`base` takes the family rule, edges in `lineColor` and
 * group borders in `calloutBorder`, where v12's `base` pinned `#777` edges and `#000` borders
 * that no trait separates from `default`) and D332 (an author's `primaryBorderColor` recolours
 * the group borders, where v12's kept the constructor's colour; MIGRATION.md, "Architecture
 * diagram"). v12 kept the variables flat (`archEdgeColor`, `archEdgeArrowColor`,
 * `archEdgeWidth`, `archGroupBorderColor`, `archGroupBorderWidth`,
 * `architectureTypes.ts:185-191`) and `architectureStyles.ts` read them as they were. Colours
 * compare as hex, lengths as px numbers (v12's `3` has no unit; `2px` has).
 */
import { architecture } from '@mermaid-js/diagram-architecture';
import { createTheme, loadTheme, type Theme, type ThemeName } from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { hex } from '../hex.ts';
import { v12Table, varies, type V12Table, V12_THEME_NAMES } from '../v12-calls.ts';

/**
 * The expected values of the theme variables this spec reads (D658), per theme, each value with
 * no override and the overrides that change it (D654’s form): v12 12.2.0's resolved theme
 * variables (`getConfig().themeVariables`) as printed from v12 (#1613, D863), with v13's value
 * where D541 or D332 made v13 differ.
 */
const V12_VARS: V12Table = {
  overrides: [
    '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}',
    '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}',
  ],
  themes: {
    default: {
      archEdgeColor: varies({
        none: '#333333',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#123456',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeArrowColor: varies({
        none: '#333333',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#abcdef',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeWidth: varies({
        none: '3',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '5',
      }),
      archGroupBorderColor: varies({
        none: 'hsl(240, 60%, 86.2745098039%)',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#fedcba',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#00ff00',
      }),
      archGroupBorderWidth: varies({
        none: '2px',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '4px',
      }),
    },
    'redux-color': {
      archEdgeArrowColor: varies({
        none: '#000000',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#abcdef',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeColor: varies({
        none: '#000000',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#123456',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeWidth: varies({
        none: '3',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '5',
      }),
      archGroupBorderColor: varies({
        none: 'hsl(247.5, 0%, 9.2156862745%)',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#fedcba',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#00ff00',
      }),
      archGroupBorderWidth: varies({
        none: '2px',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '4px',
      }),
    },
    redux: {
      archEdgeArrowColor: varies({
        none: '#000000',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#abcdef',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeColor: varies({
        none: '#000000',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#123456',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeWidth: varies({
        none: '3',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '5',
      }),
      archGroupBorderColor: varies({
        none: 'hsl(247.5, 0%, 9.2156862745%)',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#fedcba',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#00ff00',
      }),
      archGroupBorderWidth: varies({
        none: '2px',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '4px',
      }),
    },
    'redux-dark': {
      archEdgeArrowColor: varies({
        none: '#cccccc',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#abcdef',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeColor: varies({
        none: '#cccccc',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#123456',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeWidth: varies({
        none: '3',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '5',
      }),
      archGroupBorderColor: varies({
        none: '#cccccc',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#fedcba',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#00ff00',
      }),
      archGroupBorderWidth: varies({
        none: '2px',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '4px',
      }),
    },
    'redux-dark-color': {
      archEdgeArrowColor: varies({
        none: '#cccccc',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#abcdef',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeColor: varies({
        none: '#cccccc',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#123456',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeWidth: varies({
        none: '3',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '5',
      }),
      archGroupBorderColor: varies({
        none: '#cccccc',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#fedcba',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#00ff00',
      }),
      archGroupBorderWidth: varies({
        none: '2px',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '4px',
      }),
    },
    dark: {
      archEdgeArrowColor: varies({
        none: 'lightgrey',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#abcdef',
      }),
      archEdgeColor: varies({
        none: 'lightgrey',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#123456',
      }),
      archEdgeWidth: varies({
        none: '3',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '5',
      }),
      archGroupBorderColor: varies({
        none: '#cccccc',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#fedcba',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#00ff00',
      }),
      archGroupBorderWidth: varies({
        none: '2px',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '4px',
      }),
    },
    forest: {
      archEdgeArrowColor: varies({
        none: '#000000',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#abcdef',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeColor: varies({
        none: '#000000',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#123456',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeWidth: varies({
        none: '3',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '5',
      }),
      archGroupBorderColor: varies({
        none: 'hsl(78.1578947368, 18.4615384615%, 64.5098039216%)',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#fedcba',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#00ff00',
      }),
      archGroupBorderWidth: varies({
        none: '2px',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '4px',
      }),
    },
    neutral: {
      archEdgeArrowColor: varies({
        none: '#666',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#abcdef',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeColor: varies({
        none: '#666',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#123456',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeWidth: varies({
        none: '3',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '5',
      }),
      archGroupBorderColor: varies({
        none: 'hsl(0, 0%, 83.3333333333%)',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#fedcba',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#00ff00',
      }),
      archGroupBorderWidth: varies({
        none: '2px',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '4px',
      }),
    },
    base: {
      archEdgeArrowColor: varies({
        none: '#0b0b0b',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#abcdef',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeColor: varies({
        none: '#0b0b0b',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#123456',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeWidth: varies({
        none: '3',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '5',
      }),
      archGroupBorderColor: varies({
        none: '#d9cfbc',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#fedcba',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#00ff00',
      }),
      archGroupBorderWidth: varies({
        none: '2px',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '4px',
      }),
    },
    neo: {
      archEdgeArrowColor: varies({
        none: '#000000',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#abcdef',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeColor: varies({
        none: '#000000',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#123456',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeWidth: varies({
        none: '3',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '5',
      }),
      archGroupBorderColor: varies({
        none: 'hsl(0, 0%, 70%)',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#fedcba',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#00ff00',
      }),
      archGroupBorderWidth: varies({
        none: '2px',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '4px',
      }),
    },
    'neo-dark': {
      archEdgeArrowColor: varies({
        none: '#cccccc',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#abcdef',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeColor: varies({
        none: '#cccccc',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#123456',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#ff00ff',
      }),
      archEdgeWidth: varies({
        none: '3',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '5',
      }),
      archGroupBorderColor: varies({
        none: '#cccccc',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '#fedcba',
        '{"lineColor":"#ff00ff","primaryBorderColor":"#00ff00"}': '#00ff00',
      }),
      archGroupBorderWidth: varies({
        none: '2px',
        '{"archEdgeColor":"#123456","archEdgeArrowColor":"#abcdef","archEdgeWidth":"5","archGroupBorderColor":"#fedcba","archGroupBorderWidth":"4px"}':
          '4px',
      }),
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

const VARS = architecture.theme.vars;
const NAMES = Object.keys(VARS).sort();
const isColour = (name: string): boolean => VARS[name]?.kind === 'color';

const v13Theme = async (
  name: ThemeName,
  themeVariables?: Readonly<Record<string, unknown>>
): Promise<Theme> =>
  createTheme(await loadTheme(name), {
    cssVariables: false,
    diagram: architecture.theme,
    ...(themeVariables ? { themeVariables } : {}),
  });

const now = (t: Theme, name: string): string | number | undefined =>
  isColour(name) ? hex(t.value(name)) : t.number(name);
const then = (
  vars: Readonly<Record<string, unknown>>,
  name: string
): string | number | undefined =>
  isColour(name) ? hex(vars[name]) : Number.parseFloat(String(vars[name]));

/** The variables whose v13 value is not the expected one, in one theme. */
async function differing(
  name: ThemeName,
  themeVariables?: Readonly<Record<string, unknown>>
): Promise<string[]> {
  const old = v12Vars(name, themeVariables);
  const theme = await v13Theme(name, themeVariables);
  return NAMES.filter((n) => now(theme, n) !== then(old, n));
}

describe('architecture theme variables against their expected values (#618, D541)', () => {
  it("covers v12's five arch* variables, flat, with no section", () => {
    const keys = Object.keys(v12Vars('default'))
      .filter((k) => k.startsWith('arch'))
      .sort();
    expect(NAMES).toEqual(keys);
    expect(architecture.theme.section).toBeUndefined();
  });

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: every architecture variable is the expected value',
    async (name) => {
      expect(await differing(name)).toEqual([]);
    }
  );

  it('base: edges are lineColor and group borders calloutBorder, the family rule (D541)', async () => {
    const theme = await v13Theme('base');
    expect(hex(theme.value('archEdgeColor'))).toBe(hex(theme.value('lineColor')));
    expect(hex(theme.value('archEdgeArrowColor'))).toBe(hex(theme.value('lineColor')));
    expect(hex(theme.value('archGroupBorderColor'))).toBe(hex(theme.value('calloutBorder')));
  });

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: an author’s arch* variables win, as in v12',
    async (name) => {
      const own = {
        archEdgeColor: '#123456',
        archEdgeArrowColor: '#abcdef',
        archEdgeWidth: '5',
        archGroupBorderColor: '#fedcba',
        archGroupBorderWidth: '4px',
      };
      expect(await differing(name, own)).toEqual([]);
      const theme = await v13Theme(name, own);
      expect(hex(theme.value('archEdgeColor'))).toBe('#123456');
      expect(theme.number('archEdgeWidth')).toBe(5);
      expect(theme.number('archGroupBorderWidth')).toBe(4);
    }
  );

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: author lineColor and primaryBorderColor',
    async (name) => {
      const author = { lineColor: '#ff00ff', primaryBorderColor: '#00ff00' };
      expect(await differing(name, author)).toEqual([]);
      const old = v12Vars(name, author);
      const theme = await v13Theme(name, author);
      // The edges follow an author lineColor in every theme but classic-dark, which keeps its
      // lightgrey (defaultLinkColor, D656); base takes the rule too (D541).
      const edge = name === 'classic-dark' ? '#d3d3d3' : '#ff00ff';
      expect(hex(old.archEdgeColor)).toBe(edge);
      expect(hex(theme.value('archEdgeColor'))).toBe(edge);
      expect(hex(theme.value('archEdgeArrowColor'))).toBe(edge);
      // The borders follow an author primaryBorderColor (calloutBorder, D332; MIGRATION.md,
      // "Architecture diagram").
      expect(hex(old.archGroupBorderColor)).toBe('#00ff00');
      expect(hex(theme.value('archGroupBorderColor'))).toBe('#00ff00');
    }
  );

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: overriding archEdgeColor alone recolours archEdgeArrowColor; explicit archEdgeArrowColor wins (D813)',
    async (name) => {
      const inherited = await v13Theme(name, { archEdgeColor: '#ff0000' });
      expect(hex(inherited.value('archEdgeColor'))).toBe('#ff0000');
      expect(hex(inherited.value('archEdgeArrowColor'))).toBe('#ff0000');

      const explicit = await v13Theme(name, {
        archEdgeColor: '#ff0000',
        archEdgeArrowColor: '#00aa00',
      });
      expect(hex(explicit.value('archEdgeColor'))).toBe('#ff0000');
      expect(hex(explicit.value('archEdgeArrowColor'))).toBe('#00aa00');
    }
  );
});
