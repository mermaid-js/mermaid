/**
 * Usecase's colours against what v12 12.2.0 computes, in all eleven themes (spec #517 T4, D151:
 * v12 is the oracle; D474, D541). v12 colours usecase with its diagram style sheet
 * (`usecase/styles.ts`): `roleColors` over the theme's variables for the eight role colours, and
 * `[data-color-id]` rules for the palette slots. `V12_USECASE` holds each colour as that very
 * function, `diagram.styles` of 12.2.0's usecase chunk, wrote it in the rule that paints it, with
 * the options v12's `mermaidAPI` gives it (`themeVariables`, `theme`, `look`); printed once from
 * v12 (D863). v13 resolves the same
 * through the plugin's table (`theme/table.ts`) and the renderer's slots (`render/paint.ts`).
 * Colours compare as hex.
 *
 * Every value that differs is in `DIFFERENCES` with the decision that makes it, and the list
 * has to match the differences found exactly: none unlisted, none stale.
 */
import { describe, expect, it } from 'vitest';
import { THEME_NAMES, createTheme, loadTheme, type ThemeName } from '@mermaid-js/core/theme';
import { usecase } from '@mermaid-js/diagram-usecase';
import { usecasePaletteSlots } from '@mermaid-js/diagram-usecase/testing';
import { hex } from '../hex.ts';
import { v12Table, varies, type V12Table } from '../v12-calls.ts';

/**
 * What v12 12.2.0 paints for usecase: role colours, slot rules and the variables read, from its
 * usecase `styles()`, per theme, each value with no override and the overrides that change it
 * (D654’s form); printed once from v12 (#1613, D863).
 */
