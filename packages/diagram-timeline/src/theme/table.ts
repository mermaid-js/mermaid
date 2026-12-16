import type { DiagramThemeTable } from '@mermaid-js/core/theme';
import { slotOutline, slotTint } from '@mermaid-js/shared/theme/tint';
import { THEME_VARIABLE_TABLE } from './generated/variables.ts';

/** A rule for each palette slot's fill, outline and label ink (slots 0 to 11). */
const perSlot = (
  fill: (n: number) => string,
  border: (n: number) => string,
  label: (n: number) => string
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Array.from({ length: 12 }, (_, n) => n).flatMap((n) => [
      [`timelineSlotFill${n}`, fill(n)],
      [`timelineSlotBorder${n}`, border(n)],
      [`timelineSlotLabel${n}`, label(n)],
    ])
  );

/**
 * A box of slot `n` before D909, where the theme carries no fill palette (v12 redux): `mainBkg`
 * with the border palette's slot as its outline, `nodeBorder` where there is no such palette.
 */
const PLAIN = perSlot(
  () => 'mainBkg',
  (n) => `slot(borderColorArray, ${n}, nodeBorder)`,
  () => 'textColor'
);

/**
 * D909 "tint and outline" for palette slot `n`: the slot's pale fill and its outline, with
 * `textColor` labels. An author's `cScale<n>` paints both fill and outline, and `cScaleLabel<n>`
 * paints the label (#9377).
 */
const TINTS = perSlot(
  (n) => `ifSet(cScale${n}, ${slotTint(n)})`,
  (n) => `ifSet(cScale${n}, ${slotOutline(n)})`,
  (n) => `ifSet(cScaleLabel${n}, textColor)`
);

/**
 * The timeline's theme table (`DiagramPlugin.theme`, D331, spec #414 T1): its geometry by family.
 *
 * - **redux** (v12 `svgDraw.js` and `styles.js` for the redux family's names): square corners,
 *   labels `padding` below the top (events `padding / 2 + 3`), and the `mainBkg` / `nodeBorder`
 *   paint with the border palette and the theme's shadow.
 * - **indigo** (D909): redux geometry with "tint and outline" boxes: a box fills its slot's pale
 *   tint with the slot's outline, events as periods; text in `textColor`, lines in `lineColor`.
 * - **classic**, also the neo themes' (D227: v12 `theme: neo` drew classic timeline geometry):
 *   top corners 5, labels `padding / 2` below the top, `cScale` fills with a `cScaleInv` rule.
 */
export const theme: DiagramThemeTable = {
  vars: THEME_VARIABLE_TABLE,
  rules: { light: PLAIN },
  families: {
    classic: {
      tokens: {
        timelineRadius: 5,
        timelineLabelOffset: '0.5 * padding',
        timelineEventLabelShift: 0,
        timelineScaleColors: true,
        timelineTintedBoxes: false,
      },
    },
    redux: {
      tokens: {
        timelineRadius: 0,
        timelineLabelOffset: 'padding',
        timelineEventLabelShift: 3,
        timelineScaleColors: false,
        timelineTintedBoxes: false,
      },
    },
    indigo: { fallback: 'redux', tokens: { timelineTintedBoxes: true }, rules: TINTS },
    neo: { fallback: 'classic' },
  },
};
