/**
 * D117: the classic themes' ER row fills (`rowOdd`, `rowEven`) equal v12's exactly. v12
 * derives them with khroma's HSL `lighten`/`darken`; v13's `lightenHsl`/`darkenHsl` rules
 * reproduce that (dark and neutral set the rows once from their own colours, so they are
 * constants there). Checked against the v12 theme objects loaded by the conformance oracle,
 * with each theme's own colours and with an author's `primaryColor`/`mainBkg`.
 */
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import { DIAGRAM_TABLES } from './diagram-themes.ts';
import { describe, expect, it } from 'vitest';
import { hex } from './hex.ts';
import { v12Table, varies, type V12Table } from './v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: [
    '{"primaryColor":"#3366cc","mainBkg":"#3366cc"}',
    '{"primaryColor":"#552222","mainBkg":"#552222"}',
    '{"primaryColor":"#c0ffee","mainBkg":"#c0ffee"}',
    '{"primaryColor":"#000000","mainBkg":"#000000"}',
    '{"primaryColor":"#ffffff","mainBkg":"#ffffff"}',
  ],
  themes: {
    default: {
      rowOdd: varies({
        none: 'hsl(240, 100%, 100%)',
        '{"primaryColor":"#3366cc","mainBkg":"#3366cc"}': 'hsl(220, 60%, 100%)',
        '{"primaryColor":"#552222","mainBkg":"#552222"}': 'hsl(0, 42.8571428571%, 98.3333333333%)',
        '{"primaryColor":"#c0ffee","mainBkg":"#c0ffee"}': 'hsl(163.8095238095, 100%, 100%)',
        '{"primaryColor":"#000000","mainBkg":"#000000"}': 'hsl(0, 0%, 75%)',
        '{"primaryColor":"#ffffff","mainBkg":"#ffffff"}': '#ffffff',
      }),
      rowEven: varies({
        none: 'hsl(240, 100%, 97.2745098039%)',
        '{"primaryColor":"#3366cc","mainBkg":"#3366cc"}': 'hsl(220, 60%, 51%)',
        '{"primaryColor":"#552222","mainBkg":"#552222"}': 'hsl(0, 42.8571428571%, 24.3333333333%)',
        '{"primaryColor":"#c0ffee","mainBkg":"#c0ffee"}':
          'hsl(163.8095238095, 100%, 88.6470588235%)',
        '{"primaryColor":"#000000","mainBkg":"#000000"}': 'hsl(0, 0%, 1%)',
        '{"primaryColor":"#ffffff","mainBkg":"#ffffff"}': '#ffffff',
      }),
    },
    base: {
      rowOdd: varies({
        none: 'hsl(40.5882352941, 100%, 100%)',
        '{"primaryColor":"#3366cc","mainBkg":"#3366cc"}': 'hsl(220, 60%, 100%)',
        '{"primaryColor":"#552222","mainBkg":"#552222"}': 'hsl(0, 42.8571428571%, 98.3333333333%)',
        '{"primaryColor":"#c0ffee","mainBkg":"#c0ffee"}': 'hsl(163.8095238095, 100%, 100%)',
        '{"primaryColor":"#000000","mainBkg":"#000000"}': 'hsl(0, 0%, 75%)',
        '{"primaryColor":"#ffffff","mainBkg":"#ffffff"}': '#ffffff',
      }),
      rowEven: varies({
        none: 'hsl(40.5882352941, 100%, 98.3333333333%)',
        '{"primaryColor":"#3366cc","mainBkg":"#3366cc"}': 'hsl(220, 60%, 55%)',
        '{"primaryColor":"#552222","mainBkg":"#552222"}': 'hsl(0, 42.8571428571%, 28.3333333333%)',
        '{"primaryColor":"#c0ffee","mainBkg":"#c0ffee"}':
          'hsl(163.8095238095, 100%, 92.6470588235%)',
        '{"primaryColor":"#000000","mainBkg":"#000000"}': 'hsl(0, 0%, 5%)',
        '{"primaryColor":"#ffffff","mainBkg":"#ffffff"}': '#ffffff',
      }),
    },
    dark: {
      rowOdd: 'hsl(180, 1.5873015873%, 17.3529411765%)',
      rowEven: 'hsl(180, 1.5873015873%, 2.3529411765%)',
    },
    forest: {
      rowOdd: varies({
        none: 'hsl(78.1578947368, 58.4615384615%, 100%)',
        '{"primaryColor":"#3366cc","mainBkg":"#3366cc"}': 'hsl(220, 60%, 100%)',
        '{"primaryColor":"#552222","mainBkg":"#552222"}': 'hsl(0, 42.8571428571%, 98.3333333333%)',
        '{"primaryColor":"#c0ffee","mainBkg":"#c0ffee"}': 'hsl(163.8095238095, 100%, 100%)',
        '{"primaryColor":"#000000","mainBkg":"#000000"}': 'hsl(0, 0%, 75%)',
        '{"primaryColor":"#ffffff","mainBkg":"#ffffff"}': '#ffffff',
      }),
      rowEven: varies({
        none: 'hsl(78.1578947368, 58.4615384615%, 94.5098039216%)',
        '{"primaryColor":"#3366cc","mainBkg":"#3366cc"}': 'hsl(220, 60%, 70%)',
        '{"primaryColor":"#552222","mainBkg":"#552222"}': 'hsl(0, 42.8571428571%, 43.3333333333%)',
        '{"primaryColor":"#c0ffee","mainBkg":"#c0ffee"}': 'hsl(163.8095238095, 100%, 100%)',
        '{"primaryColor":"#000000","mainBkg":"#000000"}': 'hsl(0, 0%, 20%)',
        '{"primaryColor":"#ffffff","mainBkg":"#ffffff"}': '#ffffff',
      }),
    },
    neutral: {
      rowOdd: 'hsl(0, 0%, 100%)',
      rowEven: '#f4f4f4',
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

const CLASSIC_THEMES = ['base', 'forest', 'neutral'] as const;
const FILLS = [undefined, '#3366cc', '#552222', '#c0ffee', '#000000', '#ffffff'];

const notAColour = (value: string): never => {
  throw new Error(`not a colour: ${value}`);
};

function v12Rows(theme: string, fill: string | undefined): [string, string] {
  const themeVariables = fill === undefined ? {} : { primaryColor: fill, mainBkg: fill };
  const vars = v12Vars(theme, themeVariables);
  return [hex(vars.rowOdd as string, notAColour), hex(vars.rowEven as string, notAColour)];
}

async function v13Rows(
  theme: 'default' | 'dark' | (typeof CLASSIC_THEMES)[number],
  fill: string | undefined
): Promise<[string, string]> {
  const themeVariables = fill === undefined ? {} : { primaryColor: fill, mainBkg: fill };
  const t = createTheme(await loadTheme(theme), {
    diagram: DIAGRAM_TABLES.er,
    cssVariables: false,
    themeVariables,
  });
  return [hex(t.color('rowOdd'), notAColour), hex(t.color('rowEven'), notAColour)];
}

describe('classic ER row fills equal v12 (D117)', () => {
  for (const theme of CLASSIC_THEMES) {
    it(`${theme}: rowOdd and rowEven`, async () => {
      for (const fill of FILLS) {
        expect(await v13Rows(theme, fill), `${theme} ${fill ?? '(theme colours)'}`).toEqual(
          v12Rows(theme, fill)
        );
      }
    });
  }

  // D907: `default` and `dark` pin `rowBkg` / `rowAltBkg` regardless of primaryColor/mainBkg.
  it.each([
    ['default', ['#ffffff', '#f7f8ff']],
    ['dark', ['#1b1c2c', '#20223a']],
  ] as const)('%s: pins D907 rowBkg and rowAltBkg', async (theme, expected) => {
    for (const fill of FILLS) {
      expect(await v13Rows(theme, fill), `${theme} ${fill ?? '(theme colours)'}`).toEqual(expected);
    }
  });
});
