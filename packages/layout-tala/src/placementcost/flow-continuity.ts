// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/flow_continuity.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/flow_continuity.go
// (d2 411e9ce52).

import { hypot } from '../go-math/index.ts';
import { hasSourceArrow, hasTableColumn, hasTargetArrow } from '../layoutgraph/edge-arrows.ts';
import { graphTurnCost } from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';

// Experimental placement preferences. The completed-layout score is unchanged.
const FLOW_SPINE_WEIGHT = 1.0;
const FLOW_BRANCH_WEIGHT = 1.0;

/** The endpoint replacements of a node's edges, as `prepareNodeEdgeLength` found them. */
export interface EdgeReplacements {
  /** Go's `nRepl`: for each incident edge, the node standing in for the node. */
  nRepl: Node[];
  /** Go's `aRepl`: for each incident edge, the node standing in for the other end. */
  aRepl: Node[];
}

const INCOMING = 1;
const OUTGOING = 2;

interface Ray {
  node: Node;
  x: number;
  y: number;
  directions: number;
}

/** Whether a node's continuity is left to the existing placement treatment. */
function isSpecialNode(node: Node): boolean {
  return (
    node.topLeft === undefined ||
    node.edges.length < 2 ||
    node.edges.length > 8 ||
    node.cluster !== undefined ||
    node.sequence !== undefined ||
    node.herdAssignment !== undefined ||
    ((node.graph as Graph).containers.get(node)?.length ?? 0) !== 0
  );
}

/** The unit rays from the node's center to the other ends of its plain directed edges. */
function collectRays(node: Node, s: EdgeReplacements): Ray[] {
  const rays: Ray[] = [];
  const topLeft = node.topLeft as { x: number; y: number };
  const cx = topLeft.x + node.width / 2;
  const cy = topLeft.y + node.height / 2;
  node.edges.forEach((e, i) => {
    if (
      e.isInvisible ||
      e.from === e.to ||
      hasTableColumn(e) ||
      hasSourceArrow(e) === hasTargetArrow(e) ||
      s.nRepl[i] !== node
    ) {
      return;
    }
    const adj = s.aRepl[i];
    if (adj?.topLeft === undefined || adj.container !== node.container) return;
    let incoming = e.to === node;
    if (hasSourceArrow(e)) incoming = !incoming;
    const direction = incoming ? INCOMING : OUTGOING;
    const duplicate = rays.find((ray) => ray.node === adj);
    if (duplicate !== undefined) {
      // Parallel edges share one geometric ray. Reciprocal edges retain both roles
      // regardless of their declaration order.
      duplicate.directions |= direction;
      return;
    }
    const x = adj.topLeft.x + adj.width / 2 - cx;
    const y = adj.topLeft.y + adj.height / 2 - cy;
    const length = hypot(x, y);
    if (length === 0) return;
    rays.push({ node: adj, x: x / length, y: y / length, directions: direction });
  });
  return rays;
}

/**
 * Go's `flowContinuityCost`: treats paths through a node as a visual unit. An incoming and
 * outgoing connection should have at least one recognizable continuation; branches should
 * leave enough angular room to read their separate attachments. A fixed, small incident-degree
 * limit bounds the pair work in every existing placement candidate. Group vessels,
 * port-specific edges and cross-container abstractions retain their existing placement
 * treatment.
 */
export function flowContinuityCost(node: Node, s: EdgeReplacements): number {
  if (isSpecialNode(node)) return 0;
  const rays = collectRays(node, s);
  let spine = Infinity;
  let branchSum = 0;
  let branches = 0;
  for (let i = 0; i < rays.length; i++) {
    for (let j = i + 1; j < rays.length; j++) {
      const ri = rays[i] as Ray;
      const rj = rays[j] as Ray;
      const dot = Math.max(-1, Math.min(1, ri.x * rj.x + ri.y * rj.y));
      const a = ri.directions;
      const b = rj.directions;
      if ((a & INCOMING && b & OUTGOING) || (a & OUTGOING && b & INCOMING)) {
        spine = Math.min(spine, 1 + dot);
      }
      if (a & b) {
        // Directions less than 60 degrees apart compete for a small visual wedge at the
        // attachment; wider angles incur no cost. A reciprocal pair can also be a
        // continuation, but each pair contributes to the branch average only once.
        branchSum += Math.max(0, 2 * dot - 1);
        branches++;
      }
    }
  }
  let cost = 0;
  if (spine !== Infinity) cost += FLOW_SPINE_WEIGHT * spine;
  if (branches > 0) cost += (FLOW_BRANCH_WEIGHT * branchSum) / branches;
  return graphTurnCost(node.graph as Graph) * cost;
}