const V12_USECASE: V12Table<V12Usecase> = {
  overrides: [
    '{"themeVariables":{"usecaseActorBkg":"#123456","usecaseIncludeLine":"#654321"}}',
    '{"themeVariables":{"borderColorArray":["#ff0000","#00ff00"],"bkgColorArray":["#ffeeee"]}}',
    '{"usecase":{"colorScheme":"role"}}',
    '{"usecase":{"colorScheme":"rotate"}}',
  ],
  themes: {
    'redux-color': {
      roles: varies({
        none: {
          usecaseActorBkg: '#f5f3ff',
          usecaseActorBorder: '#a78bfa',
          usecaseBkg: '#f0fdfa',
          usecaseBorder: '#2dd4bf',
          usecaseBoundaryBkg: '#fafafc',
          usecaseBoundaryBorder: '#bdbccc',
          usecaseIncludeLine: '#38bdf8',
          usecaseExtendLine: '#fb923c',
          actorText: '#28253d',
        },
        '{"themeVariables":{"usecaseActorBkg":"#123456","usecaseIncludeLine":"#654321"}}': {
          usecaseActorBkg: '#123456',
          usecaseIncludeLine: '#654321',
        },
      }),
      vars: {
        borderColorArray: [
          '#E879F9',
          '#2DD4BF',
          '#FB923C',
          '#22D3EE',
          '#4ADE80',
          '#A78BFA',
          '#F87171',
          '#FACC15',
          '#818CF8',
          '#A3E635 ',
          '#38BDF8',
          '#FB7185',
        ],
        bkgColorArray: [
          '#FDF4FF',
          '#F0FDFA',
          '#FFF7ED',
          '#ECFEFF',
          '#F0FDF4',
          '#F5F3FF',
          '#FEF2F2',
          '#FEFCE8',
          '#EEF2FF',
          '#F7FEE7',
          '#F0F9FF',
          '#FFF1F2',
        ],
      },
      boundaries: {
        '0': {
          stroke: '#e879f9',
          fill: '#fdf4ff',
        },
        '1': {
          stroke: '#2dd4bf',
          fill: '#f0fdfa',
        },
        '2': {
          stroke: '#fb923c',
          fill: '#fff7ed',
        },
        '3': {
          stroke: '#22d3ee',
          fill: '#ecfeff',
        },
        '4': {
          stroke: '#4ade80',
          fill: '#f0fdf4',
        },
        '5': {
          stroke: '#a78bfa',
          fill: '#f5f3ff',
        },
        '6': {
          stroke: '#f87171',
          fill: '#fef2f2',
        },
        '7': {
          stroke: '#facc15',
          fill: '#fefce8',
        },
        '8': {
          stroke: '#818cf8',
          fill: '#eef2ff',
        },
        '9': {
          stroke: '#a3e635',
          fill: '#f7fee7',
        },
        '10': {
          stroke: '#38bdf8',
          fill: '#f0f9ff',
        },
        '11': {
          stroke: '#fb7185',
          fill: '#fff1f2',
        },
      },
      actors: varies({
        '{"usecase":{"colorScheme":"role"}}': {},
        '{"usecase":{"colorScheme":"rotate"}}': {
          '0': {
            stroke: '#e879f9',
            fill: '#fdf4ff',
          },
          '1': {
            stroke: '#2dd4bf',
            fill: '#f0fdfa',
          },
          '2': {
            stroke: '#fb923c',
            fill: '#fff7ed',
          },
          '3': {
            stroke: '#22d3ee',
            fill: '#ecfeff',
          },
          '4': {
            stroke: '#4ade80',
            fill: '#f0fdf4',
          },
          '5': {
            stroke: '#a78bfa',
            fill: '#f5f3ff',
          },
          '6': {
            stroke: '#f87171',
            fill: '#fef2f2',
          },
          '7': {
            stroke: '#facc15',
            fill: '#fefce8',
          },
          '8': {
            stroke: '#818cf8',
            fill: '#eef2ff',
          },
          '9': {
            stroke: '#a3e635',
            fill: '#f7fee7',
          },
          '10': {
            stroke: '#38bdf8',
            fill: '#f0f9ff',
          },
          '11': {
            stroke: '#fb7185',
            fill: '#fff1f2',
          },
        },
      }),
      bodies: varies({
        '{"usecase":{"colorScheme":"role"}}': {},
        '{"usecase":{"colorScheme":"rotate"}}': {
          '0': {
            stroke: '#e879f9',
            fill: '#fdf4ff',
          },
          '1': {
            stroke: '#2dd4bf',
            fill: '#f0fdfa',
          },
          '2': {
            stroke: '#fb923c',
            fill: '#fff7ed',
          },
          '3': {
            stroke: '#22d3ee',
            fill: '#ecfeff',
          },
          '4': {
            stroke: '#4ade80',
            fill: '#f0fdf4',
          },
          '5': {
            stroke: '#a78bfa',
            fill: '#f5f3ff',
          },
          '6': {
            stroke: '#f87171',
            fill: '#fef2f2',
          },
          '7': {
            stroke: '#facc15',
            fill: '#fefce8',
          },
          '8': {
            stroke: '#818cf8',
            fill: '#eef2ff',
          },
          '9': {
            stroke: '#a3e635',
            fill: '#f7fee7',
          },
          '10': {
            stroke: '#38bdf8',
            fill: '#f0f9ff',
          },
          '11': {
            stroke: '#fb7185',
            fill: '#fff1f2',
          },
        },
      }),
    },
    redux: {
      roles: {
        usecaseActorBkg: '#ffffff',
        usecaseActorBorder: '#28253d',
        usecaseBkg: '#ffffff',
        usecaseBorder: '#28253d',
        usecaseBoundaryBkg: '#f9f9fb',
        usecaseBoundaryBorder: '#bdbccc',
        usecaseIncludeLine: '#000000',
        usecaseExtendLine: '#000000',
        actorText: '#28253d',
      },
      boundaries: {},
    },
    'redux-dark': {
      roles: {
        usecaseActorBkg: '#111113',
        usecaseActorBorder: '#ffffff',
        usecaseBkg: '#111113',
        usecaseBorder: '#ffffff',
        usecaseBoundaryBkg: '#1e1a2e',
        usecaseBoundaryBorder: '#bdbccc',
        usecaseIncludeLine: '#cccccc',
        usecaseExtendLine: '#cccccc',
        actorText: '#e0dfdf',
      },
      boundaries: {},
    },
    'redux-dark-color': {
      roles: {
        usecaseActorBkg: '#111113',
        usecaseActorBorder: '#a78bfa',
        usecaseBkg: '#111113',
        usecaseBorder: '#2dd4bf',
        usecaseBoundaryBkg: '#1e1a2e',
        usecaseBoundaryBorder: '#bdbccc',
        usecaseIncludeLine: '#38bdf8',
        usecaseExtendLine: '#fb923c',
        actorText: '#e0dfdf',
      },
      boundaries: {
        '0': {
          stroke: '#e879f9',
          fill: undefined,
        },
        '1': {
          stroke: '#2dd4bf',
          fill: undefined,
        },
        '2': {
          stroke: '#fb923c',
          fill: undefined,
        },
        '3': {
          stroke: '#22d3ee',
          fill: undefined,
        },
        '4': {
          stroke: '#4ade80',
          fill: undefined,
        },
        '5': {
          stroke: '#a78bfa',
          fill: undefined,
        },
        '6': {
          stroke: '#f87171',
          fill: undefined,
        },
        '7': {
          stroke: '#facc15',
          fill: undefined,
        },
        '8': {
          stroke: '#818cf8',
          fill: undefined,
        },
        '9': {
          stroke: '#a3e635',
          fill: undefined,
        },
        '10': {
          stroke: '#38bdf8',
          fill: undefined,
        },
        '11': {
          stroke: '#fb7185',
          fill: undefined,
        },
      },
      actors: varies({
        '{"usecase":{"colorScheme":"role"}}': {},
        '{"usecase":{"colorScheme":"rotate"}}': {
          '0': {
            stroke: '#e879f9',
            fill: undefined,
          },
          '1': {
            stroke: '#2dd4bf',
            fill: undefined,
          },
          '2': {
            stroke: '#fb923c',
            fill: undefined,
          },
          '3': {
            stroke: '#22d3ee',
            fill: undefined,
          },
          '4': {
            stroke: '#4ade80',
            fill: undefined,
          },
          '5': {
            stroke: '#a78bfa',
            fill: undefined,
          },
          '6': {
            stroke: '#f87171',
            fill: undefined,
          },
          '7': {
            stroke: '#facc15',
            fill: undefined,
          },
          '8': {
            stroke: '#818cf8',
            fill: undefined,
          },
          '9': {
            stroke: '#a3e635',
            fill: undefined,
          },
          '10': {
            stroke: '#38bdf8',
            fill: undefined,
          },
          '11': {
            stroke: '#fb7185',
            fill: undefined,
          },
        },
      }),
      bodies: varies({
        '{"usecase":{"colorScheme":"role"}}': {},
        '{"usecase":{"colorScheme":"rotate"}}': {
          '0': {
            stroke: '#e879f9',
            fill: undefined,
          },
          '1': {
            stroke: '#2dd4bf',
            fill: undefined,
          },
          '2': {
            stroke: '#fb923c',
            fill: undefined,
          },
          '3': {
            stroke: '#22d3ee',
            fill: undefined,
          },
          '4': {
            stroke: '#4ade80',
            fill: undefined,
          },
          '5': {
            stroke: '#a78bfa',
            fill: undefined,
          },
          '6': {
            stroke: '#f87171',
            fill: undefined,
          },
          '7': {
            stroke: '#facc15',
            fill: undefined,
          },
          '8': {
            stroke: '#818cf8',
            fill: undefined,
          },
          '9': {
            stroke: '#a3e635',
            fill: undefined,
          },
          '10': {
            stroke: '#38bdf8',
            fill: undefined,
          },
          '11': {
            stroke: '#fb7185',
            fill: undefined,
          },
        },
      }),
    },
    default: {
      roles: varies({
        none: {
          usecaseActorBkg: '#ececff',
          usecaseActorBorder: '#9370db',
          usecaseBkg: '#ececff',
          usecaseBorder: '#9370db',
          usecaseBoundaryBkg: '#ffffde',
          usecaseBoundaryBorder: '#aaaa33',
          usecaseIncludeLine: '#333333',
          usecaseExtendLine: '#333333',
          actorText: '#000000',
        },
        '{"themeVariables":{"usecaseActorBkg":"#123456","usecaseIncludeLine":"#654321"}}': {
          usecaseActorBkg: '#123456',
          usecaseIncludeLine: '#654321',
        },
        '{"themeVariables":{"borderColorArray":["#ff0000","#00ff00"],"bkgColorArray":["#ffeeee"]}}':
          {
            usecaseBorder: '#9370db',
          },
      }),
      vars: {
        nodeBorder: '#9370DB',
      },
      boundaries: {},
    },
    dark: {
      roles: {
        usecaseActorBkg: '#1f2020',
        usecaseActorBorder: '#cccccc',
        usecaseBkg: '#1f2020',
        usecaseBorder: '#cccccc',
        usecaseBoundaryBkg: '#474949',
        usecaseBoundaryBorder: '#ffffff40',
        usecaseIncludeLine: '#d3d3d3',
        usecaseExtendLine: '#d3d3d3',
        actorText: '#d3d3d3',
      },
      boundaries: {},
    },
    forest: {
      roles: {
        usecaseActorBkg: '#cde498',
        usecaseActorBorder: '#a6cf47',
        usecaseBkg: '#cde498',
        usecaseBorder: '#13540c',
        usecaseBoundaryBkg: '#cdffb2',
        usecaseBoundaryBorder: '#6eaa49',
        usecaseIncludeLine: '#000000',
        usecaseExtendLine: '#000000',
        actorText: '#000000',
      },
      boundaries: {},
    },
    neutral: {
      roles: {
        usecaseActorBkg: '#eeeeee',
        usecaseActorBorder: '#d4d4d4',
        usecaseBkg: '#eeeeee',
        usecaseBorder: '#999999',
        usecaseBoundaryBkg: '#fcfcfc',
        usecaseBoundaryBorder: '#707070',
        usecaseIncludeLine: '#666666',
        usecaseExtendLine: '#666666',
        actorText: '#333333',
      },
      boundaries: {},
    },
    base: {
      roles: {
        usecaseActorBkg: '#fff4dd',
        usecaseActorBorder: '#eeddbb',
        usecaseBkg: '#fff4dd',
        usecaseBorder: '#eeddbb',
        usecaseBoundaryBkg: '#f6f9ff',
        usecaseBoundaryBorder: '#cfdbf3',
        usecaseIncludeLine: '#0b0b0b',
        usecaseExtendLine: '#0b0b0b',
        actorText: '#333333',
      },
      boundaries: {},
    },
    neo: {
      roles: {
        usecaseActorBkg: '#ffffff',
        usecaseActorBorder: '#b3b3b3',
        usecaseBkg: '#ffffff',
        usecaseBorder: '#000000',
        usecaseBoundaryBkg: '#ffffff',
        usecaseBoundaryBorder: '#e6e6e6',
        usecaseIncludeLine: '#000000',
        usecaseExtendLine: '#000000',
        actorText: '#333333',
      },
      boundaries: {},
    },
    'neo-dark': {
      roles: varies({
        none: {
          usecaseActorBkg: '#2a2020',
          usecaseActorBorder: '#cccccc',
          usecaseBkg: '#2a2020',
          usecaseBorder: '#cccccc',
          usecaseBoundaryBkg: '#201f1f',
          usecaseBoundaryBorder: '#060606',
          usecaseIncludeLine: '#cccccc',
          usecaseExtendLine: '#cccccc',
          actorText: '#e0dfdf',
        },
        '{"themeVariables":{"usecaseActorBkg":"#123456","usecaseIncludeLine":"#654321"}}': {
          usecaseActorBkg: '#123456',
          usecaseIncludeLine: '#654321',
        },
      }),
      boundaries: {},
    },
  },
};

