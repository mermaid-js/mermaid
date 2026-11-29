/**
 * The JSON diagram's theme table (`DiagramPlugin.theme`, D331, D795), keyed by nothing but the
 * palettes and the shared variables, never by a theme name (D152).
 *
 * - **Header fill and border** go by the box's depth: slot `n` of `bkgColorArray` and
 *   `borderColorArray` where the theme (or the author) carries the palette, else one header
 *   fill (`clusterBkg`) and the monochrome border (`primaryBorderColor`).
 * - **Text colours** are redux-color's (D795) wherever they read on the box: `contrast()` keeps
 *   each one that meets AA on `jsonBoxBkg` and takes `textColor` where it does not, so a dark
 *   theme stays readable until it gets values of its own (#1529).
 */
import type { DiagramThemeTable } from '@mermaid-js/core/theme';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

export const theme: DiagramThemeTable = {
  vars: THEME_VARIABLE_TABLE,
  rules: {
    light: {
      jsonHeaderBkg0: 'slot(bkgColorArray, 0, clusterBkg)',
      jsonBorder0: 'slot(borderColorArray, 0, primaryBorderColor)',
      jsonBoxBkg: 'mainBkg',
      jsonRowSeparator: 'mix(jsonBoxBkg, primaryBorderColor, 12%)',
      jsonKeyColor: 'contrast(jsonBoxBkg, #4b48c9, textColor)',
      jsonStringColor: 'primaryTextColor',
      jsonNumberColor: 'contrast(jsonBoxBkg, #b4530a, textColor)',
      jsonBooleanColor: 'contrast(jsonBoxBkg, #0b7a5c, textColor)',
      jsonNullColor: 'contrast(jsonBoxBkg, #6b6880, textColor)',
      jsonSummaryColor: 'contrast(jsonBoxBkg, #5c5a72, textColor)',
    },
  },
};
