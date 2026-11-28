// Ported from d2 d2layouts/d2talalayout/internal/grouping/step_paths.go (d2 411e9ce52):
// `compatibleStepGeometry`, `stepFaceCovers`, `laterOpaqueStep` and `stepCoversDecoration`;
// `sequenceStepWidth` of sequences.go, which they share with `buildSequence`.

import { boxesOverlap } from '../geo/box.ts';
import type { Box } from '../geo/box.ts';
import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { getPointOnBox } from '../label/geometry.ts';
import { PADDING } from '../label/position.ts';
import { goIsSpace, stepDecorations, stepDecorationSide } from '../layoutgraph/node-sequences.ts';
import type { StepDecoration } from '../layoutgraph/node-sequences.ts';
import type { Node, StepPaint } from '../layoutgraph/node.ts';
import { sequenceAdvance } from '../layoutgraph/sequence-geometry.ts';
import type { WorkGuard } from '../limits/work.ts';
import { STEP_WEDGE_WIDTH, stepWedgeWidth } from '../shape/step.ts';
import { bitLength } from '../xsort/pdqsort.ts';
import { sortFunc } from '../xsort/xsort.ts';

/**
 * Go's `sequenceStepWidth`: automatically sized steps need room for the full wedge. Keep the
 * measured width of an explicitly sized step, including the renderer's narrow shape.
 */
export function sequenceStepWidth(n: Node): number {
  if (n.desiredWidth === undefined && n.width <= STEP_WEDGE_WIDTH) return 2 * STEP_WEDGE_WIDTH;
  return n.width;
}

/** The first loop of Go's `compatibleStepGeometry`: one height, one wedge. */
function sharedHeight(steps: readonly Node[], guard: WorkGuard): number | undefined {
  const wedge = stepWedgeWidth(sequenceStepWidth(steps[0] as Node));
  let maxHeight = 0;
  let minAuthoredHeight = Infinity;
  for (const n of steps) {
    guard.step();
    maxHeight = Math.max(maxHeight, n.height);
    if (n.desiredHeight !== undefined) minAuthoredHeight = Math.min(minAuthoredHeight, n.height);
    if (maxHeight > minAuthoredHeight || stepWedgeWidth(sequenceStepWidth(n)) !== wedge) {
      return undefined;
    }
  }
  return maxHeight;
}

/**
 * Go's `compatibleStepGeometry`: a fused row runs right. Its members share a height, matching
 * wedges and a common upper and lower baseline for any exterior captions.
 */
export function compatibleStepGeometry(steps: Node[], guard: WorkGuard): boolean {
  const maxHeight = sharedHeight(steps, guard);
  if (maxHeight === undefined) return false;
  const decorations: StepDecoration[] = [];
  let x = 0;
  for (let i = 0; i < steps.length; i++) {
    guard.step();
    const width = sequenceStepWidth(steps[i] as Node);
    if (stepDecorationCovered(steps, i, x, maxHeight, decorations, guard)) return false;
    x += sequenceAdvance(width);
  }
  return !decorationsOverlap(decorations, guard);
}

/**
 * The decorations of step `i` at `x` in Go's `compatibleStepGeometry`: each located one goes on
 * `decorations`, and the result tells whether a later opaque step covers one at its side.
 */
function stepDecorationCovered(
  steps: readonly Node[],
  i: number,
  x: number,
  maxHeight: number,
  decorations: StepDecoration[],
  guard: WorkGuard
): boolean {
  const n = steps[i] as Node;
  const body = { topLeft: { x, y: 0 }, width: sequenceStepWidth(n), height: maxHeight };
  const items = stepDecorations(n, body);
  for (let index = 0; index < items.length; index++) {
    const decoration = faceDecoration(n, index, items[index] as StepDecoration, body);
    if (decoration === undefined) continue;
    if (!decoration.fullCoverOnly) decorations.push(decoration.item);
    if (!isHorizontalSide(decoration.item.side)) continue;
    const face = { x, height: maxHeight, fullCoverOnly: decoration.fullCoverOnly };
    if (stepFaceCovers(steps, i, face, decoration.item, guard)) return true;
  }
  return false;
}

/**
 * The decoration `compatibleStepGeometry` checks for one item, or none. An item without a
 * located box stands for the whole caption when it is the label: with multiline or heavily
 * spaced text we cannot locate individual glyphs reliably, but a face covering the entire
 * label still hides it.
 */
function faceDecoration(
  n: Node,
  index: number,
  item: StepDecoration,
  body: Box & { topLeft: Point }
): { item: StepDecoration; fullCoverOnly: boolean } | undefined {
  if (item.box.topLeft !== undefined) return { item, fullCoverOnly: false };
  const l = n.label;
  if (index !== 0 || l === undefined || l.width <= 0 || l.height <= 0) return undefined;
  const side = stepDecorationSide(l.position);
  if (!isHorizontalSide(side) || goIsBlank(l.text)) return undefined;
  const topLeft = getPointOnBox(l.position, body, PADDING, l.width, l.height);
  const box = { topLeft, width: l.width, height: l.height };
  return { item: { side, box, owner: item.owner }, fullCoverOnly: true };
}

