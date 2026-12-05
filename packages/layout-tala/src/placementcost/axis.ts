// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/axis.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/axis.go (d2 411e9ce52).

import { isHorizontal, isVertical, isDiagonal } from '../geo/orientation-methods.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { center, orientation, overlapsLine } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';

const FRACTIONS = [0.25, 0.5, 0.75];

/** The sample line through the largest node, `fraction` of the way across it, to `node`. */
function sampleLine(
  node: Node,
  largest: Node,
  vertical: boolean,
  fraction: number
): [Point, Point] {
  const c = center(largest);
  const largestTopLeft = largest.topLeft as Point;
  if (vertical) {
    const y = largestTopLeft.y + fraction * largest.height;
    return [newPoint(c.x, y), newPoint(center(node).x, y)];
  }
  const x = largestTopLeft.x + fraction * largest.width;
  return [newPoint(x, c.y), newPoint(x, center(node).y)];
}

/**
 * One node's share of the score: how many of the three sample lines reach it, weighted by how
 * small it is next to the largest node.
 */
function nodeShare(node: Node, largest: Node, vertical: boolean): number {
  let nodeScore = 0;
  for (const fraction of FRACTIONS) {
    const [from, to] = sampleLine(node, largest, vertical, fraction);
    if (overlapsLine(node, from, to, 0)) nodeScore += 0.33;
  }
  const size = vertical ? node.height : node.width;
  const largestSize = vertical ? largest.height : largest.width;
  if (size < 0.25 * largestSize) nodeScore *= 3;
  else if (size < 0.75 * largestSize) nodeScore *= 2;
  // Three samples add up to 0.99 and count as a whole.
  return nodeScore === 0.99 ? 1 : nodeScore;
}

/** The score of nodes that sit in a row beside the largest node on one axis. */
function alignedScore(nodes: readonly Node[], largest: Node, vertical: boolean): number {
  let score = 0;
  for (const node of nodes) {
    if (node !== largest) score += nodeShare(node, largest, vertical);
  }
  return Math.max(0.33, score / (nodes.length - 1));
}

/** Go's `AxisScore`: how strongly nodes share one visual axis. */
export function axisScore(nodes: readonly Node[]): number {
  if (nodes.length < 2) return 1;
  if (nodes.length === 2) {
    return isDiagonal(orientation(nodes[0] as Node, nodes[1] as Node)) ? 0 : 1;
  }

  let largestWidth = -Infinity;
  let largestWidthNode: Node | undefined;
  let largestHeight = -Infinity;
  let largestHeightNode: Node | undefined;
  for (const node of nodes) {
    if (node.width > largestWidth) {
      largestWidth = node.width;
      largestWidthNode = node;
    }
    if (node.height > largestHeight) {
      largestHeight = node.height;
      largestHeightNode = node;
    }
  }

  const verticallyAligned = nodes.every(
    (node) =>
      node === largestHeightNode || isHorizontal(orientation(node, largestHeightNode as Node))
  );
  if (verticallyAligned) return alignedScore(nodes, largestHeightNode as Node, true);

  const horizontallyAligned = nodes.every(
    (node) => node === largestWidthNode || isVertical(orientation(node, largestWidthNode as Node))
  );
  if (horizontallyAligned) return alignedScore(nodes, largestWidthNode as Node, false);
  return 0;
}
