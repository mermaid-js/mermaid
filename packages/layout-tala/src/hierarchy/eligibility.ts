// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/eligibility.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/eligibility.go (d2 411e9ce52):
// `Candidates`, `isSimpleCandidate`, `shapeCanBeContainer` and `isEligibleContainer`.

import { allDescendantNodes, isTreeSentinel } from '../layoutgraph/graph-placement.ts';
import { isSequenceVessel } from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { adjacent, isDescendantOf } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Shape } from '../nodeshape/shape.ts';
import { SHAPE_TYPES } from '../nodeshape/shape-types.ts';
import { aspectRatio1 } from '../shape/fit.ts';
import { isHierarchyStructuralEdge } from './placement-node.ts';

/** D2's shape types a hierarchy container may have: they grow sideways without distortion. */
const CONTAINER_SHAPE_TYPES: ReadonlySet<string> = new Set([
  '',
  SHAPE_TYPES.Square,
  SHAPE_TYPES.Package,
  SHAPE_TYPES.StoredData,
  SHAPE_TYPES.Queue,
  SHAPE_TYPES.Step,
]);

/**
 * Go's `hierarchy.Candidates`: the nodes that may join a hierarchy. Membership of an earlier
 * hierarchy does not count against a node, so a later layout can reconsider it.
 */
export function candidates(graph: Graph): Set<Node> {
  const result = new Set<Node>();
  for (const node of graph.nodes) {
    if (graph.nodeToTree.has(node)) continue;
    if (isTreeSentinel(graph, node) || node.sequence !== undefined) continue;
    if (node.fixedTopLeft !== undefined) continue;
    if (isSimpleCandidate(graph, node)) {
      result.add(node);
      continue;
    }
    if (
      node.isContainer &&
      shapeCanBeContainer(node.shape) &&
      !aspectRatio1(node.shape) &&
      isEligibleContainer(graph, node)
    ) {
      result.add(node);
    }
  }
  return result;
}

/** Go's `isSimpleCandidate`: a plain node, not a container, vessel or cluster member. */
export function isSimpleCandidate(graph: Graph, node: Node): boolean {
  return !(
    node.isContainer ||
    isTreeSentinel(graph, node) ||
    node.isClusterVessel ||
    isSequenceVessel(graph, node) ||
    node.cluster !== undefined
  );
}

/** Go's `shapeCanBeContainer`: hierarchy containers grow only sideways. */
export function shapeCanBeContainer(candidate: Shape): boolean {
  return CONTAINER_SHAPE_TYPES.has(candidate.type);
}

/**
 * Go's `isEligibleContainer`: no edge inside it, and no descendant that is pinned or belongs
 * to another layout structure.
 */
export function isEligibleContainer(graph: Graph, root: Node): boolean {
  for (const child of allDescendantNodes(graph, root, false)) {
    if (!isEligibleDescendant(graph, child)) return false;
    for (const edge of child.edges) {
      if (!isHierarchyStructuralEdge(edge)) continue;
      if (isDescendantOf(adjacent(child, edge), root)) return false;
    }
  }
  return true;
}

/** A descendant that is not pinned, in no tree or sequence, and a container or a plain node. */
function isEligibleDescendant(graph: Graph, child: Node): boolean {
  if (child.fixedTopLeft !== undefined || graph.nodeToTree.has(child)) return false;
  if (isTreeSentinel(graph, child) || child.sequence !== undefined) return false;
  return child.isContainer || isSimpleCandidate(graph, child);
}