/** A palette slot's border and fill. */
interface Slot {
  stroke?: string;
  fill?: string;
}

/**
 * What v12 paints for usecase under a theme (and a config): the eight role colours and the
 * actor name ink, read back from the rules of its style sheet that use them; the variables
 * read; and the `[data-color-id="color-<slot>"]` rules of boundaries, actors and use cases.
 */
interface V12Usecase {
  readonly roles: Record<string, string | undefined>;
  readonly vars: Record<string, unknown>;
  readonly boundaries: Record<string, Slot>;
  readonly actors: Record<string, Slot>;
  readonly bodies: Record<string, Slot>;
}

const v12Usecase = v12Table('v12Usecase', V12_USECASE);

const ROLES = [
  'usecaseActorBkg',
  'usecaseActorBorder',
  'usecaseBkg',
  'usecaseBorder',
  'usecaseBoundaryBkg',
  'usecaseBoundaryBorder',
  'usecaseIncludeLine',
  'usecaseExtendLine',
] as const;

async function v13Theme(name: string, themeVariables?: Readonly<Record<string, unknown>>) {
  return createTheme(await loadTheme(name as ThemeName), {
    diagram: usecase.theme,
    cssVariables: false,
    ...(themeVariables ? { themeVariables } : {}),
  });
}

