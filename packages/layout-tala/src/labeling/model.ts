// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labeling/model.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labeling/model.go (d2 411e9ce52): the search
// range, the orders of preferred positions, `Initialize` and the preference tiers of a
// node's label positions.
//
// `Initialize` is what `placement.Prepare` (the `Preprocess` stage, #1471) calls: it fixes
// each authored node label and icon position, and gives each unset node label its shape's
// first preference, before placement begins.

import { positionFromString, UNSET } from '../label/position.ts';
import type { Position } from '../label/position.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import {
  BAD,
  GOOD,
  shapeLabelPositionPreferences as shapePreferences,
  OK,
  UNIDEAL,
} from '../nodeshape/label-policy.ts';
import type { LabelTier } from '../nodeshape/label-policy.ts';

/** Go's `searchRange`: the fraction of a route searched for an unlocked label. */
export interface SearchRange {
  start: number;
  end: number;
}

const positions = (...names: string[]): readonly Position[] => names.map(positionFromString);

/** Go's `edgeLabelPreferenceOrder`. */
export const EDGE_LABEL_PREFERENCE_ORDER = positions(
  'OUTSIDE_TOP_CENTER',
  'OUTSIDE_BOTTOM_CENTER',
  'OUTSIDE_TOP_LEFT',
  'OUTSIDE_TOP_RIGHT',
  'OUTSIDE_BOTTOM_LEFT',
  'OUTSIDE_BOTTOM_RIGHT',
  'INSIDE_MIDDLE_CENTER',
  'INSIDE_MIDDLE_LEFT',
  'INSIDE_MIDDLE_RIGHT'
);

const NODE_LABEL_POSITION_ORDER = positions(
  'INSIDE_MIDDLE_CENTER',
  'INSIDE_TOP_CENTER',
  'INSIDE_BOTTOM_CENTER',
  'INSIDE_MIDDLE_LEFT',
  'INSIDE_MIDDLE_RIGHT',
  'INSIDE_TOP_LEFT',
  'INSIDE_TOP_RIGHT',
  'INSIDE_BOTTOM_LEFT',
  'INSIDE_BOTTOM_RIGHT',
  'OUTSIDE_TOP_CENTER',
  'OUTSIDE_BOTTOM_CENTER',
  'OUTSIDE_LEFT_MIDDLE',
  'OUTSIDE_RIGHT_MIDDLE',
  'OUTSIDE_TOP_LEFT',
  'OUTSIDE_TOP_RIGHT',
  'OUTSIDE_BOTTOM_LEFT',
  'OUTSIDE_BOTTOM_RIGHT',
  'OUTSIDE_LEFT_TOP',
  'OUTSIDE_LEFT_BOTTOM',
  'OUTSIDE_RIGHT_TOP',
  'OUTSIDE_RIGHT_BOTTOM'
);

const CONTAINER_LABEL_POSITION_ORDER = positions(
  'INSIDE_TOP_CENTER',
  'OUTSIDE_TOP_CENTER',
  'INSIDE_BOTTOM_CENTER',
  'OUTSIDE_BOTTOM_CENTER',
  'OUTSIDE_TOP_LEFT',
  'OUTSIDE_TOP_RIGHT',
  'OUTSIDE_BOTTOM_LEFT',
  'OUTSIDE_BOTTOM_RIGHT',
  'OUTSIDE_LEFT_MIDDLE',
  'OUTSIDE_RIGHT_MIDDLE',
  'OUTSIDE_LEFT_TOP',
  'OUTSIDE_LEFT_BOTTOM',
  'OUTSIDE_RIGHT_TOP',
  'OUTSIDE_RIGHT_BOTTOM',
  'INSIDE_TOP_LEFT',
  'INSIDE_TOP_RIGHT',
  'INSIDE_BOTTOM_LEFT',
  'INSIDE_BOTTOM_RIGHT',
  'INSIDE_MIDDLE_LEFT',
  'INSIDE_MIDDLE_RIGHT',
  'INSIDE_MIDDLE_CENTER'
);

const TIERS: readonly LabelTier[] = [GOOD, OK, UNIDEAL, BAD];

/**
 * Go's `labeling.Initialize`: reserves each authored node label and icon position before
 * placement begins, and gives each unset node label its first preference. The members of a
 * collapsed sequence get the same, as they return to the graph before the final label pass.
 */
export function initialize(graph: Graph): void {
  for (const node of graph.nodes) {
    initializeNodePositions(node);
    const sequence = graph.sequences.get(node);
    if (sequence !== undefined) {
      for (const member of sequence.nodes) initializeNodePositions(member);
    }
  }
}

function initializeNodePositions(node: Node): void {
  if (node.icon !== undefined && node.icon.position !== UNSET) node.icon.positionFixed = true;
  const label = node.label;
  if (label === undefined) return;
  if (label.position === UNSET) {
    label.position = labelPositionPreferences(node)[0] ?? UNSET;
  } else {
    label.positionFixed = true;
  }
}

/**
 * Go's `compareLabelPositions`: 1 when `first` is in a better tier than `second` for the
 * node's shape, -1 when worse, 0 when the same. A position in no tier scores -1, below all.
 */
export function compareLabelPositions(node: Node, first: Position, second: Position): number {
  const score = (position: Position): number => {
    let result = -1;
    TIERS.forEach((tier, index) => {
      if (shapePreferences(node.shape, tier).has(position)) result = index + 1;
    });
    return result;
  };
  const firstScore = score(first);
  const secondScore = score(second);
  if (firstScore < secondScore) return 1;
  if (firstScore > secondScore) return -1;
  return 0;
}

/** Go's `labelPositionPreferences`: the node's label positions, best tier first. */
export function labelPositionPreferences(node: Node): Position[] {
  return labelPositionPreferenceTranches(node).flat();
}

/** Go's `labelPositionPreferenceTranches`: the node's label positions of each tier, in order. */
export function labelPositionPreferenceTranches(node: Node): Position[][] {
  const baseOrder = isContainerNode(node)
    ? CONTAINER_LABEL_POSITION_ORDER
    : NODE_LABEL_POSITION_ORDER;
  return TIERS.map((tier) => {
    const allowed = shapePreferences(node.shape, tier);
    return baseOrder.filter((position) => allowed.has(position));
  });
}
