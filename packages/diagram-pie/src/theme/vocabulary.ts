import type { DiagramThemeVarDef } from '@mermaid-js/core/theme';

/** `usedBy` of every row: pie reads them all. */
const PIE: readonly string[] = ['pie'];

/**
 * The pie chart's theme variables (#325, v12 names; spec #414 T1, D331), moved out of core with
 * their aliases: the slot colours `pie1`–`pie12`, the texts, the strokes and the slice opacity.
 * `pnpm gen:theme` writes `generated/variables.ts` from them.
 */
export const THEME_VARIABLES: Readonly<Record<string, DiagramThemeVarDef>> = {
  pie1: { alias: 'pi1', kind: 'color', usedBy: PIE },
  pie2: { alias: 'pi2', kind: 'color', usedBy: PIE },
  pie3: { alias: 'pi3', kind: 'color', usedBy: PIE },
  pie4: { alias: 'pi4', kind: 'color', usedBy: PIE },
  pie5: { alias: 'pi5', kind: 'color', usedBy: PIE },
  pie6: { alias: 'pi6', kind: 'color', usedBy: PIE },
  pie7: { alias: 'pi7', kind: 'color', usedBy: PIE },
  pie8: { alias: 'pi8', kind: 'color', usedBy: PIE },
  pie9: { alias: 'pi9', kind: 'color', usedBy: PIE },
  pie10: { alias: 'pi10', kind: 'color', usedBy: PIE },
  pie11: { alias: 'pi11', kind: 'color', usedBy: PIE },
  pie12: { alias: 'pi12', kind: 'color', usedBy: PIE },
  pieTitleTextSize: { alias: 'pts', kind: 'length', usedBy: PIE },
  pieTitleTextColor: { alias: 'ptc', kind: 'color', usedBy: PIE },
  pieSectionTextSize: { alias: 'pss', kind: 'length', usedBy: PIE },
  pieSectionTextColor: { alias: 'psc', kind: 'color', usedBy: PIE },
  pieLegendTextSize: { alias: 'pls', kind: 'length', usedBy: PIE },
  pieLegendTextColor: { alias: 'plc', kind: 'color', usedBy: PIE },
  pieStrokeColor: { alias: 'pkc', kind: 'color', usedBy: PIE },
  pieStrokeWidth: { alias: 'pkw', kind: 'length', usedBy: PIE },
  pieOuterStrokeColor: { alias: 'poc', kind: 'color', usedBy: PIE },
  pieOuterStrokeWidth: { alias: 'pow', kind: 'length', usedBy: PIE },
  pieOpacity: { alias: 'pop', kind: 'opacity', usedBy: PIE },
  // D909, set by the `indigo` family only: each slot's own outline, on its slice and its legend
  // swatch, and the swatch's outline width. Where a theme sets no `pieStroke<n>`, a slice takes
  // `pieStrokeColor` and a swatch its fill at the SVG default width (v12).
  // The outer circle of a pie with no slice to draw, where a theme hides the outer circle (D909).
  pieEmptyStrokeColor: { alias: 'pkz', kind: 'color', usedBy: PIE },
  pieStroke1: { alias: 'pk1', kind: 'color', usedBy: PIE },
  pieStroke2: { alias: 'pk2', kind: 'color', usedBy: PIE },
  pieStroke3: { alias: 'pk3', kind: 'color', usedBy: PIE },
  pieStroke4: { alias: 'pk4', kind: 'color', usedBy: PIE },
  pieStroke5: { alias: 'pk5', kind: 'color', usedBy: PIE },
  pieStroke6: { alias: 'pk6', kind: 'color', usedBy: PIE },
  pieStroke7: { alias: 'pk7', kind: 'color', usedBy: PIE },
  pieStroke8: { alias: 'pk8', kind: 'color', usedBy: PIE },
  pieStroke9: { alias: 'pk9', kind: 'color', usedBy: PIE },
  pieStroke10: { alias: 'pk10', kind: 'color', usedBy: PIE },
  pieStroke11: { alias: 'pk11', kind: 'color', usedBy: PIE },
  pieStroke12: { alias: 'pk12', kind: 'color', usedBy: PIE },
  pieLegendStrokeWidth: { alias: 'plw', kind: 'length', usedBy: PIE },
};