/** What v13 paints for the same, read as v12's above. */
async function v13Roles(
  name: string,
  themeVariables?: Readonly<Record<string, unknown>>
): Promise<Record<string, string | undefined>> {
  const theme = await v13Theme(name, themeVariables);
  const out: Record<string, string | undefined> = {};
  for (const r of ROLES) out[r] = hex(theme.value(r));
  // v13 draws actor names in `primaryTextColor` (`actorTextColor` is sequence's row).
  out.actorText = hex(theme.value('primaryTextColor'));
  return out;
}

const D474_GREYS =
  'D474, D541: redux-color’s boundary fill #FAFAFC is no palette slot and no trait separates the theme from redux, so the table keeps v12’s fallback clusterBkg (#F9F9FB); the theme never paints it (each boundary takes its palette slot). Its border and redux-dark-color’s equal clusterBorder';
const ACTOR_TEXT =
  'actor names in primaryTextColor: v12’s actorTextColor is sequence’s row (a row two types read belongs in core); for the maintainer';

const BASE_BORDER =
  'core: the fallback (actorBorder, nodeBorder, clusterBorder) is v13 base’s border step, which v12 derived with a saturation change the derivation DSL has none of (MIGRATION “base”)';
const NEO_DARK_CLUSTER =
  'core, D183: the fallback clusterBorder is derived with the dark rules in neo-dark; v12 never set darkMode';

