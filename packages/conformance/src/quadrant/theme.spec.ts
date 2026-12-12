/**
 * The 15 quadrant theme variables (#312, spec #289 §Integration) against v12 12.2.0's resolved
 * `getThemeVariables()`, in every built-in theme v12 has (D151: v12 is the oracle). Rules, not
 * literals, derive them (D232), so this also checks `adjust()` against khroma per theme. The one
 * difference is `quadrantPointFill` (D231): v12 resolved it to `hsl(…, NaN%)` and points showed
 * the root `textColor`, which is v13's default.
 */
import { THEME_VARIABLES, createTheme, loadTheme, type ThemeName } from '@mermaid-js/core/theme';
import { DIAGRAM_TABLES } from '../diagram-themes.ts';
import { describe, expect, it } from 'vitest';
import { hex } from '../hex.ts';
import { v12Table, varies, type V12Table, V12_THEME_NAMES } from '../v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: [
    '{"primaryColor":"#336699"}',
    '{"quadrant1Fill":"#ff8888"}',
    '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}',
    '{"primaryTextColor":"#112233","primaryBorderColor":"#445566"}',
    '{"darkMode":true}',
  ],
  themes: {
    'redux-color': {
      quadrantInternalBorderStrokeFill: 'hsl(247.5, 0%, 9.2156862745%)',
      quadrantExternalBorderStrokeFill: 'hsl(247.5, 0%, 9.2156862745%)',
      quadrant1Fill: varies({
        none: '#ECECFE',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ff8888',
      }),
      quadrant2Fill: varies({
        none: '#f1f1ff',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#88ff88',
      }),
      quadrant3Fill: varies({
        none: '#f6f6ff',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#8888ff',
      }),
      quadrant4Fill: varies({
        none: '#fbfbff',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ffff88',
      }),
      quadrant1TextFill: '#28253D',
      quadrant2TextFill: '#232038',
      quadrant3TextFill: '#1e1b33',
      quadrant4TextFill: '#19162e',
      quadrantPointFill: 'hsl(240, 90%, NaN%)',
      quadrantPointTextFill: '#28253D',
      quadrantXAxisTextFill: '#28253D',
      quadrantYAxisTextFill: '#28253D',
      quadrantTitleFill: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
      }),
      primaryTextColor: '#eee',
    },
    redux: {
      quadrantInternalBorderStrokeFill: 'hsl(247.5, 0%, 9.2156862745%)',
      quadrantExternalBorderStrokeFill: 'hsl(247.5, 0%, 9.2156862745%)',
      quadrant1Fill: varies({
        none: '#ECECFE',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ff8888',
      }),
      quadrant2Fill: varies({
        none: '#f1f1ff',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#88ff88',
      }),
      quadrant3Fill: varies({
        none: '#f6f6ff',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#8888ff',
      }),
      quadrant4Fill: varies({
        none: '#fbfbff',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ffff88',
      }),
      quadrant1TextFill: '#28253D',
      quadrant2TextFill: '#232038',
      quadrant3TextFill: '#1e1b33',
      quadrant4TextFill: '#19162e',
      quadrantPointFill: 'hsl(240, 90%, NaN%)',
      quadrantPointTextFill: '#28253D',
      quadrantXAxisTextFill: '#28253D',
      quadrantYAxisTextFill: '#28253D',
      quadrantTitleFill: varies({
        none: '#28253D',
        '{"darkMode":true}': '#eee',
      }),
      primaryTextColor: '#eee',
    },
    'redux-dark': {
      quadrantInternalBorderStrokeFill: '#cccccc',
      quadrantExternalBorderStrokeFill: '#cccccc',
      quadrant1Fill: varies({
        none: '#1f2020',
        '{"primaryColor":"#336699"}': '#336699',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ff8888',
      }),
      quadrant2Fill: varies({
        none: '#242525',
        '{"primaryColor":"#336699"}': '#386b9e',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#88ff88',
      }),
      quadrant3Fill: varies({
        none: '#292a2a',
        '{"primaryColor":"#336699"}': '#3d70a3',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#8888ff',
      }),
      quadrant4Fill: varies({
        none: '#2e2f2f',
        '{"primaryColor":"#336699"}': '#4275a8',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ffff88',
      }),
      quadrant1TextFill: '#e0dfdf',
      quadrant2TextFill: '#dbdada',
      quadrant3TextFill: '#d6d5d5',
      quadrant4TextFill: '#d1d0d0',
      quadrantPointFill: 'hsl(180, 1.5873015873%, NaN%)',
      quadrantPointTextFill: '#e0dfdf',
      quadrantXAxisTextFill: '#e0dfdf',
      quadrantYAxisTextFill: '#e0dfdf',
      quadrantTitleFill: '#e0dfdf',
    },
    'redux-dark-color': {
      quadrantInternalBorderStrokeFill: '#cccccc',
      quadrantExternalBorderStrokeFill: '#cccccc',
      quadrant1Fill: varies({
        none: '#1f2020',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ff8888',
      }),
      quadrant2Fill: varies({
        none: '#242525',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#88ff88',
      }),
      quadrant3Fill: varies({
        none: '#292a2a',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#8888ff',
      }),
      quadrant4Fill: varies({
        none: '#2e2f2f',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ffff88',
      }),
      quadrant1TextFill: '#e0dfdf',
      quadrant2TextFill: '#dbdada',
      quadrant3TextFill: '#d6d5d5',
      quadrant4TextFill: '#d1d0d0',
      quadrantPointFill: 'hsl(180, 1.5873015873%, NaN%)',
      quadrantPointTextFill: '#e0dfdf',
      quadrantXAxisTextFill: '#e0dfdf',
      quadrantYAxisTextFill: '#e0dfdf',
      quadrantTitleFill: '#e0dfdf',
    },
    default: {
      quadrantInternalBorderStrokeFill: 'hsl(240, 60%, 86.2745098039%)',
      quadrantExternalBorderStrokeFill: 'hsl(240, 60%, 86.2745098039%)',
      quadrant1Fill: varies({
        none: '#ECECFF',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ff8888',
      }),
      quadrant2Fill: varies({
        none: '#f1f1ff',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#88ff88',
      }),
      quadrant3Fill: varies({
        none: '#f6f6ff',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#8888ff',
      }),
      quadrant4Fill: varies({
        none: '#fbfbff',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ffff88',
      }),
      quadrant1TextFill: '#131300',
      quadrant2TextFill: '#0e0e00',
      quadrant3TextFill: '#090900',
      quadrant4TextFill: '#040400',
      quadrantPointFill: 'hsl(240, 100%, NaN%)',
      quadrantPointTextFill: '#131300',
      quadrantXAxisTextFill: '#131300',
      quadrantYAxisTextFill: '#131300',
      quadrantTitleFill: '#131300',
    },
    dark: {
      quadrantInternalBorderStrokeFill: '#cccccc',
      quadrantExternalBorderStrokeFill: '#cccccc',
      quadrant1Fill: varies({
        none: '#1f2020',
        '{"primaryColor":"#336699"}': '#336699',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ff8888',
      }),
      quadrant2Fill: varies({
        none: '#242525',
        '{"primaryColor":"#336699"}': '#386b9e',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#88ff88',
      }),
      quadrant3Fill: varies({
        none: '#292a2a',
        '{"primaryColor":"#336699"}': '#3d70a3',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#8888ff',
      }),
      quadrant4Fill: varies({
        none: '#2e2f2f',
        '{"primaryColor":"#336699"}': '#4275a8',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ffff88',
      }),
      quadrant1TextFill: '#e0dfdf',
      quadrant2TextFill: '#dbdada',
      quadrant3TextFill: '#d6d5d5',
      quadrant4TextFill: '#d1d0d0',
      quadrantPointFill: 'hsl(180, 1.5873015873%, NaN%)',
      quadrantPointTextFill: '#e0dfdf',
      quadrantXAxisTextFill: '#e0dfdf',
      quadrantYAxisTextFill: '#e0dfdf',
      quadrantTitleFill: '#e0dfdf',
    },
    forest: {
      quadrantInternalBorderStrokeFill: 'hsl(78.1578947368, 18.4615384615%, 64.5098039216%)',
      quadrantExternalBorderStrokeFill: 'hsl(78.1578947368, 18.4615384615%, 64.5098039216%)',
      quadrant1Fill: varies({
        none: '#cde498',
        '{"primaryColor":"#336699"}': '#336699',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ff8888',
      }),
      quadrant2Fill: varies({
        none: '#d2e99d',
        '{"primaryColor":"#336699"}': '#386b9e',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#88ff88',
      }),
      quadrant3Fill: varies({
        none: '#d7eea2',
        '{"primaryColor":"#336699"}': '#3d70a3',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#8888ff',
      }),
      quadrant4Fill: varies({
        none: '#dcf3a7',
        '{"primaryColor":"#336699"}': '#4275a8',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ffff88',
      }),
      quadrant1TextFill: '#321b67',
      quadrant2TextFill: '#2d1662',
      quadrant3TextFill: '#28115d',
      quadrant4TextFill: '#230c58',
      quadrantPointFill: 'hsl(78.1578947368, 58.4615384615%, NaN%)',
      quadrantPointTextFill: '#321b67',
      quadrantXAxisTextFill: '#321b67',
      quadrantYAxisTextFill: '#321b67',
      quadrantTitleFill: '#321b67',
    },
    neutral: {
      quadrantInternalBorderStrokeFill: 'hsl(0, 0%, 83.3333333333%)',
      quadrantExternalBorderStrokeFill: 'hsl(0, 0%, 83.3333333333%)',
      quadrant1Fill: varies({
        none: '#eee',
        '{"primaryColor":"#336699"}': '#336699',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ff8888',
      }),
      quadrant2Fill: varies({
        none: '#f3f3f3',
        '{"primaryColor":"#336699"}': '#386b9e',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#88ff88',
      }),
      quadrant3Fill: varies({
        none: '#f8f8f8',
        '{"primaryColor":"#336699"}': '#3d70a3',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#8888ff',
      }),
      quadrant4Fill: varies({
        none: '#fdfdfd',
        '{"primaryColor":"#336699"}': '#4275a8',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ffff88',
      }),
      quadrant1TextFill: '#111111',
      quadrant2TextFill: '#0c0c0c',
      quadrant3TextFill: '#070707',
      quadrant4TextFill: '#020202',
      quadrantPointFill: 'hsl(0, 0%, NaN%)',
      quadrantPointTextFill: '#111111',
      quadrantXAxisTextFill: '#111111',
      quadrantYAxisTextFill: '#111111',
      quadrantTitleFill: '#111111',
    },
    base: {
      quadrantInternalBorderStrokeFill: 'hsl(40.5882352941, 60%, 83.3333333333%)',
      quadrantExternalBorderStrokeFill: 'hsl(40.5882352941, 60%, 83.3333333333%)',
      quadrant1Fill: varies({
        none: '#fff4dd',
        '{"primaryColor":"#336699"}': '#336699',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ff8888',
      }),
      quadrant2Fill: varies({
        none: '#fff9e2',
        '{"primaryColor":"#336699"}': '#386b9e',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#88ff88',
      }),
      quadrant3Fill: varies({
        none: '#fffee7',
        '{"primaryColor":"#336699"}': '#3d70a3',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#8888ff',
      }),
      quadrant4Fill: varies({
        none: '#ffffec',
        '{"primaryColor":"#336699"}': '#4275a8',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ffff88',
      }),
      quadrant1TextFill: '#333',
      quadrant2TextFill: '#2e2e2e',
      quadrant3TextFill: '#292929',
      quadrant4TextFill: '#242424',
      quadrantPointFill: 'hsl(40.5882352941, 100%, NaN%)',
      quadrantPointTextFill: '#333',
      quadrantXAxisTextFill: '#333',
      quadrantYAxisTextFill: '#333',
      quadrantTitleFill: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
      }),
      primaryTextColor: '#eee',
    },
    neo: {
      quadrantInternalBorderStrokeFill: 'hsl(0, 0%, 70%)',
      quadrantExternalBorderStrokeFill: 'hsl(0, 0%, 70%)',
      quadrant1Fill: varies({
        none: '#ECECFE',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ff8888',
      }),
      quadrant2Fill: varies({
        none: '#f1f1ff',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#88ff88',
      }),
      quadrant3Fill: varies({
        none: '#f6f6ff',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#8888ff',
      }),
      quadrant4Fill: varies({
        none: '#fbfbff',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ffff88',
      }),
      quadrant1TextFill: '#333',
      quadrant2TextFill: '#2e2e2e',
      quadrant3TextFill: '#292929',
      quadrant4TextFill: '#242424',
      quadrantPointFill: 'hsl(240, 90%, NaN%)',
      quadrantPointTextFill: '#333',
      quadrantXAxisTextFill: '#333',
      quadrantYAxisTextFill: '#333',
      quadrantTitleFill: varies({
        none: '#333',
        '{"darkMode":true}': '#eee',
      }),
      primaryTextColor: '#eee',
    },
    'neo-dark': {
      quadrantInternalBorderStrokeFill: '#cccccc',
      quadrantExternalBorderStrokeFill: '#cccccc',
      quadrant1Fill: varies({
        none: '#1f2020',
        '{"primaryColor":"#336699"}': '#336699',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ff8888',
      }),
      quadrant2Fill: varies({
        none: '#242525',
        '{"primaryColor":"#336699"}': '#386b9e',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#88ff88',
      }),
      quadrant3Fill: varies({
        none: '#292a2a',
        '{"primaryColor":"#336699"}': '#3d70a3',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#8888ff',
      }),
      quadrant4Fill: varies({
        none: '#2e2f2f',
        '{"primaryColor":"#336699"}': '#4275a8',
        '{"quadrant1Fill":"#ff8888","quadrant2Fill":"#88ff88","quadrant3Fill":"#8888ff","quadrant4Fill":"#ffff88"}':
          '#ffff88',
      }),
      quadrant1TextFill: '#e0dfdf',
      quadrant2TextFill: '#dbdada',
      quadrant3TextFill: '#d6d5d5',
      quadrant4TextFill: '#d1d0d0',
      quadrantPointFill: 'hsl(180, 1.5873015873%, NaN%)',
      quadrantPointTextFill: '#e0dfdf',
      quadrantXAxisTextFill: '#e0dfdf',
      quadrantYAxisTextFill: '#e0dfdf',
      quadrantTitleFill: '#e0dfdf',
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

const VARS = DIAGRAM_TABLES.quadrant!.vars;
const QUADRANT = Object.keys(VARS);

describe('quadrant theme variables against v12 12.2.0', () => {
  it("are the 15 v12 names, in the quadrant package's table, not core's (spec #414 T1)", () => {
    expect(QUADRANT).toHaveLength(15);
    for (const n of QUADRANT) {
      expect(n, n).toMatch(/^quadrant/);
      expect(VARS[n]!.kind, n).toBe('color');
      expect(THEME_VARIABLES[n], n).toBeUndefined();
    }
  });

  /**
   * The borders are `primaryBorderColor`, as for every other type (R-THEME-11). Core derives it
   * with its own rules, so where v12's khroma value differs the border does too: v12 → v13, as
   * MIGRATION.md lists them. Every other theme keeps v12's border (the named classic themes pin
   * v12's constructor value, #798).
   */
  const BORDER_CHANGES: Readonly<Record<string, readonly [string, string]>> = {
    base: ['#eeddbb', '#d9cfbc'],
    redux: ['#171717', '#28253d'],
    'redux-color': ['#171717', '#28253d'],
  };

  it.each(V12_THEME_NAMES)('derive as v12 does in %s', async (name) => {
    const old = v12Vars(name);
    const theme = createTheme(await loadTheme(name), {
      diagram: DIAGRAM_TABLES.quadrant,
      cssVariables: false,
    });
    const BORDERS = ['quadrantInternalBorderStrokeFill', 'quadrantExternalBorderStrokeFill'];
    const change = BORDER_CHANGES[name];
    for (const n of BORDERS) {
      expect(theme.value(n), n).toBe(theme.value('primaryBorderColor'));
      expect([hex(old[n]), hex(theme.value(n))], n).toEqual(change ?? [hex(old[n]), hex(old[n])]);
    }
    const differs = QUADRANT.filter((n) => !BORDERS.includes(n)).filter(
      (n) => hex(old[n]) !== hex(theme.value(n))
    );
    expect(differs).toEqual(['quadrantPointFill']);
    // D231: v12's precedence bug left the point fill unusable; points showed the root text colour.
    expect(String(old.quadrantPointFill)).toMatch(/NaN/);
    expect(theme.value('quadrantPointFill')).toBe(theme.value('textColor'));
  });

  it('list a border change only where v12 and v13 differ', () => {
    for (const [name, [was, now]] of Object.entries(BORDER_CHANGES))
      expect(was, name).not.toBe(now);
  });

  const FILLS = ['quadrant1Fill', 'quadrant2Fill', 'quadrant3Fill', 'quadrant4Fill'];
  const userPrimary = async (name: ThemeName): Promise<Record<string, unknown>[]> => {
    const vars = { primaryColor: '#336699' };
    const theme = createTheme(await loadTheme(name), {
      diagram: DIAGRAM_TABLES.quadrant,
      cssVariables: false,
      themeVariables: vars,
    });
    const old = v12Vars(name, vars);
    return [
      ...FILLS.map((n) => ({ [n]: hex(old[n]) })),
      ...FILLS.map((n) => ({ [n]: hex(theme.value(n)) })),
    ];
  };

  it.each([
    'classic-dark',
    'forest',
    'neutral',
    'base',
    'redux',
    'redux-dark',
    'neo',
    'neo-dark',
  ] as const)(
    'follow a user primaryColor in %s as v12 does (#ececfe pinned in redux and neo, D232)',
    async (name) => {
      const both = await userPrimary(name);
      expect(both.slice(4)).toEqual(both.slice(0, 4));
    }
  );

  it.each(V12_THEME_NAMES)(
    'keep fills 2–4 when an author sets quadrant1Fill alone in %s, as v12 does (#1265, D738)',
    async (name) => {
      const vars = { quadrant1Fill: '#ff8888' };
      const old = v12Vars(name, vars);
      const plain = createTheme(await loadTheme(name), {
        diagram: DIAGRAM_TABLES.quadrant,
        cssVariables: false,
      });
      const theme = createTheme(await loadTheme(name), {
        diagram: DIAGRAM_TABLES.quadrant,
        cssVariables: false,
        themeVariables: vars,
      });
      expect(theme.value('quadrant1Fill')).toBe('#ff8888');
      for (const n of FILLS.slice(1)) {
        expect(hex(theme.value(n)), n).toBe(hex(plain.value(n)));
        expect(hex(theme.value(n)), n).toBe(hex(old[n]));
      }
    }
  );

  it.each(V12_THEME_NAMES)('honour explicit quadrant fills in %s, as v12 does', async (name) => {
    const vars = {
      quadrant1Fill: '#ff8888',
      quadrant2Fill: '#88ff88',
      quadrant3Fill: '#8888ff',
      quadrant4Fill: '#ffff88',
    };
    const old = v12Vars(name, vars);
    const theme = createTheme(await loadTheme(name), {
      diagram: DIAGRAM_TABLES.quadrant,
      cssVariables: false,
      themeVariables: vars,
    });
    for (const n of FILLS) expect(hex(theme.value(n)), n).toBe(hex(old[n]));
  });

  it('keep their own fills under a user primaryColor in classic, as v12 does (D656)', async () => {
    const both = await userPrimary('classic');
    // v12 theme-default.js derives them once in its constructor, before the overrides arrive.
    expect(both[0]).toEqual({ quadrant1Fill: '#ececff' });
    expect(both.slice(4)).toEqual(both.slice(0, 4));
  });

  it('keep the text fills under a user primaryTextColor in default, as v12 does (D656), and follow primaryBorderColor, where v12 did not', async () => {
    const vars = { primaryTextColor: '#112233', primaryBorderColor: '#445566' };
    const old = v12Vars('default', vars);
    const theme = createTheme(await loadTheme('classic'), {
      diagram: DIAGRAM_TABLES.quadrant,
      cssVariables: false,
      themeVariables: vars,
    });
    for (const n of ['quadrant1TextFill', 'quadrantTitleFill', 'quadrantPointTextFill']) {
      expect(hex(old[n]), n).toBe('#131300');
      expect(theme.value(n), n).toBe('#131300');
    }
    expect(hex(old.quadrantExternalBorderStrokeFill)).toBe('#c7c7f1');
    expect(theme.value('quadrantExternalBorderStrokeFill')).toBe('#445566');
  });

  // Core behaviour, listed in MIGRATION.md and left to core: v12's redux, redux-color, base and
  // neo switch the text colours to #eee under `darkMode: true`; v13's specs do not.
  it.each(['redux', 'redux-color', 'base', 'neo'] as const)(
    'keep the text colour under darkMode in %s, where v12 switched to #eee',
    async (name) => {
      const vars = { darkMode: true };
      const old = v12Vars(name, vars);
      const theme = createTheme(await loadTheme(name), {
        diagram: DIAGRAM_TABLES.quadrant,
        cssVariables: false,
        themeVariables: vars,
      });
      expect(hex(old.primaryTextColor)).toBe('#eeeeee');
      expect(hex(old.quadrantTitleFill)).toBe('#eeeeee');
      expect(hex(theme.value('quadrantTitleFill'))).not.toBe('#eeeeee');
    }
  );

  it('honour a user quadrantPointFill (D231)', async () => {
    const theme = createTheme(await loadTheme('classic'), {
      diagram: DIAGRAM_TABLES.quadrant,
      cssVariables: false,
      themeVariables: { quadrantPointFill: '#0149ff' },
    });
    expect(theme.value('quadrantPointFill')).toBe('#0149ff');
  });
});
