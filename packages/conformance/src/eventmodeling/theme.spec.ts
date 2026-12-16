/**
 * #611: the colours an event model draws with, against v12 12.2.0 in all eleven themes (D151:
 * v12 is the oracle) and base with `darkMode`, per D527 and D333(b).
 *
 * v12's paint of each of its 14 `em*` variables is what its renderer drew: the theme's resolved
 * `getThemeVariables()` value (only `default`, `dark`, `forest`, `neutral` and `base` set them,
 * `theme-*.js`), else the renderer's own fallback (`db.ts:290-326` for the kinds,
 * `renderer.ts:86,108-109,142` for the lanes, relations and heads; a relation's `visual.stroke` is
 * `#000`, `db.ts:623`). v13 reads event modeling's table (`theme/table.ts`) through core's
 * resolver. `emTextColor` is new in v13 (v12 left box and lane text to the page): it is checked
 * to be core's `textColor` instead.
 *
 * Colours compare per channel within 1.5 (v12 kept HSL fractions, v13 rounds to bytes). Every
 * value that differs is in `DIFFERENCES` with its decision, and the list has to match the
 * differences found exactly, so none is unlisted and none is stale:
 * - D527, the `dark` trait: `neo-dark`, `redux-dark` and `redux-dark-color` are dark themes that
 *   set no `em*`, so v12 drew them with the renderer's light fallbacks and `#000` relations; v13
 *   gives them `dark`'s values and `lineColor`.
 *
 * An author's flat `em*` variable is drawn as given in every theme, in both.
 */
import { createTheme, loadTheme, parseColor } from '@mermaid-js/core/theme';
import type { Rgba, Theme, ThemeName } from '@mermaid-js/core/theme';
import { eventmodeling } from '@mermaid-js/diagram-eventmodeling';
import { describe, expect, it } from 'vitest';
import { v12Table, varies, type V12Table, V12_THEME_NAMES } from '../v12-calls.ts';

/**
 * v12 12.2.0's resolved theme variables (`getConfig().themeVariables`) that this spec reads, per
 * theme, each value with no override and the overrides that change it (D654’s form); printed once
 * from v12 (#1613, D863).
 */