// D907: default and dark were replaced in v13
const V12_THEMES = THEME_NAMES.filter((n) => n !== 'default' && n !== 'dark');

/** `theme/key` → the decision that makes v13 draw it differently from v12. */
const DIFFERENCES: Readonly<Record<string, string>> = {
  'base/usecaseActorBorder': BASE_BORDER,
  'base/usecaseBorder': BASE_BORDER,
  'base/usecaseBoundaryBorder': BASE_BORDER,
  'neo-dark/usecaseBoundaryBorder': NEO_DARK_CLUSTER,
  'redux-color/usecaseBoundaryBkg': D474_GREYS,
  'forest/actorText': ACTOR_TEXT,
  'neutral/actorText': ACTOR_TEXT,
};

describe('usecase role colours against v12 12.2.0 (spec #517 T4, D474)', () => {
  it('differs from what v12 computes only where DIFFERENCES says so, in all v12-compatible themes', async () => {
    const found: string[] = [];
    const detail: string[] = [];
    for (const name of V12_THEMES) {
      const old = v12Usecase(name).roles;
      const now = await v13Roles(name);
      for (const key of Object.keys(old)) {
        expect(old[key], `${name}/${key}`).toBeDefined();
        if (now[key] === old[key]) continue;
        found.push(`${name}/${key}`);
        if (!(`${name}/${key}` in DIFFERENCES))
          detail.push(`${name}/${key}: ${now[key]} vs ${old[key]}`);
      }
    }
    expect(detail).toEqual([]);
    expect(found.sort()).toEqual(Object.keys(DIFFERENCES).sort());
  });

  it('reads redux-color’s six hued values from its palettes, and redux-dark-color’s borders and lines', async () => {
    const { vars } = v12Usecase('redux-color');
    const border = (vars.borderColorArray as string[]).map(hex);
    const bkg = (vars.bkgColorArray as string[]).map(hex);
    expect(await v13Roles('redux-color')).toMatchObject({
      usecaseActorBorder: border[5],
      usecaseActorBkg: bkg[5],
      usecaseBorder: border[1],
      usecaseBkg: bkg[1],
      usecaseIncludeLine: border[10],
      usecaseExtendLine: border[2],
    });
    const dark = await v13Roles('redux-dark-color');
    const theme = await v13Theme('redux-dark-color');
    expect(theme.palette('bkgColorArray')).toEqual([]);
    expect(dark.usecaseActorBkg).toBe(hex(theme.value('actorBkg')));
    expect(dark.usecaseBkg).toBe(hex(theme.value('mainBkg')));
  });

  it('lets an author’s role colour win, as in v12', async () => {
    for (const name of ['default', 'redux-color', 'neo-dark']) {
      const author = { usecaseActorBkg: '#123456', usecaseIncludeLine: '#654321' };
      const old = v12Usecase(name, { themeVariables: author }).roles;
      const now = await v13Roles(name, author);
      expect([now.usecaseActorBkg, now.usecaseIncludeLine], name).toEqual(['#123456', '#654321']);
      expect([old.usecaseActorBkg, old.usecaseIncludeLine], name).toEqual(['#123456', '#654321']);
    }
  });

  it('follows an author’s palette in any theme, where v12 kept the theme’s (D474)', async () => {
    const author = { borderColorArray: ['#ff0000', '#00ff00'], bkgColorArray: ['#ffeeee'] };
    // D907: default now carries a palette, so test a palette-less classic theme (forest).
    const now = await v13Roles('forest', author);
    // Slot 1 is past a one-colour bkgColorArray's end: `currentColor` (the contract's rule).
    expect(now.usecaseBorder).toBe('#00ff00');
    expect(now.usecaseBkg).toBeUndefined();
    const old = v12Usecase('default', { themeVariables: author }).roles;
    expect(old.usecaseBorder).toBe(hex(v12Usecase('default').vars.nodeBorder));
  });
});

