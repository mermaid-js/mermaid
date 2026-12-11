/**
 * Geometry the two theme families share (D151, D152). The redux themes carry v12 `look: neo`
 * geometry, the classic themes v12 classic geometry.
 *
 * Arrowheads come from v12 12.2.0 `markers.js` and `lineWithOffset.ts`. Sizes are in px; a gap
 * is the space between the node outline and the nearest point of the arrowhead.
 *
 * Node padding in the classic themes follows the diagram's `padding` config
 * (`flowchart.padding`). Circles keep v13's earlier redux values, and hexagon padding is
 * applied X to width and Y to height (v12 swaps them). Subroutine, cylinder, lean / trapezoid
 * and asymmetric shapes have their own v12 padding (`subroutine.ts`, `cylinder.ts`,
 * `leanRight.ts`, `trapezoid.ts`, `rectLeftInvArrow.ts` at fa796a943), as totals; the rounded
 * rectangle takes `padding` per side in every theme, so it has no variable.
 */
import type { TokenVariable } from '../vocabulary.ts';

export type PaddingToken = Extract<
  TokenVariable,
  | 'nodePaddingX'
  | 'nodePaddingY'
  | 'stadiumPaddingX'
  | 'stadiumPaddingY'
  | 'hexagonPaddingX'
  | 'hexagonPaddingY'
  | 'hexagonSlant'
  | 'doubleCircleGap'
  | 'doubleCirclePadding'
  | 'circlePadding'
  | 'circleMinDiameter'
  | 'subroutinePaddingX'
  | 'subroutinePaddingY'
  | 'cylinderPaddingX'
  | 'cylinderPaddingY'
  | 'leanPaddingX'
  | 'leanPaddingY'
  | 'oddPaddingX'
  | 'oddPaddingY'
>;

export const REDUX_PADDING: Readonly<Record<PaddingToken, number | string>> = {
  nodePaddingX: 16,
  nodePaddingY: 12,
  stadiumPaddingX: 40,
  stadiumPaddingY: 24,
  hexagonPaddingX: 70,
  hexagonPaddingY: 32,
  hexagonSlant: 3.5,
  doubleCircleGap: 12,
  doubleCirclePadding: 16,
  circlePadding: 16,
  circleMinDiameter: 44,
  subroutinePaddingX: 28,
  subroutinePaddingY: 12,
  cylinderPaddingX: 24,
  cylinderPaddingY: 24,
  leanPaddingX: '2 * padding',
  leanPaddingY: 'padding',
  // v12 neo: 21 / 12 per side.
  oddPaddingX: 42,
  oddPaddingY: 24,
};
