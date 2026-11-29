// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees/geometry.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/trees/geometry.go (d2 411e9ce52):
// `positionEdgeLabels`, the label position and percentage of each sentinel edge of a tree laid
// out to the bottom.

import { isHorizontal } from '../geo/orientation-methods.ts';
import {
  mirrored,
  UNLOCKED_BOTTOM,
  UNLOCKED_MIDDLE,
  UNLOCKED_TOP,
} from '../label/edge-positions.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { TREE_PARENT_SPACING } from '../layoutgraph/geometry-policy.ts';
import type { Label } from '../layoutgraph/label.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import type { WorkGuard } from '../limits/work.ts';
import { treePreprocessBadState } from './preprocess-helpers.ts';
import { requireTopLeft } from './types.ts';

/**
 * Go's `positionEdgeLabels`: places the label of every sentinel edge below `t` (and `t`'s own),
 * children before their parent. A single child's label sits in the middle; a sibling's on the
 * outside of its branch, beside the child's segment.
 */
export function positionEdgeLabels(t: Tree | undefined, guard: WorkGuard): void {
  if (t === undefined) throw treePreprocessBadState('tree placement cannot label a nil tree');
  const stack: { tree: Tree; emit: boolean }[] = [{ tree: t, emit: false }];
  const seen = new Set<Tree>();
  while (stack.length > 0) {
    guard.step();
    const task = stack.pop() as { tree: Tree; emit: boolean };
    const current = task.tree;
    if (!task.emit) {
      if (seen.has(current)) {
        throw treePreprocessBadState('tree placement encountered a repeated tree node');
      }
      seen.add(current);
      stack.push({ tree: current, emit: true });
      for (let i = current.children.length - 1; i >= 0; i--) {
        guard.step();
        stack.push({ tree: current.children[i] as Tree, emit: false });
      }
      continue;
    }
    const edge = current.sentinelEdge;
    if (edge === undefined) {
      throw treePreprocessBadState(
        `tree node ${String(current.node.id)} has no sentinel edge for label placement`
      );
    }
    if (edge.label !== undefined) positionEdgeLabel(current, edge, edge.label);
  }
}

/** The body of Go's emit step in `positionEdgeLabels`, for an edge with a label. */
function positionEdgeLabel(current: Tree, edge: Edge, label: Label): void {
  let labelSize = edge.minHeight;
  if (isHorizontal(current.orientation)) labelSize = edge.minWidth;
  if (labelSize === 0) return;
  const parent = current.parent;
  if (parent === undefined) {
    throw treePreprocessBadState(
      `tree node ${String(current.node.id)} has no parent for label placement`
    );
  }
  if (parent.children.length === 1) {
    label.position = UNLOCKED_MIDDLE;
    edge.labelPercentage = 0.5;
    return;
  }
  // The labels sit beside the child's segment of its branch, below the half of the parent
  // spacing where the branches split: dx is the child's centre from the parent's, dy the gap
  // between them.
  const childNode = current.node;
  const parentNode = parent.node;
  const dx = center(childNode).x - center(parentNode).x;
  const dy = requireTopLeft(childNode).y - (requireTopLeft(parentNode).y + parentNode.height);
  const totalLength = Math.abs(dx) + dy;
  const childSegmentLength = dy - TREE_PARENT_SPACING / 2;
  // LabelPercentage is the distance from edge.from along the edge over its whole length.
  let distanceAlongEdge = childSegmentLength / 2;
  const isChildToParent = edge.from === childNode;
  if (!isChildToParent) distanceAlongEdge = totalLength - childSegmentLength / 2;
  edge.labelPercentage = distanceAlongEdge / totalLength;
  // A child to the left has its label on the relative bottom, to be on the outside.
  label.position = dx < 0 ? UNLOCKED_BOTTOM : UNLOCKED_TOP;
  // An edge the other way round mirrors to get the same position.
  if (isChildToParent) label.position = mirrored(label.position);
  // invertOrientationToBottom of a horizontal orientation needs one more mirror.
  if (isHorizontal(current.orientation)) label.position = mirrored(label.position);
}
