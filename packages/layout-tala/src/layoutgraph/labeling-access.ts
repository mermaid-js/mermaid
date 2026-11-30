// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph (d2 411e9ce52): what label
// placement asks of nodes. From labeling_access.go: `LabelBoxFits`, `PadLabelCandidate`,
// `LabelBoxesOverlap` and `LabelOverlapArea`; from node.go: `covers`, `Covers`, `pad` and
// `overlapArea`; from quality_api.go: `IsImage`. The overlap tests are node-overlap.ts's
// (#1488), and `LabelTopLeft`, `IconSize` and the rest of a node's label geometry are
// node-fit.ts's.

import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { KIND_TYPES } from '../nodeshape/shape.ts';
import { doesOverlapCalc, translate } from './node-overlap.ts';
import type { Node } from './node.ts';

const IMAGE_KIND = KIND_TYPES.indexOf('Image');

interface PlacedBox {
  readonly topLeft: Point;
  readonly width: number;
  readonly height: number;
}

function placed(box: { topLeft: Point | undefined; width: number; height: number }): PlacedBox {
  const topLeft = box.topLeft;
  if (topLeft === undefined) throw new GoPanic('TALA label geometry needs a placed box');
  return { topLeft, width: box.width, height: box.height };
}

/** Go's `covers`: `inner` lies inside `outer`, edges included. */
function covers(
  outer: { topLeft: Point | undefined; width: number; height: number },
  inner: { topLeft: Point | undefined; width: number; height: number }
): boolean {
  const a = placed(outer);
  const b = placed(inner);
  return (
    b.topLeft.x >= a.topLeft.x &&
    b.topLeft.y >= a.topLeft.y &&
    b.topLeft.x + b.width <= a.topLeft.x + a.width &&
    b.topLeft.y + b.height <= a.topLeft.y + a.height
  );
}

/** Go's `LabelBoxFits`: `outer` completely contains `inner`. */
export const labelBoxFits = (
  outer: { topLeft: Point | undefined; width: number; height: number },
  inner: { topLeft: Point | undefined; width: number; height: number }
): boolean => covers(outer, inner);

/** Go's `(*Node).Covers`. */
export const nodeCovers = (node: Node, other: Node): boolean => covers(node, other);

/** Go's `(*Node).PadLabelCandidate` (`pad`): grows a box by `padding` on every side. */
export function padLabelCandidate(node: Node, padding: number): void {
  translate(node, -padding, -padding);
  node.width += 2 * padding;
  node.height += 2 * padding;
}

/** Go's `(*Node).LabelBoxesOverlap` (`doesOverlapCalc`). */
export function labelBoxesOverlap(node: Node, other: Node, padding: number): boolean {
  return doesOverlapCalc(node, other, padding);
}

/**
 * Go's `(*Node).LabelOverlapArea` (`overlapArea`): the area between the middle two of each
 * axis's four edges. Callers first prove that the boxes overlap.
 */
export function labelOverlapArea(node: Node, other: Node): number {
  const a = placed(node);
  const b = placed(other);
  const xs = [a.topLeft.x, a.topLeft.x + a.width, b.topLeft.x, b.topLeft.x + b.width];
  const ys = [a.topLeft.y, a.topLeft.y + a.height, b.topLeft.y, b.topLeft.y + b.height];
  xs.sort((m, n) => m - n);
  ys.sort((m, n) => m - n);
  return ((xs[2] as number) - (xs[1] as number)) * ((ys[2] as number) - (ys[1] as number));
}

/** Go's `(*Node).IsImage`. */
export function isImage(node: Node | undefined): boolean {
  return node !== undefined && node.shape.kind === IMAGE_KIND;
}
