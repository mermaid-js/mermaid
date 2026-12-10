/**
 * Classic theme geometry (D151, D152). Kept separate from `geometry.ts` so the lazily loaded
 * classic themes (`base`, `forest`, `neutral`) do not pull classic geometry into core's static
 * closure (R-PERF-8).
 */
import type { ArrowheadVariable } from '../vocabulary.ts';
import type { PaddingToken } from './geometry.ts';

/**
 * v12 classic. Point: viewBox 10 into 8×8, refX 5, so the tip lands on the outline after the
 * line's 4px shortening. Circle: viewBox 10 into 11, refX 11, gap 1×1.1. Cross: viewBox 11
 * into 11, arms from 1 to 10 so 9 drawn, refX 12 past the arm end at 10, gap 2.
 */
export const CLASSIC_ARROWHEADS: Readonly<Record<ArrowheadVariable, number>> = {
  arrowheadGap: 0,
  arrowheadLength: 8,
  arrowheadWidth: 8,
  circleArrowheadSize: 11,
  circleArrowheadGap: 1.1,
  crossArrowheadSize: 9,
  crossArrowheadGap: 2,
  crossArrowheadStrokeWidth: 2,
};

export const CLASSIC_PADDING: Readonly<Record<PaddingToken, number | string>> = {
  nodePaddingX: '2 * padding',
  nodePaddingY: 'padding',
  stadiumPaddingX: 'padding',
  stadiumPaddingY: 'padding',
  hexagonPaddingX: 'padding',
  hexagonPaddingY: 'padding',
  hexagonSlant: 4,
  doubleCircleGap: 5,
  doubleCirclePadding: 'padding',
  circlePadding: 'padding',
  circleMinDiameter: 0,
  subroutinePaddingX: 'padding',
  subroutinePaddingY: 'padding',
  cylinderPaddingX: 'padding',
  cylinderPaddingY: 'padding',
  leanPaddingX: 'padding',
  leanPaddingY: 'padding',
  oddPaddingX: 'padding',
  oddPaddingY: 'padding',
};