const V12_VARS: V12Table = {
  overrides: [
    '{"darkMode":true}',
    '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}',
  ],
  themes: {
    'redux-color': {
      emUiFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#102030',
      }),
      emUiStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#112131',
      }),
      emProcessorFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#122232',
      }),
      emProcessorStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#132333',
      }),
      emReadModelFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#142434',
      }),
      emReadModelStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#152535',
      }),
      emCommandFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#162636',
      }),
      emCommandStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#172737',
      }),
      emEventFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#182838',
      }),
      emEventStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#192939',
      }),
      emSwimlaneBackgroundOdd: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1a2a3a',
      }),
      emSwimlaneBackgroundStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1b2b3b',
      }),
      emRelationStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1c2c3c',
      }),
      emArrowhead: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1d2d3d',
      }),
    },
    redux: {
      emUiFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#102030',
      }),
      emUiStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#112131',
      }),
      emProcessorFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#122232',
      }),
      emProcessorStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#132333',
      }),
      emReadModelFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#142434',
      }),
      emReadModelStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#152535',
      }),
      emCommandFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#162636',
      }),
      emCommandStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#172737',
      }),
      emEventFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#182838',
      }),
      emEventStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#192939',
      }),
      emSwimlaneBackgroundOdd: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1a2a3a',
      }),
      emSwimlaneBackgroundStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1b2b3b',
      }),
      emRelationStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1c2c3c',
      }),
      emArrowhead: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1d2d3d',
      }),
    },
    'redux-dark': {
      emUiFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#102030',
      }),
      emUiStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#112131',
      }),
      emProcessorFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#122232',
      }),
      emProcessorStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#132333',
      }),
      emReadModelFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#142434',
      }),
      emReadModelStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#152535',
      }),
      emCommandFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#162636',
      }),
      emCommandStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#172737',
      }),
      emEventFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#182838',
      }),
      emEventStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#192939',
      }),
      emSwimlaneBackgroundOdd: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1a2a3a',
      }),
      emSwimlaneBackgroundStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1b2b3b',
      }),
      emRelationStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1c2c3c',
      }),
      emArrowhead: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1d2d3d',
      }),
    },
    'redux-dark-color': {
      emUiFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#102030',
      }),
      emUiStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#112131',
      }),
      emProcessorFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#122232',
      }),
      emProcessorStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#132333',
      }),
      emReadModelFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#142434',
      }),
      emReadModelStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#152535',
      }),
      emCommandFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#162636',
      }),
      emCommandStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#172737',
      }),
      emEventFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#182838',
      }),
      emEventStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#192939',
      }),
      emSwimlaneBackgroundOdd: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1a2a3a',
      }),
      emSwimlaneBackgroundStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1b2b3b',
      }),
      emRelationStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1c2c3c',
      }),
      emArrowhead: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1d2d3d',
      }),
    },
    default: {
      emUiFill: varies({
        none: 'white',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#102030',
      }),
      emUiStroke: varies({
        none: '#dbdada',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#112131',
      }),
      emProcessorFill: varies({
        none: '#edb3f6',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#122232',
      }),
      emProcessorStroke: varies({
        none: '#b88cbf',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#132333',
      }),
      emReadModelFill: varies({
        none: '#d3f1a2',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#142434',
      }),
      emReadModelStroke: varies({
        none: '#a3b732',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#152535',
      }),
      emCommandFill: varies({
        none: '#bcd6fe',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#162636',
      }),
      emCommandStroke: varies({
        none: '#679ac3',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#172737',
      }),
      emEventFill: varies({
        none: '#ffb778',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#182838',
      }),
      emEventStroke: varies({
        none: '#c19a0f',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#192939',
      }),
      emSwimlaneBackgroundOdd: varies({
        none: 'rgb(250,250,250)',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1a2a3a',
      }),
      emSwimlaneBackgroundStroke: varies({
        none: 'rgb(240,240,240)',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1b2b3b',
      }),
      emRelationStroke: varies({
        none: '#333333',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1c2c3c',
      }),
      emArrowhead: varies({
        none: '#333333',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1d2d3d',
      }),
    },
    dark: {
      emUiFill: varies({
        none: '#2d2d2d',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#102030',
      }),
      emUiStroke: varies({
        none: '#555',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#112131',
      }),
      emProcessorFill: varies({
        none: 'hsl(296.1290322581, 20.2614379085%, 40%)',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#122232',
      }),
      emProcessorStroke: varies({
        none: '#8a6d8c',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#132333',
      }),
      emReadModelFill: varies({
        none: 'hsl(98.6666666667, 33.3333333333%, 36.4705882353%)',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#142434',
      }),
      emReadModelStroke: varies({
        none: '#6d8c5c',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#152535',
      }),
      emCommandFill: varies({
        none: 'hsl(218.6666666667, 33.3333333333%, 36.4705882353%)',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#162636',
      }),
      emCommandStroke: varies({
        none: '#5c6d8c',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#172737',
      }),
      emEventFill: varies({
        none: 'hsl(32, 33.3333333333%, 36.4705882353%)',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#182838',
      }),
      emEventStroke: varies({
        none: '#8c755c',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#192939',
      }),
      emSwimlaneBackgroundOdd: varies({
        none: 'hsl(0, 0%, 25%)',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1a2a3a',
      }),
      emSwimlaneBackgroundStroke: varies({
        none: 'hsl(0, 0%, 32%)',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1b2b3b',
      }),
      emRelationStroke: varies({
        none: 'lightgrey',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1c2c3c',
      }),
      emArrowhead: varies({
        none: 'lightgrey',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1d2d3d',
      }),
    },
    forest: {
      emUiFill: varies({
        none: 'white',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#102030',
      }),
      emUiStroke: varies({
        none: '#dbdada',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#112131',
      }),
      emProcessorFill: varies({
        none: '#edb3f6',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#122232',
      }),
      emProcessorStroke: varies({
        none: '#b88cbf',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#132333',
      }),
      emReadModelFill: varies({
        none: '#d3f1a2',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#142434',
      }),
      emReadModelStroke: varies({
        none: '#a3b732',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#152535',
      }),
      emCommandFill: varies({
        none: '#bcd6fe',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#162636',
      }),
      emCommandStroke: varies({
        none: '#679ac3',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#172737',
      }),
      emEventFill: varies({
        none: '#ffb778',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#182838',
      }),
      emEventStroke: varies({
        none: '#c19a0f',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#192939',
      }),
      emSwimlaneBackgroundOdd: varies({
        none: 'rgb(250,250,250)',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1a2a3a',
      }),
      emSwimlaneBackgroundStroke: varies({
        none: 'rgb(240,240,240)',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1b2b3b',
      }),
      emRelationStroke: varies({
        none: '#000000',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1c2c3c',
      }),
      emArrowhead: varies({
        none: '#000000',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1d2d3d',
      }),
    },
    neutral: {
      emUiFill: varies({
        none: 'white',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#102030',
      }),
      emUiStroke: varies({
        none: '#dbdada',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#112131',
      }),
      emProcessorFill: varies({
        none: '#edb3f6',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#122232',
      }),
      emProcessorStroke: varies({
        none: '#b88cbf',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#132333',
      }),
      emReadModelFill: varies({
        none: '#d3f1a2',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#142434',
      }),
      emReadModelStroke: varies({
        none: '#a3b732',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#152535',
      }),
      emCommandFill: varies({
        none: '#bcd6fe',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#162636',
      }),
      emCommandStroke: varies({
        none: '#679ac3',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#172737',
      }),
      emEventFill: varies({
        none: '#ffb778',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#182838',
      }),
      emEventStroke: varies({
        none: '#c19a0f',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#192939',
      }),
      emSwimlaneBackgroundOdd: varies({
        none: 'rgb(250,250,250)',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1a2a3a',
      }),
      emSwimlaneBackgroundStroke: varies({
        none: 'rgb(240,240,240)',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1b2b3b',
      }),
      emRelationStroke: varies({
        none: '#666',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1c2c3c',
      }),
      emArrowhead: varies({
        none: '#666',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1d2d3d',
      }),
    },
    base: {
      emUiFill: varies({
        none: 'white',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#102030',
      }),
      emUiStroke: varies({
        none: '#dbdada',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#112131',
      }),
      emProcessorFill: varies({
        none: '#edb3f6',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#122232',
      }),
      emProcessorStroke: varies({
        none: '#b88cbf',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#132333',
      }),
      emReadModelFill: varies({
        none: '#d3f1a2',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#142434',
      }),
      emReadModelStroke: varies({
        none: '#a3b732',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#152535',
      }),
      emCommandFill: varies({
        none: '#bcd6fe',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#162636',
      }),
      emCommandStroke: varies({
        none: '#679ac3',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#172737',
      }),
      emEventFill: varies({
        none: '#ffb778',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#182838',
      }),
      emEventStroke: varies({
        none: '#c19a0f',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#192939',
      }),
      emSwimlaneBackgroundOdd: varies({
        none: 'rgb(250,250,250)',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1a2a3a',
      }),
      emSwimlaneBackgroundStroke: varies({
        none: 'rgb(240,240,240)',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1b2b3b',
      }),
      emRelationStroke: varies({
        none: '#0b0b0b',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1c2c3c',
      }),
      emArrowhead: varies({
        none: '#0b0b0b',
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1d2d3d',
      }),
    },
    neo: {
      emUiFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#102030',
      }),
      emUiStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#112131',
      }),
      emProcessorFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#122232',
      }),
      emProcessorStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#132333',
      }),
      emReadModelFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#142434',
      }),
      emReadModelStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#152535',
      }),
      emCommandFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#162636',
      }),
      emCommandStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#172737',
      }),
      emEventFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#182838',
      }),
      emEventStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#192939',
      }),
      emSwimlaneBackgroundOdd: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1a2a3a',
      }),
      emSwimlaneBackgroundStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1b2b3b',
      }),
      emRelationStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1c2c3c',
      }),
      emArrowhead: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1d2d3d',
      }),
    },
    'neo-dark': {
      emUiFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#102030',
      }),
      emUiStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#112131',
      }),
      emProcessorFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#122232',
      }),
      emProcessorStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#132333',
      }),
      emReadModelFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#142434',
      }),
      emReadModelStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#152535',
      }),
      emCommandFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#162636',
      }),
      emCommandStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#172737',
      }),
      emEventFill: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#182838',
      }),
      emEventStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#192939',
      }),
      emSwimlaneBackgroundOdd: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1a2a3a',
      }),
      emSwimlaneBackgroundStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1b2b3b',
      }),
      emRelationStroke: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1c2c3c',
      }),
      emArrowhead: varies({
        none: undefined,
        '{"emUiFill":"#102030","emUiStroke":"#112131","emProcessorFill":"#122232","emProcessorStroke":"#132333","emReadModelFill":"#142434","emReadModelStroke":"#152535","emCommandFill":"#162636","emCommandStroke":"#172737","emEventFill":"#182838","emEventStroke":"#192939","emSwimlaneBackgroundOdd":"#1a2a3a","emSwimlaneBackgroundStroke":"#1b2b3b","emRelationStroke":"#1c2c3c","emArrowhead":"#1d2d3d"}':
          '#1d2d3d',
      }),
    },
  },
};

