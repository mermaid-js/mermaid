import type { DiagramThemeVarDef } from '@mermaid-js/core/theme';
import { PEER_SLOTS } from '../layout/metrics.ts';

/** `usedBy` of every row: treemap reads them all. */
const TREEMAP: readonly string[] = ['treemap'];

/**
 * The treemap's theme variables (spec #428, D406, D407; not core's, R-PERF-8):
 *
 * - `cScalePeer0`–`cScalePeer11` (D406): v12's section strokes, one colour per `cScale` slot,
 *   under v12's numbered names so an author's `themeVariables.cScalePeer3` still sets slot 3.
 *   Only treemap reads them; the table derives each from its `cScale` slot.
 * - `treemapTitleColor` and `treemapTitleFontSize` (D407): v12's `.treemapTitle` fill and size,
 *   also set by `themeVariables.treemap.titleColor` / `.titleFontSize` (D335, D540: key by key,
 *   the flat name wins).
 * - `treemapLeafLabelColor` (D898): the ink of every leaf's label and value, also set by
 *   `themeVariables.treemap.leafLabelColor`. v12 has no such variable.
 * - `cScaleLeafLabel0`–`cScaleLeafLabel11` (D898): the ink of a leaf drawn on `cScale<n>`,
 *   inside a section. The table derives each; an author's `treemapLeafLabelColor` sets them all.
 *
 * - D909: `treemapTinted` turns on "tint and outline": a section fills
 *   `treemapSectionFill<n>` and a leaf `treemapLeafFill<n>`, both outlined in `cScalePeer<n>`,
 *   with section labels in `treemapSectionLabelColor`. The rects' stroke widths and opacities are tokens whose
 *   base values are v12's (`layout/metrics.ts`). v12 has none of these.
 *
 * `pnpm gen:theme` writes `generated/variables.ts` from them.
 */

const token = (alias: string, kind: 'length' | 'opacity' | 'flag'): DiagramThemeVarDef => ({
  alias,
  kind,
  usedBy: TREEMAP,
});

const perSlot = (name: string, alias: string): Record<string, DiagramThemeVarDef> =>
  Object.fromEntries(
    Array.from({ length: PEER_SLOTS }, (_, i) => [
      `${name}${i}`,
      { alias: `${alias}${i}`, kind: 'color', usedBy: TREEMAP } satisfies DiagramThemeVarDef,
    ])
  );

export const THEME_VARIABLES: Readonly<Record<string, DiagramThemeVarDef>> = {
  ...Object.fromEntries(
    Array.from({ length: PEER_SLOTS }, (_, i) => [
      `cScalePeer${i}`,
      { alias: `tmp${i}`, kind: 'color', usedBy: TREEMAP } satisfies DiagramThemeVarDef,
    ])
  ),
  ...Object.fromEntries(
    Array.from({ length: PEER_SLOTS }, (_, i) => [
      `cScaleLeafLabel${i}`,
      { alias: `tmi${i}`, kind: 'color', usedBy: TREEMAP } satisfies DiagramThemeVarDef,
    ])
  ),
  treemapTitleColor: { alias: 'tmc', kind: 'color', usedBy: TREEMAP, nested: 'titleColor' },
  treemapTitleFontSize: {
    alias: 'tms',
    kind: 'length',
    usedBy: TREEMAP,
    nested: 'titleFontSize',
  },
  treemapLeafLabelColor: {
    alias: 'tml',
    kind: 'color',
    usedBy: TREEMAP,
    nested: 'leafLabelColor',
  },
  treemapTinted: token('tmt', 'flag'),
  treemapSectionLabelColor: { alias: 'tmsl', kind: 'color', usedBy: TREEMAP },
  treemapSectionStrokeWidth: token('tmsw', 'length'),
  treemapLeafStrokeWidth: token('tmlw', 'length'),
  treemapSectionFillOpacity: token('tmso', 'opacity'),
  treemapSectionStrokeOpacity: token('tmsp', 'opacity'),
  treemapLeafFillOpacity: token('tmlo', 'opacity'),
  ...perSlot('treemapSectionFill', 'tmf'),
  ...perSlot('treemapLeafFill', 'tme'),
};