describe('usecase palette slots against v12 12.2.0 (theming.md, v12 styles.ts:75-187)', () => {
  it.each([['redux-color'], ['redux-dark-color']])(
    '%s: each boundary takes its slot under role and rotate; actors and use cases only under rotate',
    async (name) => {
      const theme = await v13Theme(name);
      const slots = usecasePaletteSlots(theme);
      const n = theme.palette('borderColorArray').length;
      expect(n).toBe(12);
      const now = (i: number) => {
        const s = slots(i)!;
        return { stroke: hex(s.stroke), fill: hex(s.fill) };
      };
      for (const scheme of ['role', 'rotate'] as const) {
        const { boundaries, actors, bodies } = v12Usecase(name, {
          usecase: { colorScheme: scheme },
        });
        const size = (rules: Record<string, Slot>) => Object.keys(rules).length;
        expect(size(boundaries), scheme).toBe(n);
        expect([size(actors), size(bodies)], scheme).toEqual(scheme === 'rotate' ? [n, n] : [0, 0]);
        for (let i = 0; i < n; i++) {
          // Where v12's slot rule sets no fill (an empty bkgColorArray), the role fill stays.
          expect(now(i), `${scheme} ${i}`).toEqual(boundaries[i]);
          if (scheme === 'rotate') {
            expect(now(i), `${scheme} actor ${i}`).toEqual(actors[i]);
            expect(now(i), `${scheme} use case ${i}`).toEqual(bodies[i]);
          }
        }
        // The slot wraps at the palette's length, as v12's `colorIndex % length`.
        expect(slots(n + 1)!.id).toBe('color-1');
      }
    }
  );

  it('stamps no slot without a palette, as v12 in the non-palette v12 themes (D907)', async () => {
    for (const name of V12_THEMES.filter((t) => !t.endsWith('-color'))) {
      expect(usecasePaletteSlots(await v13Theme(name))(0), name).toBeUndefined();
      expect(Object.keys(v12Usecase(name).boundaries), name).toHaveLength(0);
    }
  });
});