const v12Vars = v12Table('v12Vars', V12_VARS);

/** v12's renderer fallback for each variable, used where the theme sets none. */
const V12_FALLBACK: Readonly<Record<string, string>> = {
  emUiFill: 'white',
  emUiStroke: '#dbdada',
  emProcessorFill: '#edb3f6',
  emProcessorStroke: '#b88cbf',
  emReadModelFill: '#d3f1a2',
  emReadModelStroke: '#a3b732',
  emCommandFill: '#bcd6fe',
  emCommandStroke: '#679ac3',
  emEventFill: '#ffb778',
  emEventStroke: '#c19a0f',
  emSwimlaneBackgroundOdd: 'rgb(250,250,250)',
  emSwimlaneBackgroundStroke: 'rgb(240,240,240)',
  emRelationStroke: '#000',
  emArrowhead: '#000000',
};
const V12_NAMES = Object.keys(V12_FALLBACK);

/** A theme to compare: one of the eleven, or base with the author's `darkMode`. */
interface Case {
  readonly label: string;
  readonly theme: ThemeName;
  readonly vars?: Readonly<Record<string, unknown>>;
}
const CASES: readonly Case[] = [
  ...V12_THEME_NAMES.map((theme) => ({ label: theme, theme })),
  { label: 'base+darkMode', theme: 'base', vars: { darkMode: true } },
];

