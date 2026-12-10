/**
 * #506 (D381): the chart series palette `plotColorArray`, a shared input that names no diagram,
 * against v12 12.2.0's resolved `getThemeVariables()` in all eleven themes (D151: v12 is the
 * oracle). v12 carries it as its xyChart section's `plotColorPalette`, a comma-separated string;
 * every theme gives its ten colours as written.
 */
import { THEME_NAMES, createTheme, loadTheme } from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { v12Table, type V12Table } from './v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: [],
  themes: {
    'redux-color': {
      xyChart: {
        plotColorPalette:
          '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
      },
    },
    redux: {
      xyChart: {
        plotColorPalette:
          '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
      },
    },
    'redux-dark': {
      xyChart: {
        plotColorPalette:
          '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
      },
    },
    'redux-dark-color': {
      xyChart: {
        plotColorPalette:
          '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
      },
    },
    default: {
      xyChart: {
        plotColorPalette:
          '#ECECFF,#8493A6,#FFC3A0,#DCDDE1,#B8E994,#D1A36F,#C3CDE6,#FFB6C1,#496078,#F8F3E3',
      },
    },
    dark: {
      xyChart: {
        plotColorPalette:
          '#3498db,#2ecc71,#e74c3c,#f1c40f,#bdc3c7,#ffffff,#34495e,#9b59b6,#1abc9c,#e67e22',
      },
    },
    forest: {
      xyChart: {
        plotColorPalette:
          '#CDE498,#FF6B6B,#A0D2DB,#D7BDE2,#F0F0F0,#FFC3A0,#7FD8BE,#FF9A8B,#FAF3E0,#FFF176',
      },
    },
    neutral: {
      xyChart: {
        plotColorPalette:
          '#EEE,#6BB8E4,#8ACB88,#C7ACD6,#E8DCC2,#FFB2A8,#FFF380,#7E8D91,#FFD8B1,#FAF3E0',
      },
    },
    base: {
      xyChart: {
        plotColorPalette:
          '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
      },
    },
    neo: {
      xyChart: {
        plotColorPalette:
          '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
      },
    },
    'neo-dark': {
      xyChart: {
        plotColorPalette:
          '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
      },
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

function v12Palette(theme: string): string[] {
  const section = v12Vars(theme).xyChart as Record<string, unknown>;
  return String(section.plotColorPalette)
    .split(',')
    .map((c) => c.trim());
}

// D907: default and dark were replaced in v13
const V12_THEMES = THEME_NAMES.filter((n) => n !== 'default' && n !== 'dark');

describe('plotColorArray against v12 12.2.0 (#506, D381)', () => {
  it.each(V12_THEMES)("%s: v12's ten chart colours, as written", async (theme) => {
    const now = createTheme(await loadTheme(theme), { cssVariables: false });
    const old = v12Palette(theme);
    expect(old).toHaveLength(10);
    expect(now.palette('plotColorArray')).toEqual(old);
  });
});
