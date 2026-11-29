// Ported from d2 d2layouts/d2talalayout/internal/quality/labels.go (d2 411e9ce52): the box
// helpers inspection uses (`labelBox`, `boxesOverlapWithPadding`, `boxCovers`). The label
// scoring of labels.go (`scoreExistingLabelPlacements` and the rest) comes with #1479, in this
// file.

import type { Box } from '../geo/box.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { edgeLabelTopLeft } from '../layoutgraph/edge-labels.ts';
import type { Label } from '../layoutgraph/label.ts';

/** A placed box: Go's `geo.Box` with its `TopLeft` set. */
export interface PlacedBox extends Box {
  topLeft: Point;
}

/**
 * Go's `labelBox`: the edge label's box. Go's box has a nil corner, and a later read of it
 * panics, when the label's position is not an edge position; the port throws there.
 */
export function labelBox(edge: Edge): PlacedBox {
  const label = edge.label as Label;
  const topLeft = edgeLabelTopLeft(edge, label.position, label.width, label.height);
  if (topLeft === undefined) {
    throw new TypeError(`edge ${String(edge.id)} label has no position on its route`);
  }
  return { topLeft, width: label.width, height: label.height };
}

/** Go's `boxesOverlapWithPadding`. */
export function boxesOverlapWithPadding(
  first: PlacedBox,
  second: PlacedBox,
  padding: number
): boolean {
  const firstRight = first.topLeft.x + first.width;
  const secondRight = second.topLeft.x + second.width;
  if (first.topLeft.x >= secondRight + padding || second.topLeft.x >= firstRight + padding) {
    return false;
  }
  const firstBottom = first.topLeft.y + first.height;
  const secondBottom = second.topLeft.y + second.height;
  return first.topLeft.y < secondBottom + padding && second.topLeft.y < firstBottom + padding;
}

/** Go's `boxCovers`: `inner` lies inside `outer`, borders included. */
export function boxCovers(outer: PlacedBox, inner: PlacedBox): boolean {
  return (
    inner.topLeft.x >= outer.topLeft.x &&
    inner.topLeft.y >= outer.topLeft.y &&
    inner.topLeft.x + inner.width <= outer.topLeft.x + outer.width &&
    inner.topLeft.y + inner.height <= outer.topLeft.y + outer.height
  );
}
