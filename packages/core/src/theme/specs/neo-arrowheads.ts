/**
 * v12 neo (`*-margin` markers) arrowhead geometry (D151, D152). Kept separate from `geometry.ts`
 * so the lazily loaded redux and neo themes do not pull `NEO_ARROWHEADS` into core's static
 * closure (R-PERF-8).
 */
import type { ArrowheadVariable } from '../vocabulary.ts';

/**
 * v12 neo (`*-margin` markers). Point: viewBox 11.5×14 met into 10.5×14, so 10.5 long and
 * 14×10.5/11.5 ≈ 12.78 wide, tip at the line end, which `markerOffsets.arrow_point` puts 4
 * before the outline. Circle: viewBox 10 into 14, refX 12.25, so the gap is 2.25×1.4. Cross:
 * viewBox 15 into 12 (scale 0.8), arms from 1 to 14 so 13×0.8 = 10.4 drawn, stroke 2.5×0.8,
 * refX 17.7 past the arm end at 14, so the gap is 3.7×0.8.
 */
export const NEO_ARROWHEADS: Readonly<Record<ArrowheadVariable, number>> = {
  arrowheadGap: 4,
  arrowheadLength: 10.5,
  arrowheadWidth: 12.78,
  circleArrowheadSize: 14,
  circleArrowheadGap: 3.15,
  crossArrowheadSize: 10.4,
  crossArrowheadGap: 2.96,
  crossArrowheadStrokeWidth: 2,
};
