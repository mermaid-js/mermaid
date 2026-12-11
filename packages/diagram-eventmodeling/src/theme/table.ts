/**
 * Event modeling's own theme table, `DiagramPlugin.theme` (spec #527 Q7, D527; D331, spec #414
 * T0a, `v13/docs/agents/runs/414/CONTRACT.md`): v12's 14 flat `em*` variables and
 * `emTextColor`, keyed by theme trait, never by theme name, with no nested section (v12 read
 * none):
 *
 * - **light** (every family): v12 `default`'s literals (`theme-default.js:457-470`, the same in
 *   `forest`, `neutral` and `base`), relations in `canvasLineColor` (the theme's `lineColor`,
 *   which `default` and `dark` pin as v12 does, D656), arrowheads inheriting `emRelationStroke`
 *   (D814), text in `textColor`.
 * - **dark** (a dark theme's own trait, not the author's `darkMode`, which v12's literals did not
 *   follow): v12 `dark`'s values (`theme-dark.js:419-433`): `#2d2d2d`/`#555` for UI, the kind
 *   hues `lighten(…, 10)` as literals, lanes `lighten(background, 5)` and `(…, 12)`; relations
 *   stay on `canvasLineColor` and arrowheads inherit `emRelationStroke` (D814).
 *
 * The redux and neo families take the classic entries (`fallback: 'classic'`), so `neo-dark`,
 * `redux-dark` and `redux-dark-color` take the dark ones, where v12 drew those six themes with
 * `default`'s pastels and `#000` arrows (no `em*` there): T5 lists each in `DIFFERENCES`
 * (D333(b)).
 *
 * The sizes, radii and weights v12 wrote as literals are tokens of the classic entry (`V12_TOKENS`),
 * so every family draws them as v12 did until its own entry says otherwise. The indigo family
 * does (`INDIGO`, D909).
 */
import type { DiagramThemeFamily, DiagramThemeTable } from '@mermaid-js/core/theme';
import { slotOutline, slotTint } from '@mermaid-js/shared/theme/tint';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

/** v12's literals (`renderer.ts`): `rx 3`, lines 1 wide, bold names and lane labels. */
const V12_TOKENS = {
  emBoxRadius: 3,
  emSwimlaneRadius: 3,
  emBoxStrokeWidth: 1,
  emRelationStrokeWidth: 1,
  emNameFontWeight: 'bold',
  emSwimlaneLabelFontWeight: 'bold',
  emSwimlaneLabelLetterSpacing: 0,
} as const;

/** The palette slots of the three kinds that take a colour in the indigo family (D909). */
const COMMAND_SLOT = 10;
const EVENT_SLOT = 2;
const READ_MODEL_SLOT = 4;

/**
 * The indigo family (D909), over the classic entries. A screen and a processor are the theme's
 * box (`mainBkg`, `nodeBorder`); a command, an event and a read model are tint and outline in
 * sky, orange and green. Rounder boxes and lanes, lines 1.5 wide, names in the normal weight,
 * and small, spaced lane labels in a muted ink on a lane tuned by eye for each page (literals).
 */
const INDIGO: DiagramThemeFamily = {
  fallback: 'redux',
  rules: {
    emUiFill: 'mainBkg',
    emUiStroke: 'nodeBorder',
    emProcessorFill: 'mainBkg',
    emProcessorStroke: 'nodeBorder',
    emCommandFill: slotTint(COMMAND_SLOT),
    emCommandStroke: slotOutline(COMMAND_SLOT),
    emEventFill: slotTint(EVENT_SLOT),
    emEventStroke: slotOutline(EVENT_SLOT),
    emReadModelFill: slotTint(READ_MODEL_SLOT),
    emReadModelStroke: slotOutline(READ_MODEL_SLOT),
    emSwimlaneBackgroundOdd: '#fafafc',
    emSwimlaneBackgroundStroke: '#e9eaf4',
    emSwimlaneLabelColor: '#5b5e78',
  },
  tokens: {
    emBoxRadius: 8,
    emSwimlaneRadius: 10,
    emBoxStrokeWidth: 1.5,
    emRelationStrokeWidth: 1.5,
    emNameFontWeight: 'normal',
    emSwimlaneLabelFontSize: 12,
    emSwimlaneLabelFontWeight: 600,
    emSwimlaneLabelLetterSpacing: 0.4,
  },
  dark: {
    rules: {
      emSwimlaneBackgroundOdd: '#191a28',
      emSwimlaneBackgroundStroke: '#2a2c45',
      emSwimlaneLabelColor: '#a9acd0',
    },
  },
};

export const theme: DiagramThemeTable = {
  vars: THEME_VARIABLE_TABLE,
  rules: {
    light: {
      emUiFill: '#ffffff',
      emUiStroke: '#dbdada',
      emProcessorFill: '#edb3f6',
      emProcessorStroke: '#b88cbf',
      emReadModelFill: '#d3f1a2',
      emReadModelStroke: '#a3b732',
      emCommandFill: '#bcd6fe',
      emCommandStroke: '#679ac3',
      emEventFill: '#ffb778',
      emEventStroke: '#c19a0f',
      emSwimlaneBackgroundOdd: '#fafafa',
      emSwimlaneBackgroundStroke: '#f0f0f0',
      emRelationStroke: 'canvasLineColor',
      emArrowhead: 'emRelationStroke',
      emTextColor: 'textColor',
      // A lane label is the text, at the theme's font size, unless a family says otherwise.
      emSwimlaneLabelColor: 'emTextColor',
      emSwimlaneLabelFontSize: 'fontSize',
    },
  },
  families: {
    classic: {
      tokens: V12_TOKENS,
      dark: {
        // Rules, not values, although each is a literal: a value beats every rule, and so would
        // beat the rules of a family that falls back to this one (indigo's kind colours).
        rules: {
          emUiFill: '#2d2d2d',
          emUiStroke: '#555555',
          // khroma's lighten(#5a3d5c, 10) and the others: hsl(296.13, 20.26%, 40%) and so on.
          emProcessorFill: '#78517b',
          emProcessorStroke: '#8a6d8c',
          emReadModelFill: '#547c3e',
          emReadModelStroke: '#6d8c5c',
          emCommandFill: '#3e547c',
          emCommandStroke: '#5c6d8c',
          emEventFill: '#7c5f3e',
          emEventStroke: '#8c755c',
          emSwimlaneBackgroundOdd: 'lightenHsl(background, 5%)',
          emSwimlaneBackgroundStroke: 'lightenHsl(background, 12%)',
        },
      },
    },
    redux: { fallback: 'classic' },
    indigo: INDIGO,
    neo: { fallback: 'classic' },
  },
};
