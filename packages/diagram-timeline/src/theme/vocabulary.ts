import type { DiagramThemeVarDef } from '@mermaid-js/core/theme';

/**
 * The timeline's theme variables (spec #414 T1, D331): its box geometry (spec #291, D227), moved
 * out of core with their aliases. `pnpm gen:theme` writes `generated/variables.ts` from them.
 *
 * D909: `timelineTintedBoxes` turns on "tint and outline": a box in palette slot `n` (0 to 11)
 * fills `timelineSlotFill<n>` with a `timelineSlotBorder<n>` outline and `timelineSlotLabel<n>`
 * text (`textColor`, or the author's `cScaleLabel<n>`), the axis, connectors and arrowheads in
 * `lineColor`. An author's `cScale<n>` overrides `timelineSlotFill<n>` and `timelineSlotBorder<n>`.
 */

const TIMELINE: readonly string[] = ['timeline'];

const perSlot = (name: string, alias: string): [string, DiagramThemeVarDef][] =>
  Array.from({ length: 12 }, (_, n) => [
    `${name}${n}`,
    { alias: `${alias}${n}`, kind: 'color', usedBy: TIMELINE },
  ]);

export const THEME_VARIABLES: Readonly<Record<string, DiagramThemeVarDef>> = {
  // The top corner of a box.
  timelineRadius: { alias: 'tlr', kind: 'length', usedBy: ['timeline'] },
  // The label offset below a box's top (sections and periods).
  timelineLabelOffset: { alias: 'tlo', kind: 'padding', usedBy: ['timeline'] },
  // The extra offset of event labels.
  timelineEventLabelShift: { alias: 'tle', kind: 'length', usedBy: ['timeline'] },
  // Whether boxes take the `cScale` palettes.
  timelineScaleColors: { alias: 'tls', kind: 'flag', usedBy: ['timeline'] },
  // Whether boxes are "tint and outline" (D909), following author `cScale` / `cScaleLabel` overrides.
  timelineTintedBoxes: { alias: 'tlt', kind: 'flag', usedBy: TIMELINE },
  ...Object.fromEntries(perSlot('timelineSlotFill', 'tlf')),
  ...Object.fromEntries(perSlot('timelineSlotBorder', 'tlb')),
  ...Object.fromEntries(perSlot('timelineSlotLabel', 'tll')),
};
