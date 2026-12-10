/**
 * #827 (spec #975 T2, D638): state's text and composite-title inks in the five classic themes
 * against v12 12.2.0's resolved `stateLabelColor` (D151: v12 is the oracle), which v12 drew both
 * with: at the theme values, with `primaryTextColor` set to a light and a dark probe, and with
 * `stateLabelColor` itself set. The other v12 state colours in #827 (start dot, transitions,
 * outlines, arrowheads) stay on shared variables by D639.
 *
 * `DIFFERENCES` lists where v13 differs on purpose, and has to match exactly. v12's `default`
 * fixes `stateLabelColor` when the theme is built, before an author's `primaryTextColor` is
 * applied, so there the override never reaches state text; the other four classic themes follow
 * it, and v13 follows it in all five (D638).
 */
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import type { ThemeName } from '@mermaid-js/core/theme';
import { state } from '@mermaid-js/diagram-state';
import { describe, expect, it } from 'vitest';
import { hex } from '../hex.ts';
import { v12Table, varies, type V12Table } from '../v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: [
    '{"primaryTextColor":"#ffd966"}',
    '{"primaryTextColor":"#2a4d69"}',
    '{"stateLabelColor":"#7f3fbf"}',
  ],
  themes: {
    default: {
      stateLabelColor: varies({
        none: '#131300',
        '{"stateLabelColor":"#7f3fbf"}': '#7f3fbf',
      }),
    },
    dark: {
      stateLabelColor: varies({
        none: '#e0dfdf',
        '{"primaryTextColor":"#ffd966"}': '#ffd966',
        '{"primaryTextColor":"#2a4d69"}': '#2a4d69',
        '{"stateLabelColor":"#7f3fbf"}': '#7f3fbf',
      }),
    },
    forest: {
      stateLabelColor: varies({
        none: '#321b67',
        '{"primaryTextColor":"#ffd966"}': '#ffd966',
        '{"primaryTextColor":"#2a4d69"}': '#2a4d69',
        '{"stateLabelColor":"#7f3fbf"}': '#7f3fbf',
      }),
    },
    neutral: {
      stateLabelColor: varies({
        none: '#111111',
        '{"primaryTextColor":"#ffd966"}': '#ffd966',
        '{"primaryTextColor":"#2a4d69"}': '#2a4d69',
        '{"stateLabelColor":"#7f3fbf"}': '#7f3fbf',
      }),
    },
    base: {
      stateLabelColor: varies({
        none: '#333',
        '{"primaryTextColor":"#ffd966"}': '#ffd966',
        '{"primaryTextColor":"#2a4d69"}': '#2a4d69',
        '{"stateLabelColor":"#7f3fbf"}': '#7f3fbf',
      }),
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

// D907: `default` and `dark` are now the v13 themes (using `titleColor` for composite titles),
// so only `forest`, `neutral` and `base` remain classic themes compared against v12.
const THEMES = ['forest', 'neutral', 'base'] as const satisfies ThemeName[];

const CASES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  none: {},
  'primaryTextColor:light': { primaryTextColor: '#ffd966' },
  'primaryTextColor:dark': { primaryTextColor: '#2a4d69' },
  stateLabelColor: { stateLabelColor: '#7f3fbf' },
};

const DIFFERENCES: ReadonlySet<string> = new Set();

function v12Label(theme: string, themeVariables: object): string | undefined {
  return hex(v12Vars(theme, themeVariables).stateLabelColor);
}

describe('state text and composite-title inks against v12 (#827, D638)', () => {
  it('match v12 except the listed differences, which all still differ', async () => {
    const found: string[] = [];
    for (const theme of THEMES)
      for (const [label, themeVariables] of Object.entries(CASES)) {
        const was = v12Label(theme, themeVariables);
        expect(was, `${theme} / ${label}: v12 resolves stateLabelColor`).toBeDefined();
        const now = createTheme(await loadTheme(theme), {
          diagram: state.theme,
          themeVariables,
          cssVariables: false,
        });
        const text = hex(now.value('stateLabelColor'));
        // Titles always take the text ink, as v12's one variable drew both.
        expect(hex(now.value('compositeTitleColor')), `${theme} / ${label}`).toBe(text);
        if (text !== was) found.push(`${theme} / ${label}`);
      }
    expect(found.sort()).toEqual([...DIFFERENCES].sort());
  });
});
