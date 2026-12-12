/**
 * #513: the XY chart's thirteen theme variables (its own `DiagramPlugin.theme` table, D322,
 * D331) against what v12 12.2.0's renderer drew with, in all eleven themes (D151: v12 is the
 * oracle). v12 keeps them in a nested `xyChart` object, and its DB merges the theme's object
 * over theme-default's (`xychartDb.ts:42-46`, `cleanAndMerge` of the two `xyChart` blocks), so
 * a key a theme's block leaves out (the six redux/neo themes have no `dataLabelColor`) drew
 * with theme-default's. Colours compare as hex; the plot
 * palette as its list of colours (v12 split the string on `,`).
 *
 * Every value that differs is in `DIFFERENCES` with its decision, and the list must match the
 * differences found exactly: D333(b), the data labels of the three light themes whose v12 block
 * leaves them out take the theme's own `primaryTextColor` where v12 drew theme-default's
 * `#131300`. The three dark ones (redux-dark, redux-dark-color, neo-dark) draw `#131300` again,
 * as v12 did, because their light text is unreadable on the light bars (D749, amending D333(b)).
 * Author overrides: a nested `themeVariables.xyChart` key wins key by key as in v12 (D335),
 * colours and the palette (a string or an array) alike; the flat name wins over it (D540); a
 * shared `primaryTextColor` or `background` override moves the derived colours as in v12: in
 * every theme but `default`, which keeps its block (D656, replacing D388; `OVERRIDES` lists none).
 */