/** Go's `Orientation.IsHorizontal`: left or right. */
function isHorizontalSide(side: Orientation): boolean {
  return side === Orientation.Left || side === Orientation.Right;
}

/** Go's `strings.TrimSpace(text) == ""`: nothing but Go's white space. */
function goIsBlank(text: string): boolean {
  return [...text].every(goIsSpace);
}

/**
 * The sweep of Go's `compatibleStepGeometry`: the painted rectangles from left to right.
 * Decorations on the same step cannot be separated by keeping a connector explicit.
 */
function decorationsOverlap(decorations: StepDecoration[], guard: WorkGuard): boolean {
  if (decorations.length <= 1) return false;
  guard.add(decorations.length * bitLength(decorations.length - 1));
  const left = (d: StepDecoration): number => (d.box.topLeft as Point).x;
  sortFunc(decorations, (a, b) => compareFloats(left(a), left(b)));
  for (let i = 0; i < decorations.length; i++) {
    const a = decorations[i] as StepDecoration;
    for (const b of decorations.slice(i + 1)) {
      guard.step();
      if (left(b) >= left(a) + a.box.width) break;
      if (a.owner !== b.owner && boxesOverlap(a.box, b.box)) return true;
    }
  }
  return false;
}

/** Go's `cmp.Compare` on floats: NaN first. */
function compareFloats(a: number, b: number): number {
  const aNaN = Number.isNaN(a);
  const bNaN = Number.isNaN(b);
  if (aNaN && bNaN) return 0;
  if (aNaN) return -1;
  if (bNaN) return 1;
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/**
 * Go's `stepFaceCovers`: a later opaque step, on the side the decoration sits, covers it. Go's
 * `x`, `height` and `fullCoverOnly` parameters are `face`.
 */
function stepFaceCovers(
  steps: readonly Node[],
  i: number,
  face: { x: number; height: number; fullCoverOnly: boolean },
  decoration: StepDecoration,
  guard: WorkGuard
): boolean {
  const { height, fullCoverOnly } = face;
  let x = face.x;
  const delta = decoration.side === Orientation.Left ? -1 : 1;
  const box = decoration.box;
  const boxX = (box.topLeft as Point).x;
  for (let j = i + delta; j >= 0 && j < steps.length; j += delta) {
    guard.step();
    const other = steps[j] as Node;
    const width = sequenceStepWidth(other);
    if (delta > 0) {
      x += sequenceAdvance(sequenceStepWidth(steps[j - 1] as Node));
      if (x >= boxX + box.width) break;
    } else {
      x -= sequenceAdvance(width);
      if (x + width <= boxX) break;
    }
    if (
      laterOpaqueStep(other.stepPaint, (steps[i] as Node).stepPaint) &&
      stepCoversDecoration(x, width, height, box, fullCoverOnly)
    ) {
      return true;
    }
  }
  return false;
}

/** Go's `laterOpaqueStep`: `face` is opaque and painted after `owner`. */
function laterOpaqueStep(face: StepPaint | undefined, owner: StepPaint | undefined): boolean {
  return (
    face !== undefined &&
    owner !== undefined &&
    face.opaque &&
    (face.zIndex > owner.zIndex || (face.zIndex === owner.zIndex && face.order > owner.order))
  );
}

/**
 * Go's `stepCoversDecoration`: at each height, the step is a horizontal strip of constant
 * width, shifted by the two matching chevrons. Compare only the strip swept through the
 * decoration, preserving a fused row when the item fits inside the notch.
 */
export function stepCoversDecoration(
  x: number,
  width: number,
  height: number,
  box: Box,
  fullCoverOnly: boolean
): boolean {
  const topLeft = box.topLeft as Point;
  const top = Math.max(0, topLeft.y);
  const bottom = Math.min(height, topLeft.y + box.height);
  if (top >= bottom) return false;
  const wedge = stepWedgeWidth(width);
  const offset = (y: number): number => wedge * (1 - Math.abs((2 * y) / height - 1));
  const minOffset = Math.min(offset(top), offset(bottom));
  const maxOffset = offset(Math.min(bottom, Math.max(top, height / 2)));
  if (fullCoverOnly) {
    // The notch reaches farthest into the box nearest the middle; the opposite flank recedes
    // farthest at one of the vertical extremes. Leave one pixel for export rounding on every
    // side.
    return (
      topLeft.y >= 1 &&
      topLeft.y + box.height <= height - 1 &&
      topLeft.x >= x + maxOffset + 1 &&
      topLeft.x + box.width <= x + width - wedge + minOffset - 1
    );
  }
  const left = x + minOffset;
  const right = x + width - wedge + maxOffset;
  return Math.min(right, topLeft.x + box.width) - Math.max(left, topLeft.x) >= 1;
}
