/**
 * The quadrant layout's invariants (spec #289 T3, D809): no NaN or infinity anywhere, the four
 * quadrants tile one square, every point centre lies inside it, axis label wrap spans stay
 * inside their axis side without overlapping on the same side, and every quadrant label wrap
 * span lies inside its quadrant. Each violation is one line; an empty list means the layout holds.
 */
import { EPS, near, nonFinite, within } from '@mermaid-js/shared/testing/layout-invariants';
import type { QuadrantAxisLabel, QuadrantLayout, QuadrantRect } from './types.ts';

/** The 1D interval along its axis side that an axis label's `wrapWidth` spans. */
function axisWrapSpan(l: QuadrantAxisLabel, wrapWidth: number): readonly [number, number] {
  const { anchor, x, y } = l.text;
  if (l.axis === 'x') {
    return anchor === 'start' ? [x, x + wrapWidth] : [x - wrapWidth / 2, x + wrapWidth / 2];
  }
  // Y-axis labels are rotated -90°, so local +x runs upward (decreasing SVG y).
  return anchor === 'start' ? [y - wrapWidth, y] : [y - wrapWidth / 2, y + wrapWidth / 2];
}

interface AxisSpan {
  readonly label: QuadrantAxisLabel;
  readonly lo: number;
  readonly hi: number;
}

/** Checks that a label's `wrapWidth` is present and non-negative, reporting violations to `out`. */
function validWrapWidth(
  wrapWidth: number | undefined,
  subject: string,
  out: string[]
): number | undefined {
  if (wrapWidth === undefined) {
    out.push(`${subject} has no wrap width`);
    return undefined;
  }
  if (wrapWidth < 0) {
    out.push(`${subject} has a negative wrap width`);
    return undefined;
  }
  return wrapWidth;
}

/** Reports pairs of axis labels on the same side whose wrap spans overlap. */
function overlappingAxisSpans(spans: readonly AxisSpan[], out: string[]): void {
  for (let i = 0; i < spans.length; i++) {
    const a = spans[i]!;
    for (let j = i + 1; j < spans.length; j++) {
      const b = spans[j]!;
      if (a.label.side === b.label.side && a.lo < b.hi - EPS && b.lo < a.hi - EPS)
        out.push(`axis labels ${a.label.ast} and ${b.label.ast} wrap spans overlap`);
    }
  }
}

function axisLabelViolations(
  labels: readonly QuadrantAxisLabel[],
  left: number,
  right: number,
  top: number,
  bottom: number,
  out: string[]
): void {
  const spans: AxisSpan[] = [];
  for (const label of labels) {
    const wrapWidth = validWrapWidth(label.text.wrapWidth, `axis label ${label.ast}`, out);
    if (wrapWidth === undefined) continue;
    const [lo, hi] = axisWrapSpan(label, wrapWidth);
    const [sideLo, sideHi] = label.axis === 'x' ? [left, right] : [top, bottom];
    if (!within(lo, sideLo, sideHi) || !within(hi, sideLo, sideHi))
      out.push(`axis label ${label.ast} wrap span lies outside its axis side`);
    spans.push({ label, lo, hi });
  }
  overlappingAxisSpans(spans, out);
}

function quadrantLabelViolations(quadrants: readonly QuadrantRect[], out: string[]): void {
  for (const q of quadrants) {
    const wrapWidth = validWrapWidth(q.text.wrapWidth, `quadrant ${q.quadrant} label`, out);
    if (wrapWidth === undefined) continue;
    const lo = q.text.x - wrapWidth / 2;
    const hi = q.text.x + wrapWidth / 2;
    if (!within(lo, q.x, q.x + q.width) || !within(hi, q.x, q.x + q.width))
      out.push(`quadrant ${q.quadrant} label wrap span lies outside its quadrant`);
  }
}

/** Every way `layout` breaks the invariants. */
export function quadrantLayoutViolations(layout: QuadrantLayout): string[] {
  const out: string[] = [];
  nonFinite(layout, 'layout', out);
  const topLeft = layout.quadrants.find((q) => q.quadrant === 2);
  if (layout.quadrants.length !== 4 || !topLeft) {
    out.push('the layout does not have four quadrants');
    return out;
  }
  const { x, y, width: w, height: h } = topLeft;
  const expected: Record<QuadrantRect['quadrant'], readonly [number, number]> = {
    1: [x + w, y],
    2: [x, y],
    3: [x, y + h],
    4: [x + w, y + h],
  };
  for (const q of layout.quadrants) {
    const [ex, ey] = expected[q.quadrant];
    if (!(near(q.x, ex) && near(q.y, ey) && near(q.width, w) && near(q.height, h)))
      out.push(`quadrant ${q.quadrant} does not tile the square`);
  }
  const right = x + w + w;
  const bottom = y + h + h;
  for (const p of layout.points) {
    if (!within(p.cx, x, right) || !within(p.cy, y, bottom))
      out.push(`point ${p.ast} lies outside the square`);
  }
  axisLabelViolations(layout.axisLabels, x, right, y, bottom, out);
  quadrantLabelViolations(layout.quadrants, out);
  return out;
}