import { xychart } from '@mermaid-js/diagram-xychart';
import { createTheme, loadTheme, type Theme, type ThemeName } from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { flatName, paletteColours } from '../diagram-themes.ts';
import { hex } from '../hex.ts';
import { v12Table, varies, type V12Table, V12_THEME_NAMES } from '../v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: [
    '{"xyChart":{"titleColor":"#123456","xAxisLineColor":"#abcdef","dataLabelColor":"#0a0b0c"}}',
    '{"xyChart":{"plotColorPalette":"#111111, #222222,#333333"}}',
    '{"xyChart":{"plotColorPalette":"#444444,#555555","backgroundColor":"#fefefe"}}',
    '{"xyChart":{"plotColorPalette":["#444444","#555555"],"backgroundColor":"#fefefe"}}',
    '{"primaryTextColor":"#102030"}',
    '{"background":"#fafafa"}',
  ],
  themes: {
    default: {
      xyChart: varies({
        none: {
          backgroundColor: 'white',
          titleColor: '#131300',
          dataLabelColor: '#131300',
          legendTextColor: '#131300',
          xAxisTitleColor: '#131300',
          xAxisLabelColor: '#131300',
          xAxisTickColor: '#131300',
          xAxisLineColor: '#131300',
          yAxisTitleColor: '#131300',
          yAxisLabelColor: '#131300',
          yAxisTickColor: '#131300',
          yAxisLineColor: '#131300',
          plotColorPalette:
            '#ECECFF,#8493A6,#FFC3A0,#DCDDE1,#B8E994,#D1A36F,#C3CDE6,#FFB6C1,#496078,#F8F3E3',
        },
        '{"xyChart":{"titleColor":"#123456","xAxisLineColor":"#abcdef","dataLabelColor":"#0a0b0c"}}':
          {
            backgroundColor: 'white',
            titleColor: '#123456',
            dataLabelColor: '#0a0b0c',
            legendTextColor: '#131300',
            xAxisTitleColor: '#131300',
            xAxisLabelColor: '#131300',
            xAxisTickColor: '#131300',
            xAxisLineColor: '#abcdef',
            yAxisTitleColor: '#131300',
            yAxisLabelColor: '#131300',
            yAxisTickColor: '#131300',
            yAxisLineColor: '#131300',
            plotColorPalette:
              '#ECECFF,#8493A6,#FFC3A0,#DCDDE1,#B8E994,#D1A36F,#C3CDE6,#FFB6C1,#496078,#F8F3E3',
          },
        '{"xyChart":{"plotColorPalette":"#111111, #222222,#333333"}}': {
          backgroundColor: 'white',
          titleColor: '#131300',
          dataLabelColor: '#131300',
          legendTextColor: '#131300',
          xAxisTitleColor: '#131300',
          xAxisLabelColor: '#131300',
          xAxisTickColor: '#131300',
          xAxisLineColor: '#131300',
          yAxisTitleColor: '#131300',
          yAxisLabelColor: '#131300',
          yAxisTickColor: '#131300',
          yAxisLineColor: '#131300',
          plotColorPalette: '#111111, #222222,#333333',
        },
        '{"xyChart":{"plotColorPalette":"#444444,#555555","backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#131300',
          dataLabelColor: '#131300',
          legendTextColor: '#131300',
          xAxisTitleColor: '#131300',
          xAxisLabelColor: '#131300',
          xAxisTickColor: '#131300',
          xAxisLineColor: '#131300',
          yAxisTitleColor: '#131300',
          yAxisLabelColor: '#131300',
          yAxisTickColor: '#131300',
          yAxisLineColor: '#131300',
          plotColorPalette: '#444444,#555555',
        },
        '{"xyChart":{"plotColorPalette":["#444444","#555555"],"backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#131300',
          dataLabelColor: '#131300',
          legendTextColor: '#131300',
          xAxisTitleColor: '#131300',
          xAxisLabelColor: '#131300',
          xAxisTickColor: '#131300',
          xAxisLineColor: '#131300',
          yAxisTitleColor: '#131300',
          yAxisLabelColor: '#131300',
          yAxisTickColor: '#131300',
          yAxisLineColor: '#131300',
          plotColorPalette: ['#444444', '#555555'],
        },
      }),
    },
    'redux-color': {
      xyChart: varies({
        none: {
          backgroundColor: '#ffffff',
          titleColor: '#28253D',
          legendTextColor: '#28253D',
          xAxisTitleColor: '#28253D',
          xAxisLabelColor: '#28253D',
          xAxisTickColor: '#28253D',
          xAxisLineColor: '#28253D',
          yAxisTitleColor: '#28253D',
          yAxisLabelColor: '#28253D',
          yAxisTickColor: '#28253D',
          yAxisLineColor: '#28253D',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
          dataLabelColor: undefined,
        },
        '{"xyChart":{"titleColor":"#123456","xAxisLineColor":"#abcdef","dataLabelColor":"#0a0b0c"}}':
          {
            backgroundColor: '#ffffff',
            titleColor: '#123456',
            legendTextColor: '#28253D',
            xAxisTitleColor: '#28253D',
            xAxisLabelColor: '#28253D',
            xAxisTickColor: '#28253D',
            xAxisLineColor: '#abcdef',
            yAxisTitleColor: '#28253D',
            yAxisLabelColor: '#28253D',
            yAxisTickColor: '#28253D',
            yAxisLineColor: '#28253D',
            plotColorPalette:
              '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
            dataLabelColor: '#0a0b0c',
          },
        '{"xyChart":{"plotColorPalette":"#111111, #222222,#333333"}}': {
          backgroundColor: '#ffffff',
          titleColor: '#28253D',
          legendTextColor: '#28253D',
          xAxisTitleColor: '#28253D',
          xAxisLabelColor: '#28253D',
          xAxisTickColor: '#28253D',
          xAxisLineColor: '#28253D',
          yAxisTitleColor: '#28253D',
          yAxisLabelColor: '#28253D',
          yAxisTickColor: '#28253D',
          yAxisLineColor: '#28253D',
          plotColorPalette: '#111111, #222222,#333333',
        },
        '{"xyChart":{"plotColorPalette":"#444444,#555555","backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#28253D',
          legendTextColor: '#28253D',
          xAxisTitleColor: '#28253D',
          xAxisLabelColor: '#28253D',
          xAxisTickColor: '#28253D',
          xAxisLineColor: '#28253D',
          yAxisTitleColor: '#28253D',
          yAxisLabelColor: '#28253D',
          yAxisTickColor: '#28253D',
          yAxisLineColor: '#28253D',
          plotColorPalette: '#444444,#555555',
        },
        '{"xyChart":{"plotColorPalette":["#444444","#555555"],"backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#28253D',
          legendTextColor: '#28253D',
          xAxisTitleColor: '#28253D',
          xAxisLabelColor: '#28253D',
          xAxisTickColor: '#28253D',
          xAxisLineColor: '#28253D',
          yAxisTitleColor: '#28253D',
          yAxisLabelColor: '#28253D',
          yAxisTickColor: '#28253D',
          yAxisLineColor: '#28253D',
          plotColorPalette: ['#444444', '#555555'],
        },
        '{"primaryTextColor":"#102030"}': {
          backgroundColor: '#ffffff',
          titleColor: '#102030',
          legendTextColor: '#102030',
          xAxisTitleColor: '#102030',
          xAxisLabelColor: '#102030',
          xAxisTickColor: '#102030',
          xAxisLineColor: '#102030',
          yAxisTitleColor: '#102030',
          yAxisLabelColor: '#102030',
          yAxisTickColor: '#102030',
          yAxisLineColor: '#102030',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
        '{"background":"#fafafa"}': {
          backgroundColor: '#fafafa',
          titleColor: '#28253D',
          legendTextColor: '#28253D',
          xAxisTitleColor: '#28253D',
          xAxisLabelColor: '#28253D',
          xAxisTickColor: '#28253D',
          xAxisLineColor: '#28253D',
          yAxisTitleColor: '#28253D',
          yAxisLabelColor: '#28253D',
          yAxisTickColor: '#28253D',
          yAxisLineColor: '#28253D',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
      }),
    },
    redux: {
      xyChart: varies({
        none: {
          backgroundColor: '#ffffff',
          titleColor: '#28253D',
          legendTextColor: '#28253D',
          xAxisTitleColor: '#28253D',
          xAxisLabelColor: '#28253D',
          xAxisTickColor: '#28253D',
          xAxisLineColor: '#28253D',
          yAxisTitleColor: '#28253D',
          yAxisLabelColor: '#28253D',
          yAxisTickColor: '#28253D',
          yAxisLineColor: '#28253D',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
          dataLabelColor: undefined,
        },
        '{"xyChart":{"titleColor":"#123456","xAxisLineColor":"#abcdef","dataLabelColor":"#0a0b0c"}}':
          {
            backgroundColor: '#ffffff',
            titleColor: '#123456',
            legendTextColor: '#28253D',
            xAxisTitleColor: '#28253D',
            xAxisLabelColor: '#28253D',
            xAxisTickColor: '#28253D',
            xAxisLineColor: '#abcdef',
            yAxisTitleColor: '#28253D',
            yAxisLabelColor: '#28253D',
            yAxisTickColor: '#28253D',
            yAxisLineColor: '#28253D',
            plotColorPalette:
              '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
            dataLabelColor: '#0a0b0c',
          },
        '{"xyChart":{"plotColorPalette":"#111111, #222222,#333333"}}': {
          backgroundColor: '#ffffff',
          titleColor: '#28253D',
          legendTextColor: '#28253D',
          xAxisTitleColor: '#28253D',
          xAxisLabelColor: '#28253D',
          xAxisTickColor: '#28253D',
          xAxisLineColor: '#28253D',
          yAxisTitleColor: '#28253D',
          yAxisLabelColor: '#28253D',
          yAxisTickColor: '#28253D',
          yAxisLineColor: '#28253D',
          plotColorPalette: '#111111, #222222,#333333',
        },
        '{"xyChart":{"plotColorPalette":"#444444,#555555","backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#28253D',
          legendTextColor: '#28253D',
          xAxisTitleColor: '#28253D',
          xAxisLabelColor: '#28253D',
          xAxisTickColor: '#28253D',
          xAxisLineColor: '#28253D',
          yAxisTitleColor: '#28253D',
          yAxisLabelColor: '#28253D',
          yAxisTickColor: '#28253D',
          yAxisLineColor: '#28253D',
          plotColorPalette: '#444444,#555555',
        },
        '{"xyChart":{"plotColorPalette":["#444444","#555555"],"backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#28253D',
          legendTextColor: '#28253D',
          xAxisTitleColor: '#28253D',
          xAxisLabelColor: '#28253D',
          xAxisTickColor: '#28253D',
          xAxisLineColor: '#28253D',
          yAxisTitleColor: '#28253D',
          yAxisLabelColor: '#28253D',
          yAxisTickColor: '#28253D',
          yAxisLineColor: '#28253D',
          plotColorPalette: ['#444444', '#555555'],
        },
        '{"primaryTextColor":"#102030"}': {
          backgroundColor: '#ffffff',
          titleColor: '#102030',
          legendTextColor: '#102030',
          xAxisTitleColor: '#102030',
          xAxisLabelColor: '#102030',
          xAxisTickColor: '#102030',
          xAxisLineColor: '#102030',
          yAxisTitleColor: '#102030',
          yAxisLabelColor: '#102030',
          yAxisTickColor: '#102030',
          yAxisLineColor: '#102030',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
        '{"background":"#fafafa"}': {
          backgroundColor: '#fafafa',
          titleColor: '#28253D',
          legendTextColor: '#28253D',
          xAxisTitleColor: '#28253D',
          xAxisLabelColor: '#28253D',
          xAxisTickColor: '#28253D',
          xAxisLineColor: '#28253D',
          yAxisTitleColor: '#28253D',
          yAxisLabelColor: '#28253D',
          yAxisTickColor: '#28253D',
          yAxisLineColor: '#28253D',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
      }),
    },
    'redux-dark': {
      xyChart: varies({
        none: {
          backgroundColor: '#333',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
          dataLabelColor: undefined,
        },
        '{"xyChart":{"titleColor":"#123456","xAxisLineColor":"#abcdef","dataLabelColor":"#0a0b0c"}}':
          {
            backgroundColor: '#333',
            titleColor: '#123456',
            legendTextColor: '#e0dfdf',
            xAxisTitleColor: '#e0dfdf',
            xAxisLabelColor: '#e0dfdf',
            xAxisTickColor: '#e0dfdf',
            xAxisLineColor: '#abcdef',
            yAxisTitleColor: '#e0dfdf',
            yAxisLabelColor: '#e0dfdf',
            yAxisTickColor: '#e0dfdf',
            yAxisLineColor: '#e0dfdf',
            plotColorPalette:
              '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
            dataLabelColor: '#0a0b0c',
          },
        '{"xyChart":{"plotColorPalette":"#111111, #222222,#333333"}}': {
          backgroundColor: '#333',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette: '#111111, #222222,#333333',
        },
        '{"xyChart":{"plotColorPalette":"#444444,#555555","backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette: '#444444,#555555',
        },
        '{"xyChart":{"plotColorPalette":["#444444","#555555"],"backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette: ['#444444', '#555555'],
        },
        '{"primaryTextColor":"#102030"}': {
          backgroundColor: '#333',
          titleColor: '#102030',
          legendTextColor: '#102030',
          xAxisTitleColor: '#102030',
          xAxisLabelColor: '#102030',
          xAxisTickColor: '#102030',
          xAxisLineColor: '#102030',
          yAxisTitleColor: '#102030',
          yAxisLabelColor: '#102030',
          yAxisTickColor: '#102030',
          yAxisLineColor: '#102030',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
        '{"background":"#fafafa"}': {
          backgroundColor: '#fafafa',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
      }),
    },
    'redux-dark-color': {
      xyChart: varies({
        none: {
          backgroundColor: '#333',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
          dataLabelColor: undefined,
        },
        '{"xyChart":{"titleColor":"#123456","xAxisLineColor":"#abcdef","dataLabelColor":"#0a0b0c"}}':
          {
            backgroundColor: '#333',
            titleColor: '#123456',
            legendTextColor: '#e0dfdf',
            xAxisTitleColor: '#e0dfdf',
            xAxisLabelColor: '#e0dfdf',
            xAxisTickColor: '#e0dfdf',
            xAxisLineColor: '#abcdef',
            yAxisTitleColor: '#e0dfdf',
            yAxisLabelColor: '#e0dfdf',
            yAxisTickColor: '#e0dfdf',
            yAxisLineColor: '#e0dfdf',
            plotColorPalette:
              '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
            dataLabelColor: '#0a0b0c',
          },
        '{"xyChart":{"plotColorPalette":"#111111, #222222,#333333"}}': {
          backgroundColor: '#333',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette: '#111111, #222222,#333333',
        },
        '{"xyChart":{"plotColorPalette":"#444444,#555555","backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette: '#444444,#555555',
        },
        '{"xyChart":{"plotColorPalette":["#444444","#555555"],"backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette: ['#444444', '#555555'],
        },
        '{"primaryTextColor":"#102030"}': {
          backgroundColor: '#333',
          titleColor: '#102030',
          legendTextColor: '#102030',
          xAxisTitleColor: '#102030',
          xAxisLabelColor: '#102030',
          xAxisTickColor: '#102030',
          xAxisLineColor: '#102030',
          yAxisTitleColor: '#102030',
          yAxisLabelColor: '#102030',
          yAxisTickColor: '#102030',
          yAxisLineColor: '#102030',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
        '{"background":"#fafafa"}': {
          backgroundColor: '#fafafa',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
      }),
    },
    dark: {
      xyChart: varies({
        none: {
          backgroundColor: '#333',
          titleColor: '#e0dfdf',
          dataLabelColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette:
            '#3498db,#2ecc71,#e74c3c,#f1c40f,#bdc3c7,#ffffff,#34495e,#9b59b6,#1abc9c,#e67e22',
        },
        '{"xyChart":{"titleColor":"#123456","xAxisLineColor":"#abcdef","dataLabelColor":"#0a0b0c"}}':
          {
            backgroundColor: '#333',
            titleColor: '#123456',
            dataLabelColor: '#0a0b0c',
            legendTextColor: '#e0dfdf',
            xAxisTitleColor: '#e0dfdf',
            xAxisLabelColor: '#e0dfdf',
            xAxisTickColor: '#e0dfdf',
            xAxisLineColor: '#abcdef',
            yAxisTitleColor: '#e0dfdf',
            yAxisLabelColor: '#e0dfdf',
            yAxisTickColor: '#e0dfdf',
            yAxisLineColor: '#e0dfdf',
            plotColorPalette:
              '#3498db,#2ecc71,#e74c3c,#f1c40f,#bdc3c7,#ffffff,#34495e,#9b59b6,#1abc9c,#e67e22',
          },
        '{"xyChart":{"plotColorPalette":"#111111, #222222,#333333"}}': {
          backgroundColor: '#333',
          titleColor: '#e0dfdf',
          dataLabelColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette: '#111111, #222222,#333333',
        },
        '{"xyChart":{"plotColorPalette":"#444444,#555555","backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#e0dfdf',
          dataLabelColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette: '#444444,#555555',
        },
        '{"xyChart":{"plotColorPalette":["#444444","#555555"],"backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#e0dfdf',
          dataLabelColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette: ['#444444', '#555555'],
        },
        '{"primaryTextColor":"#102030"}': {
          backgroundColor: '#333',
          titleColor: '#102030',
          dataLabelColor: '#102030',
          legendTextColor: '#102030',
          xAxisTitleColor: '#102030',
          xAxisLabelColor: '#102030',
          xAxisTickColor: '#102030',
          xAxisLineColor: '#102030',
          yAxisTitleColor: '#102030',
          yAxisLabelColor: '#102030',
          yAxisTickColor: '#102030',
          yAxisLineColor: '#102030',
          plotColorPalette:
            '#3498db,#2ecc71,#e74c3c,#f1c40f,#bdc3c7,#ffffff,#34495e,#9b59b6,#1abc9c,#e67e22',
        },
        '{"background":"#fafafa"}': {
          backgroundColor: '#fafafa',
          titleColor: '#e0dfdf',
          dataLabelColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette:
            '#3498db,#2ecc71,#e74c3c,#f1c40f,#bdc3c7,#ffffff,#34495e,#9b59b6,#1abc9c,#e67e22',
        },
      }),
    },
    forest: {
      xyChart: varies({
        none: {
          backgroundColor: 'white',
          titleColor: '#321b67',
          dataLabelColor: '#321b67',
          legendTextColor: '#321b67',
          xAxisTitleColor: '#321b67',
          xAxisLabelColor: '#321b67',
          xAxisTickColor: '#321b67',
          xAxisLineColor: '#321b67',
          yAxisTitleColor: '#321b67',
          yAxisLabelColor: '#321b67',
          yAxisTickColor: '#321b67',
          yAxisLineColor: '#321b67',
          plotColorPalette:
            '#CDE498,#FF6B6B,#A0D2DB,#D7BDE2,#F0F0F0,#FFC3A0,#7FD8BE,#FF9A8B,#FAF3E0,#FFF176',
        },
        '{"xyChart":{"titleColor":"#123456","xAxisLineColor":"#abcdef","dataLabelColor":"#0a0b0c"}}':
          {
            backgroundColor: 'white',
            titleColor: '#123456',
            dataLabelColor: '#0a0b0c',
            legendTextColor: '#321b67',
            xAxisTitleColor: '#321b67',
            xAxisLabelColor: '#321b67',
            xAxisTickColor: '#321b67',
            xAxisLineColor: '#abcdef',
            yAxisTitleColor: '#321b67',
            yAxisLabelColor: '#321b67',
            yAxisTickColor: '#321b67',
            yAxisLineColor: '#321b67',
            plotColorPalette:
              '#CDE498,#FF6B6B,#A0D2DB,#D7BDE2,#F0F0F0,#FFC3A0,#7FD8BE,#FF9A8B,#FAF3E0,#FFF176',
          },
        '{"xyChart":{"plotColorPalette":"#111111, #222222,#333333"}}': {
          backgroundColor: 'white',
          titleColor: '#321b67',
          dataLabelColor: '#321b67',
          legendTextColor: '#321b67',
          xAxisTitleColor: '#321b67',
          xAxisLabelColor: '#321b67',
          xAxisTickColor: '#321b67',
          xAxisLineColor: '#321b67',
          yAxisTitleColor: '#321b67',
          yAxisLabelColor: '#321b67',
          yAxisTickColor: '#321b67',
          yAxisLineColor: '#321b67',
          plotColorPalette: '#111111, #222222,#333333',
        },
        '{"xyChart":{"plotColorPalette":"#444444,#555555","backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#321b67',
          dataLabelColor: '#321b67',
          legendTextColor: '#321b67',
          xAxisTitleColor: '#321b67',
          xAxisLabelColor: '#321b67',
          xAxisTickColor: '#321b67',
          xAxisLineColor: '#321b67',
          yAxisTitleColor: '#321b67',
          yAxisLabelColor: '#321b67',
          yAxisTickColor: '#321b67',
          yAxisLineColor: '#321b67',
          plotColorPalette: '#444444,#555555',
        },
        '{"xyChart":{"plotColorPalette":["#444444","#555555"],"backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#321b67',
          dataLabelColor: '#321b67',
          legendTextColor: '#321b67',
          xAxisTitleColor: '#321b67',
          xAxisLabelColor: '#321b67',
          xAxisTickColor: '#321b67',
          xAxisLineColor: '#321b67',
          yAxisTitleColor: '#321b67',
          yAxisLabelColor: '#321b67',
          yAxisTickColor: '#321b67',
          yAxisLineColor: '#321b67',
          plotColorPalette: ['#444444', '#555555'],
        },
        '{"primaryTextColor":"#102030"}': {
          backgroundColor: 'white',
          titleColor: '#102030',
          dataLabelColor: '#102030',
          legendTextColor: '#102030',
          xAxisTitleColor: '#102030',
          xAxisLabelColor: '#102030',
          xAxisTickColor: '#102030',
          xAxisLineColor: '#102030',
          yAxisTitleColor: '#102030',
          yAxisLabelColor: '#102030',
          yAxisTickColor: '#102030',
          yAxisLineColor: '#102030',
          plotColorPalette:
            '#CDE498,#FF6B6B,#A0D2DB,#D7BDE2,#F0F0F0,#FFC3A0,#7FD8BE,#FF9A8B,#FAF3E0,#FFF176',
        },
        '{"background":"#fafafa"}': {
          backgroundColor: '#fafafa',
          titleColor: '#321b67',
          dataLabelColor: '#321b67',
          legendTextColor: '#321b67',
          xAxisTitleColor: '#321b67',
          xAxisLabelColor: '#321b67',
          xAxisTickColor: '#321b67',
          xAxisLineColor: '#321b67',
          yAxisTitleColor: '#321b67',
          yAxisLabelColor: '#321b67',
          yAxisTickColor: '#321b67',
          yAxisLineColor: '#321b67',
          plotColorPalette:
            '#CDE498,#FF6B6B,#A0D2DB,#D7BDE2,#F0F0F0,#FFC3A0,#7FD8BE,#FF9A8B,#FAF3E0,#FFF176',
        },
      }),
    },
    neutral: {
      xyChart: varies({
        none: {
          backgroundColor: '#ffffff',
          titleColor: '#111111',
          dataLabelColor: '#111111',
          legendTextColor: '#111111',
          xAxisTitleColor: '#111111',
          xAxisLabelColor: '#111111',
          xAxisTickColor: '#111111',
          xAxisLineColor: '#111111',
          yAxisTitleColor: '#111111',
          yAxisLabelColor: '#111111',
          yAxisTickColor: '#111111',
          yAxisLineColor: '#111111',
          plotColorPalette:
            '#EEE,#6BB8E4,#8ACB88,#C7ACD6,#E8DCC2,#FFB2A8,#FFF380,#7E8D91,#FFD8B1,#FAF3E0',
        },
        '{"xyChart":{"titleColor":"#123456","xAxisLineColor":"#abcdef","dataLabelColor":"#0a0b0c"}}':
          {
            backgroundColor: '#ffffff',
            titleColor: '#123456',
            dataLabelColor: '#0a0b0c',
            legendTextColor: '#111111',
            xAxisTitleColor: '#111111',
            xAxisLabelColor: '#111111',
            xAxisTickColor: '#111111',
            xAxisLineColor: '#abcdef',
            yAxisTitleColor: '#111111',
            yAxisLabelColor: '#111111',
            yAxisTickColor: '#111111',
            yAxisLineColor: '#111111',
            plotColorPalette:
              '#EEE,#6BB8E4,#8ACB88,#C7ACD6,#E8DCC2,#FFB2A8,#FFF380,#7E8D91,#FFD8B1,#FAF3E0',
          },
        '{"xyChart":{"plotColorPalette":"#111111, #222222,#333333"}}': {
          backgroundColor: '#ffffff',
          titleColor: '#111111',
          dataLabelColor: '#111111',
          legendTextColor: '#111111',
          xAxisTitleColor: '#111111',
          xAxisLabelColor: '#111111',
          xAxisTickColor: '#111111',
          xAxisLineColor: '#111111',
          yAxisTitleColor: '#111111',
          yAxisLabelColor: '#111111',
          yAxisTickColor: '#111111',
          yAxisLineColor: '#111111',
          plotColorPalette: '#111111, #222222,#333333',
        },
        '{"xyChart":{"plotColorPalette":"#444444,#555555","backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#111111',
          dataLabelColor: '#111111',
          legendTextColor: '#111111',
          xAxisTitleColor: '#111111',
          xAxisLabelColor: '#111111',
          xAxisTickColor: '#111111',
          xAxisLineColor: '#111111',
          yAxisTitleColor: '#111111',
          yAxisLabelColor: '#111111',
          yAxisTickColor: '#111111',
          yAxisLineColor: '#111111',
          plotColorPalette: '#444444,#555555',
        },
        '{"xyChart":{"plotColorPalette":["#444444","#555555"],"backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#111111',
          dataLabelColor: '#111111',
          legendTextColor: '#111111',
          xAxisTitleColor: '#111111',
          xAxisLabelColor: '#111111',
          xAxisTickColor: '#111111',
          xAxisLineColor: '#111111',
          yAxisTitleColor: '#111111',
          yAxisLabelColor: '#111111',
          yAxisTickColor: '#111111',
          yAxisLineColor: '#111111',
          plotColorPalette: ['#444444', '#555555'],
        },
        '{"primaryTextColor":"#102030"}': {
          backgroundColor: '#ffffff',
          titleColor: '#102030',
          dataLabelColor: '#102030',
          legendTextColor: '#102030',
          xAxisTitleColor: '#102030',
          xAxisLabelColor: '#102030',
          xAxisTickColor: '#102030',
          xAxisLineColor: '#102030',
          yAxisTitleColor: '#102030',
          yAxisLabelColor: '#102030',
          yAxisTickColor: '#102030',
          yAxisLineColor: '#102030',
          plotColorPalette:
            '#EEE,#6BB8E4,#8ACB88,#C7ACD6,#E8DCC2,#FFB2A8,#FFF380,#7E8D91,#FFD8B1,#FAF3E0',
        },
        '{"background":"#fafafa"}': {
          backgroundColor: '#fafafa',
          titleColor: '#111111',
          dataLabelColor: '#111111',
          legendTextColor: '#111111',
          xAxisTitleColor: '#111111',
          xAxisLabelColor: '#111111',
          xAxisTickColor: '#111111',
          xAxisLineColor: '#111111',
          yAxisTitleColor: '#111111',
          yAxisLabelColor: '#111111',
          yAxisTickColor: '#111111',
          yAxisLineColor: '#111111',
          plotColorPalette:
            '#EEE,#6BB8E4,#8ACB88,#C7ACD6,#E8DCC2,#FFB2A8,#FFF380,#7E8D91,#FFD8B1,#FAF3E0',
        },
      }),
    },
    base: {
      xyChart: varies({
        none: {
          backgroundColor: '#f4f4f4',
          titleColor: '#333',
          dataLabelColor: '#333',
          legendTextColor: '#333',
          xAxisTitleColor: '#333',
          xAxisLabelColor: '#333',
          xAxisTickColor: '#333',
          xAxisLineColor: '#333',
          yAxisTitleColor: '#333',
          yAxisLabelColor: '#333',
          yAxisTickColor: '#333',
          yAxisLineColor: '#333',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
        '{"xyChart":{"titleColor":"#123456","xAxisLineColor":"#abcdef","dataLabelColor":"#0a0b0c"}}':
          {
            backgroundColor: '#f4f4f4',
            titleColor: '#123456',
            dataLabelColor: '#0a0b0c',
            legendTextColor: '#333',
            xAxisTitleColor: '#333',
            xAxisLabelColor: '#333',
            xAxisTickColor: '#333',
            xAxisLineColor: '#abcdef',
            yAxisTitleColor: '#333',
            yAxisLabelColor: '#333',
            yAxisTickColor: '#333',
            yAxisLineColor: '#333',
            plotColorPalette:
              '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
          },
        '{"xyChart":{"plotColorPalette":"#111111, #222222,#333333"}}': {
          backgroundColor: '#f4f4f4',
          titleColor: '#333',
          dataLabelColor: '#333',
          legendTextColor: '#333',
          xAxisTitleColor: '#333',
          xAxisLabelColor: '#333',
          xAxisTickColor: '#333',
          xAxisLineColor: '#333',
          yAxisTitleColor: '#333',
          yAxisLabelColor: '#333',
          yAxisTickColor: '#333',
          yAxisLineColor: '#333',
          plotColorPalette: '#111111, #222222,#333333',
        },
        '{"xyChart":{"plotColorPalette":"#444444,#555555","backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#333',
          dataLabelColor: '#333',
          legendTextColor: '#333',
          xAxisTitleColor: '#333',
          xAxisLabelColor: '#333',
          xAxisTickColor: '#333',
          xAxisLineColor: '#333',
          yAxisTitleColor: '#333',
          yAxisLabelColor: '#333',
          yAxisTickColor: '#333',
          yAxisLineColor: '#333',
          plotColorPalette: '#444444,#555555',
        },
        '{"xyChart":{"plotColorPalette":["#444444","#555555"],"backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#333',
          dataLabelColor: '#333',
          legendTextColor: '#333',
          xAxisTitleColor: '#333',
          xAxisLabelColor: '#333',
          xAxisTickColor: '#333',
          xAxisLineColor: '#333',
          yAxisTitleColor: '#333',
          yAxisLabelColor: '#333',
          yAxisTickColor: '#333',
          yAxisLineColor: '#333',
          plotColorPalette: ['#444444', '#555555'],
        },
        '{"primaryTextColor":"#102030"}': {
          backgroundColor: '#f4f4f4',
          titleColor: '#102030',
          dataLabelColor: '#102030',
          legendTextColor: '#102030',
          xAxisTitleColor: '#102030',
          xAxisLabelColor: '#102030',
          xAxisTickColor: '#102030',
          xAxisLineColor: '#102030',
          yAxisTitleColor: '#102030',
          yAxisLabelColor: '#102030',
          yAxisTickColor: '#102030',
          yAxisLineColor: '#102030',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
        '{"background":"#fafafa"}': {
          backgroundColor: '#fafafa',
          titleColor: '#333',
          dataLabelColor: '#333',
          legendTextColor: '#333',
          xAxisTitleColor: '#333',
          xAxisLabelColor: '#333',
          xAxisTickColor: '#333',
          xAxisLineColor: '#333',
          yAxisTitleColor: '#333',
          yAxisLabelColor: '#333',
          yAxisTickColor: '#333',
          yAxisLineColor: '#333',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
      }),
    },
    neo: {
      xyChart: varies({
        none: {
          backgroundColor: '#ffffff',
          titleColor: '#333',
          legendTextColor: '#333',
          xAxisTitleColor: '#333',
          xAxisLabelColor: '#333',
          xAxisTickColor: '#333',
          xAxisLineColor: '#333',
          yAxisTitleColor: '#333',
          yAxisLabelColor: '#333',
          yAxisTickColor: '#333',
          yAxisLineColor: '#333',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
          dataLabelColor: undefined,
        },
        '{"xyChart":{"titleColor":"#123456","xAxisLineColor":"#abcdef","dataLabelColor":"#0a0b0c"}}':
          {
            backgroundColor: '#ffffff',
            titleColor: '#123456',
            legendTextColor: '#333',
            xAxisTitleColor: '#333',
            xAxisLabelColor: '#333',
            xAxisTickColor: '#333',
            xAxisLineColor: '#abcdef',
            yAxisTitleColor: '#333',
            yAxisLabelColor: '#333',
            yAxisTickColor: '#333',
            yAxisLineColor: '#333',
            plotColorPalette:
              '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
            dataLabelColor: '#0a0b0c',
          },
        '{"xyChart":{"plotColorPalette":"#111111, #222222,#333333"}}': {
          backgroundColor: '#ffffff',
          titleColor: '#333',
          legendTextColor: '#333',
          xAxisTitleColor: '#333',
          xAxisLabelColor: '#333',
          xAxisTickColor: '#333',
          xAxisLineColor: '#333',
          yAxisTitleColor: '#333',
          yAxisLabelColor: '#333',
          yAxisTickColor: '#333',
          yAxisLineColor: '#333',
          plotColorPalette: '#111111, #222222,#333333',
        },
        '{"xyChart":{"plotColorPalette":"#444444,#555555","backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#333',
          legendTextColor: '#333',
          xAxisTitleColor: '#333',
          xAxisLabelColor: '#333',
          xAxisTickColor: '#333',
          xAxisLineColor: '#333',
          yAxisTitleColor: '#333',
          yAxisLabelColor: '#333',
          yAxisTickColor: '#333',
          yAxisLineColor: '#333',
          plotColorPalette: '#444444,#555555',
        },
        '{"xyChart":{"plotColorPalette":["#444444","#555555"],"backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#333',
          legendTextColor: '#333',
          xAxisTitleColor: '#333',
          xAxisLabelColor: '#333',
          xAxisTickColor: '#333',
          xAxisLineColor: '#333',
          yAxisTitleColor: '#333',
          yAxisLabelColor: '#333',
          yAxisTickColor: '#333',
          yAxisLineColor: '#333',
          plotColorPalette: ['#444444', '#555555'],
        },
        '{"primaryTextColor":"#102030"}': {
          backgroundColor: '#ffffff',
          titleColor: '#102030',
          legendTextColor: '#102030',
          xAxisTitleColor: '#102030',
          xAxisLabelColor: '#102030',
          xAxisTickColor: '#102030',
          xAxisLineColor: '#102030',
          yAxisTitleColor: '#102030',
          yAxisLabelColor: '#102030',
          yAxisTickColor: '#102030',
          yAxisLineColor: '#102030',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
        '{"background":"#fafafa"}': {
          backgroundColor: '#fafafa',
          titleColor: '#333',
          legendTextColor: '#333',
          xAxisTitleColor: '#333',
          xAxisLabelColor: '#333',
          xAxisTickColor: '#333',
          xAxisLineColor: '#333',
          yAxisTitleColor: '#333',
          yAxisLabelColor: '#333',
          yAxisTickColor: '#333',
          yAxisLineColor: '#333',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
      }),
    },
    'neo-dark': {
      xyChart: varies({
        none: {
          backgroundColor: '#333',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
          dataLabelColor: undefined,
        },
        '{"xyChart":{"titleColor":"#123456","xAxisLineColor":"#abcdef","dataLabelColor":"#0a0b0c"}}':
          {
            backgroundColor: '#333',
            titleColor: '#123456',
            legendTextColor: '#e0dfdf',
            xAxisTitleColor: '#e0dfdf',
            xAxisLabelColor: '#e0dfdf',
            xAxisTickColor: '#e0dfdf',
            xAxisLineColor: '#abcdef',
            yAxisTitleColor: '#e0dfdf',
            yAxisLabelColor: '#e0dfdf',
            yAxisTickColor: '#e0dfdf',
            yAxisLineColor: '#e0dfdf',
            plotColorPalette:
              '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
            dataLabelColor: '#0a0b0c',
          },
        '{"xyChart":{"plotColorPalette":"#111111, #222222,#333333"}}': {
          backgroundColor: '#333',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette: '#111111, #222222,#333333',
        },
        '{"xyChart":{"plotColorPalette":"#444444,#555555","backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette: '#444444,#555555',
        },
        '{"xyChart":{"plotColorPalette":["#444444","#555555"],"backgroundColor":"#fefefe"}}': {
          backgroundColor: '#fefefe',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette: ['#444444', '#555555'],
        },
        '{"primaryTextColor":"#102030"}': {
          backgroundColor: '#333',
          titleColor: '#102030',
          legendTextColor: '#102030',
          xAxisTitleColor: '#102030',
          xAxisLabelColor: '#102030',
          xAxisTickColor: '#102030',
          xAxisLineColor: '#102030',
          yAxisTitleColor: '#102030',
          yAxisLabelColor: '#102030',
          yAxisTickColor: '#102030',
          yAxisLineColor: '#102030',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
        '{"background":"#fafafa"}': {
          backgroundColor: '#fafafa',
          titleColor: '#e0dfdf',
          legendTextColor: '#e0dfdf',
          xAxisTitleColor: '#e0dfdf',
          xAxisLabelColor: '#e0dfdf',
          xAxisTickColor: '#e0dfdf',
          xAxisLineColor: '#e0dfdf',
          yAxisTitleColor: '#e0dfdf',
          yAxisLabelColor: '#e0dfdf',
          yAxisTickColor: '#e0dfdf',
          yAxisLineColor: '#e0dfdf',
          plotColorPalette:
            '#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0',
        },
      }),
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

type Block = Readonly<Record<string, unknown>>;
type Vars = Readonly<Record<string, unknown>>;

/** What v12's XY chart drew with: the theme's `xyChart` over theme-default's (`xychartDb.ts:42`). */
function v12XyChart(theme: string, themeVariables?: object): Block {
  const fallback = v12Vars('default').xyChart as Block;
  const own = v12Vars(theme, themeVariables).xyChart as Block | undefined;
  return { ...fallback, ...own };
}

const VARS = xychart.theme.vars;
/**
 * v13's own variable, which v12 has no key for: labels outside the bars, which v12 drew in
 * `dataLabelColor` like the ones inside (D749). Compared with v12 on its own below.
 */
const OUTSIDE = 'xyChartDataLabelOutsideColor';
/**
 * Flat v13 name → v12's nested `xyChart` key (the table's `nested`, D335). v13's variables with
 * no nested key are not v12's: the bar outline and the line width (D909), which every theme with
 * a v12 oracle leaves at v12's drawing (`diagram-xychart` `theme/table.spec.ts`).
 */
const NESTED = Object.entries(VARS)
  .filter(([name, v]) => name !== OUTSIDE && v.nested !== undefined)
  .map(([name, v]) => [name, v.nested ?? ''] as const);
const PALETTE = 'xyChartPlotColorPalette';

const SECTION = xychart.theme.section!;

const v13Theme = async (name: ThemeName, themeVariables?: Vars): Promise<Theme> =>
  createTheme(await loadTheme(name), {
    cssVariables: false,
    diagram: xychart.theme,
    ...(themeVariables ? { themeVariables } : {}),
  });

/** A variable's v13 value, comparable with v12's. */
const v13Of = (t: Theme, name: string): string | undefined =>
  name === PALETTE ? paletteColours(t.palette(name)) : hex(t.value(name));
/** The value v12 drew a variable with, from its `xyChart` block. */
const v12Of = (block: Block, key: string, name: string): string | undefined =>
  name === PALETTE ? paletteColours(block[key]) : hex(block[key]);

/** Every variable where v13 differs from v12, by theme, with its decision. */
const D333B =
  'D333(b): v12’s block here sets no dataLabelColor, so it drew theme-default’s #131300; v13 takes the theme’s primaryTextColor';
const UNTHEMED: readonly ThemeName[] = ['redux', 'redux-color', 'neo'];
/** The dark themes whose v12 block also sets no dataLabelColor: v13 draws v12's ink (D749). */
const DARK_INK: readonly ThemeName[] = ['redux-dark', 'redux-dark-color', 'neo-dark'];
const DIFFERENCES: Readonly<Record<string, Readonly<Record<string, string>>>> = Object.fromEntries(
  UNTHEMED.map((t) => [t, { xyChartDataLabelColor: D333B }])
);

/** The variables whose v13 value is not v12's, in one theme. */
async function differing(name: ThemeName, themeVariables?: Vars): Promise<string[]> {
  const old = v12XyChart(name, themeVariables);
  const theme = await v13Theme(name, themeVariables);
  return NESTED.filter(([n, key]) => v13Of(theme, n) !== v12Of(old, key, n)).map(([n]) => n);
}

/**
 * Shared-variable overrides and the variables in which v13 differs from v12, with why. Since
 * D656 `default` keeps its block under both overrides, as v12's does. In the three dark themes of
 * D749 a dark author `primaryTextColor` reads on the light bars, so the labels take it where v12
 * kept `#131300`; so does the light text on an author's dark palette (the test above).
 */
const D749 =
  'D749: the labels take the canvas text where it reads on the first bar colour, else v12’s #131300';
const OVERRIDES: readonly {
  readonly theme: ThemeName;
  readonly vars: Vars;
  readonly differ: Readonly<Record<string, string>>;
}[] = DARK_INK.map((theme) => ({
  theme,
  vars: { primaryTextColor: '#102030' },
  differ: { xyChartDataLabelColor: D749 },
}));

describe('xychart theme variables against v12 12.2.0 (#513, D333(b), D335, D381, D540, D656, D749)', () => {
  it("covers v12's thirteen xyChart keys, each a flat xyChart variable nested under `xyChart`", () => {
    const keys = Object.keys(v12Vars('default').xyChart as Block).sort();
    expect(NESTED.map(([, key]) => key).sort()).toEqual(keys);
    expect(xychart.theme.section).toBe('xyChart');
    expect(NESTED.every(([n, key]) => n === flatName(SECTION, key))).toBe(true);
  });

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: every xychart variable is v12’s, apart from the listed differences',
    async (name) => {
      const listed = Object.keys(DIFFERENCES[name] ?? {});
      expect(await differing(name)).toEqual(listed);
      const old = v12XyChart(name);
      const theme = await v13Theme(name);
      const names = NESTED.filter(([n]) => !listed.includes(n));
      expect(Object.fromEntries(names.map(([n]) => [n, v13Of(theme, n)]))).toEqual(
        Object.fromEntries(names.map(([n, key]) => [n, v12Of(old, key, n)]))
      );
    }
  );

  it.each(UNTHEMED.map((n) => [n]))(
    '%s: data labels are #131300 in v12 and the theme’s primaryTextColor in v13 (D333(b))',
    async (name) => {
      expect(hex(v12XyChart(name).dataLabelColor)).toBe('#131300');
      expect((v12Vars(name).xyChart as Block).dataLabelColor).toBeUndefined();
      const theme = await v13Theme(name);
      expect(hex(theme.value('xyChartDataLabelColor'))).toBe(hex(theme.value('primaryTextColor')));
    }
  );

  it.each(DARK_INK.map((n) => [n]))(
    '%s: data labels are v12’s #131300, not the theme’s light primaryTextColor (D749)',
    async (name) => {
      expect((v12Vars(name).xyChart as Block).dataLabelColor).toBeUndefined();
      const theme = await v13Theme(name);
      expect(hex(theme.value('xyChartDataLabelColor'))).toBe(hex(v12XyChart(name).dataLabelColor));
      expect(hex(theme.value('primaryTextColor'))).not.toBe('#131300');
    }
  );

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: labels outside the bars are v12’s dataLabelColor, or the canvas text where v12 fell back to #131300 (D749)',
    async (name) => {
      const theme = await v13Theme(name);
      const fallback = (v12Vars(name).xyChart as Block).dataLabelColor === undefined;
      expect(hex(theme.value(OUTSIDE))).toBe(
        fallback ? hex(theme.value('primaryTextColor')) : hex(v12XyChart(name).dataLabelColor)
      );
      // An author's dataLabelColor colours both, as in v12; the outside key only the outside.
      const shared = await v13Theme(name, { xyChart: { dataLabelColor: '#0a0b0c' } });
      expect(hex(shared.value(OUTSIDE))).toBe('#0a0b0c');
      const own = await v13Theme(name, {
        xyChart: { dataLabelColor: '#0a0b0c', dataLabelOutsideColor: '#fefdfc' },
      });
      expect(hex(own.value(OUTSIDE))).toBe('#fefdfc');
      expect(hex(own.value('xyChartDataLabelColor'))).toBe('#0a0b0c');
    }
  );

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: an author `themeVariables.xyChart` object wins key by key, as in v12 (D335)',
    async (name) => {
      for (const nested of [
        { titleColor: '#123456', xAxisLineColor: '#abcdef', dataLabelColor: '#0a0b0c' },
        { plotColorPalette: '#111111, #222222,#333333' },
        { plotColorPalette: ['#444444', '#555555'], backgroundColor: '#fefefe' },
      ]) {
        const theme = await v13Theme(name, { xyChart: nested });
        // v12 split only a string; an array is v13's other form of the same list.
        const asV12 = Array.isArray(nested.plotColorPalette)
          ? { ...nested, plotColorPalette: nested.plotColorPalette.join(',') }
          : nested;
        const old = v12XyChart(name, { xyChart: asV12 });
        const listed = Object.keys(nested).map((k) => flatName(SECTION, k));
        for (const n of listed)
          expect(v13Of(theme, n), `${name} ${n}`).toBe(v12Of(old, VARS[n]!.nested!, n));
        // The keys not set keep the theme's values. In the dark themes of D749 the labels follow
        // the author's first bar colour: on these dark palettes they take the canvas text, where
        // v12 kept #131300.
        const differ = Object.keys(DIFFERENCES[name] ?? {}).filter((n) => !listed.includes(n));
        if (DARK_INK.includes(name) && 'plotColorPalette' in nested)
          differ.push('xyChartDataLabelColor');
        expect(await differing(name, { xyChart: nested }), JSON.stringify(nested)).toEqual(differ);
      }
    }
  );

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: a flat xychart variable wins over the nested key (D540)',
    async (name) => {
      const theme = await v13Theme(name, {
        xyChartTitleColor: '#ff0000',
        xyChartPlotColorPalette: ['#00ffff'],
        xyChart: { titleColor: '#00ff00', plotColorPalette: '#0000ff', legendTextColor: '#0000aa' },
      });
      expect(hex(theme.value('xyChartTitleColor'))).toBe('#ff0000');
      expect(theme.palette(PALETTE)).toEqual(['#00ffff']);
      expect(hex(theme.value('xyChartLegendTextColor'))).toBe('#0000aa');
    }
  );

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: shared primaryTextColor and background overrides, against v12 (D656)',
    async (name) => {
      for (const vars of [{ primaryTextColor: '#102030' }, { background: '#fafafa' }]) {
        const listed = OVERRIDES.find(
          (o) => o.theme === name && JSON.stringify(o.vars) === JSON.stringify(vars)
        );
        const want = [
          ...new Set([
            ...Object.keys(DIFFERENCES[name] ?? {}),
            ...Object.keys(listed?.differ ?? {}),
          ]),
        ];
        const got = await differing(name, vars);
        expect(got.sort(), `${name} ${JSON.stringify(vars)}`).toEqual(want.sort());
      }
    }
  );
});
