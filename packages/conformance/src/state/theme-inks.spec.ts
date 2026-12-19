/**
 * #827 (spec #975 T2, D638): state's text and composite-title inks in the five classic themes
 * against their expected values: at the theme values, with `primaryTextColor` set to a light and
 * a dark probe, and with `stateLabelColor` itself set. The values are the expected values (D658):
 * v12 12.2.0's resolved `stateLabelColor`, which v12 drew both with, as printed from v12, with
 * v13's value where a decision made v13 differ: D638 (an author's `primaryTextColor` recolours
 * state text in `classic` too, where v12's `default` fixes `stateLabelColor` when the theme is
 * built). The other v12 state colours in #827 (start dot, transitions, outlines, arrowheads) stay
 * on shared variables by D639.
 */
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import type { ThemeName } from '@mermaid-js/core/theme';
import { state } from '@mermaid-js/diagram-state';
import { describe, expect, it } from 'vitest';
import { hex } from '../hex.ts';
import { v12Table, varies, type V12Table } from '../v12-calls.ts';

/**
 * The expected values of the theme variables this spec reads (D658), per theme, each value with
 * no override and the overrides that change it (D654’s form): v12 12.2.0's resolved theme
 * variables (`getConfig().themeVariables`) as printed from v12 (#1613, D863), with v13's value
 * where D638 made v13 differ.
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
        '{"primaryTextColor":"#ffd966"}': '#ffd966',
        '{"primaryTextColor":"#2a4d69"}': '#2a4d69',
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

const THEMES = [
  'classic',
  'classic-dark',
  'forest',
  'neutral',
  'base',
] as const satisfies ThemeName[];

const CASES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  none: {},
  'primaryTextColor:light': { primaryTextColor: '#ffd966' },
  'primaryTextColor:dark': { primaryTextColor: '#2a4d69' },
  stateLabelColor: { stateLabelColor: '#7f3fbf' },
};

function v12Label(theme: string, themeVariables: object): string | undefined {
  return hex(v12Vars(theme, themeVariables).stateLabelColor);
}

describe('state text and composite-title inks (#827, D638)', () => {
  it('are the expected values in the five classic themes, under each override', async () => {
    for (const theme of THEMES)
      for (const [label, themeVariables] of Object.entries(CASES)) {
        const was = v12Label(theme, themeVariables);
        expect(was, `${theme} / ${label}: stateLabelColor has an expected value`).toBeDefined();
        const now = createTheme(await loadTheme(theme), {
          diagram: state.theme,
          themeVariables,
          cssVariables: false,
        });
        const text = hex(now.value('stateLabelColor'));
        // Titles always take the text ink, as v12's one variable drew both.
        expect(hex(now.value('compositeTitleColor')), `${theme} / ${label}`).toBe(text);
        expect(text, `${theme} / ${label}`).toBe(was);
      }
  });
});