/** What v12's renderer drew for `name`: the theme's value, else its fallback. */
function v12Paint(vars: Record<string, unknown>, name: string): Rgba | undefined {
  const v = vars[name];
  return parseColor(typeof v === 'string' && v !== '' ? v : V12_FALLBACK[name]!);
}

async function v13Theme(
  name: ThemeName,
  themeVariables?: Readonly<Record<string, unknown>>
): Promise<Theme> {
  return createTheme(await loadTheme(name), {
    diagram: eventmodeling.theme,
    cssVariables: false,
    ...(themeVariables ? { themeVariables } : {}),
  });
}

const near = (a: Rgba | undefined, b: Rgba | undefined): boolean =>
  a !== undefined && b !== undefined && [0, 1, 2].every((i) => Math.abs(a[i]! - b[i]!) <= 1.5);

/** The variables of one theme whose v13 paint is not v12's. */
async function differing(c: Case, extra?: Readonly<Record<string, unknown>>): Promise<string[]> {
  const given = c.vars || extra ? { ...c.vars, ...extra } : undefined;
  const vars = v12Vars(c.theme, given);
  const theme = await v13Theme(c.theme, given);
  return V12_NAMES.filter((n) => !near(theme.rgba(n), v12Paint(vars, n)));
}

const D527_DARK =
  'D527: a dark theme that sets no em*, which v12 drew with its light fallbacks and #000 relations; v13 takes v12 dark’s values and lineColor';
/** The dark themes v12 gave no `em*` variables. */
const DARK_UNSET = ['neo-dark', 'redux-dark', 'redux-dark-color'];

/** `theme/variable` → the decision that makes v13 draw it differently from v12. */
const DIFFERENCES: Readonly<Record<string, string>> = Object.fromEntries(
  DARK_UNSET.flatMap((t) => V12_NAMES.map((n) => [`${t}/${n}`, D527_DARK]))
);

/**
 * New in v13 (D909): what v12's renderer wrote as literals (`rx 3`, lines 1 wide, bold names and
 * lane labels with no letter spacing), by variable. v12 had no variable for them, so each v12
 * theme resolves v12's literal.
 */
