// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/node.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/node.go (d2 411e9ce52): a node's
// ports as points, `ports`, `nthPortValue`, `nthPortOnSideValue` and `tableColumnPortValue`.

import type { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { portIndices, snapPointPercentages } from '../nodeshape/ports.ts';
import { tableColumnPortValue } from '../nodeshape/table.ts';
import type { Node } from './node.ts';
import { placedTopLeft } from './node-deref.ts';

/** Go's `(Node).ports`: every snap point of the node, in top, left, bottom and right order. */
export function nodePorts(node: Node): Point[] {
  const topLeft = placedTopLeft(node);
  const ports: Point[] = [];
  for (const side of snapPointPercentages(node.shape)) {
    for (const point of side) {
      ports.push({
        x: topLeft.x + round(node.width * point.xPercentage),
        y: topLeft.y + round(node.height * point.yPercentage),
      });
    }
  }
  return ports;
}

/** Go's `(Node).nthPortValue`: the snap point with that index, or `undefined`. */
export function nthPortValue(node: Node, index: number): Point | undefined {
  return nodePorts(node)[index];
}

/**
 * Go's `(Node).nthPortOnSideValue`: the `n`-th port serving `orientation`. An `n` beyond the
 * side's ports throws, as Go's index panics.
 */
export function nthPortOnSideValue(
  node: Node,
  orientation: Orientation,
  n: number
): Point | undefined {
  const indices = portIndices(node.shape, orientation);
  const index = indices[n];
  if (index === undefined) throw new GoPanic(`TALA port ${n} is beyond the side's ports`);
  return nthPortValue(node, index);
}

/**
 * Go's `(Node).tableColumnPortValue`: a table's column port, or for any other shape the
 * `columnIndex`-th port of the side.
 */
export function nodeTableColumnPortValue(
  node: Node,
  orientation: Orientation,
  columnIndex: number
): Point | undefined {
  return (
    tableColumnPortValue(node.shape, orientation, columnIndex) ??
    nthPortOnSideValue(node, orientation, columnIndex)
  );
}