const V13_LITERALS = [
  'emBoxRadius',
  'emSwimlaneRadius',
  'emBoxStrokeWidth',
  'emRelationStrokeWidth',
  'emNameFontWeight',
  'emSwimlaneLabelFontWeight',
  'emSwimlaneLabelLetterSpacing',
];
const V12_LITERALS = ['3', '3', '1', '1', 'bold', 'bold', '0'];
/** New in v13 (D909): a lane label's ink and size, and what v12 drew it in. */
const V13_LANE_LABEL = { emSwimlaneLabelColor: 'emTextColor', emSwimlaneLabelFontSize: 'fontSize' };

describe('event modeling colours against v12 12.2.0 (#611, D527, D333)', () => {
  it('compares v12’s 14 variables, and the table has them plus v13’s own', () => {
    expect(V12_NAMES).toHaveLength(14);
    expect(Object.keys(eventmodeling.theme.vars).sort()).toEqual(
      [...V12_NAMES, 'emTextColor', ...V13_LITERALS, ...Object.keys(V13_LANE_LABEL)].sort()
    );
    // Flat only: v12 read no nested section (D527).
    expect(eventmodeling.theme.section).toBeUndefined();
  });

  it('differs from v12 only where a decision says so, in all eleven themes and base+darkMode', async () => {
    const found: string[] = [];
    for (const c of CASES) for (const n of await differing(c)) found.push(`${c.label}/${n}`);
    expect(found.sort()).toEqual(Object.keys(DIFFERENCES).sort());
  });

  it.each(DARK_UNSET.map((n) => [n]))(
    '%s: v13 draws v12 dark’s values, so the listed difference is D527’s (not another)',
    async (name) => {
      const dark = v12Vars('classic-dark');
      const theme = await v13Theme(name as ThemeName);
      // The kinds and lanes are `dark`'s exactly (the lanes as lighten(background) of each
      // theme's own background, which is dark's in neo-dark only, so lanes are left out here).
      const kinds = V12_NAMES.filter((n) => !/Swimlane|Relation|Arrowhead/.test(n));
      for (const n of kinds) expect(near(theme.rgba(n), v12Paint(dark, n)), n).toBe(true);
      for (const n of ['emRelationStroke', 'emArrowhead'])
        expect(theme.value(n)).toBe(theme.value('lineColor'));
    }
  );

  it.each(CASES.map((c) => [c.label, c]))(
    '%s: emTextColor, new in v13, is core’s textColor (D527)',
    async (_label, c) => {
      const theme = await v13Theme(c.theme, c.vars);
      expect(theme.value('emTextColor')).toBe(theme.value('textColor'));
    }
  );

  it.each(CASES.map((c) => [c.label, c]))(
    '%s: the sizes, radii and weights that are variables in v13 are v12’s literals (D909)',
    async (_label, c) => {
      const theme = await v13Theme(c.theme, c.vars);
      expect(V13_LITERALS.map((n) => theme.value(n))).toEqual(V12_LITERALS);
      for (const [name, source] of Object.entries(V13_LANE_LABEL))
        expect(theme.value(name), name).toBe(theme.value(source));
    }
  );

  // v12 merges an author's `themeVariables` over the theme's: `this.em… || …` keeps an author's
  // value, and the renderer reads it before its fallback.
  const AUTHOR = Object.fromEntries(
    V12_NAMES.map((n, i) => [n, `#${(0x102030 + i * 0x010101).toString(16)}`])
  );

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: an author’s flat em* variables are drawn as given, as in v12',
    async (name) => {
      expect(await differing({ label: name, theme: name }, AUTHOR)).toEqual([]);
      const theme = await v13Theme(name, { ...AUTHOR, emTextColor: '#abcdef' });
      for (const [n, v] of Object.entries(AUTHOR)) expect(theme.value(n)).toBe(v);
      expect(theme.value('emTextColor')).toBe('#abcdef');
    }
  );

  it.each(V12_THEME_NAMES.map((n) => [n]))(
    '%s: overriding emRelationStroke alone recolours emArrowhead; explicit emArrowhead wins (D814)',
    async (name) => {
      const inherited = await v13Theme(name, { emRelationStroke: '#ff0000' });
      expect(inherited.value('emRelationStroke')).toBe('#ff0000');
      expect(inherited.value('emArrowhead')).toBe('#ff0000');

      const explicit = await v13Theme(name, {
        emRelationStroke: '#ff0000',
        emArrowhead: '#00aa00',
      });
      expect(explicit.value('emRelationStroke')).toBe('#ff0000');
      expect(explicit.value('emArrowhead')).toBe('#00aa00');
    }
  );
});
