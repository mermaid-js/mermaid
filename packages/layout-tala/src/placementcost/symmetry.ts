// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/symmetry.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/symmetry.go (d2 411e9ce52):
// `NodesSymmetry`, `NodeSymmetry`, `nodeSymmetryInFrame`, `symmetryScoreInto`, `obstructed`,
// `ColumnCrossingCost` and `isMirrored`.
//
// What the port leaves out, without effect on a value: Go's cancellation polling (D775), the
// pooled frame buffers and membership maps of its `symmetryWorkspace`, and the per-evaluation
// memo of neighbour symmetry, which Go enables only for a context that can be cancelled.

import type { Point } from '../geo/point.ts';
import { newPoint } from '../geo/point.ts';
import { isActiveCluster } from '../layoutgraph/cluster.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { isActiveSequence } from '../layoutgraph/sequence.ts';
import { facingTablePorts } from '../layoutgraph/edge-table-ports.ts';
import { isSequenceVessel } from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { CROSSING_COST_WEIGHT } from '../layoutgraph/geometry-policy.ts';
import {
  adjacent,
  area,
  center,
  distanceTo,
  isClusterVessel,
  isContainerNode,
  isDescendantOf,
  isTable,
  overlapsAlongDimension,
  passesThrough,
} from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { countSegmentCrossings } from '../layoutgraph/segment-crossing.ts';
import type { CrossingSegment } from '../layoutgraph/segment-crossing.ts';
import { SYMMETRY_TOLERANCE_BAND } from './geometry.ts';
import { excludesNode, includingBounds, scoringNodeBounds } from './obstruction-bounds.ts';
import type { ObstructionBounds } from './obstruction-bounds.ts';

/** Go's `NodesSymmetry`: local symmetry scores of `nodes`, summed in order. */
export function nodesSymmetry(
  nodes: readonly Node[],
  edgeAbductions: readonly EdgeAbduction[] | undefined
): number {
  let sum = 0;
  for (const node of nodes) sum += nodeSymmetryWith(node, edgeAbductions, true);
  return sum;
}

/** Go's `NodeSymmetry`: a node and the neighboring symmetry it contributes to. */
export function nodeSymmetry(
  node: Node,
  edgeAbductions: readonly EdgeAbduction[] | undefined
): number {
  return nodeSymmetryWith(node, edgeAbductions, true);
}

/** The nodes one level of the symmetry recursion works on (Go's `symmetryFrame`). */
interface SymmetryFrame {
  /** Container children with protruding edges. */
  children: Node[];
  /** The distinct neighbors. */
  deduped: Node[];
  /** `children` and `deduped` together. */
  added: Set<Node>;
  /** Which abductions this level has used. */
  used: boolean[];
}

function addChild(frame: SymmetryFrame, node: Node): void {
  frame.children.push(node);
  frame.added.add(node);
}

function addAdjacent(frame: SymmetryFrame, node: Node): void {
  frame.deduped.push(node);
  frame.added.add(node);
}

/**
 * We consider container children with protruding edges like neighbors for symmetry: their
 * score matters for the container score. Within node placement, abductions discern the
 * children; otherwise the nodes next to a child are the right ones.
 */
function collectChildren(
  frame: SymmetryFrame,
  node: Node,
  edgeAbductions: readonly EdgeAbduction[] | undefined
): void {
  if (edgeAbductions === undefined) {
    for (const child of (node.graph as Graph).containers.get(node) ?? []) {
      for (const e of child.edges) {
        const adj = adjacent(child, e);
        // We only want to consider symmetry of child nodes with protrusions.
        if (!isDescendantOf(adj.container, node)) {
          addChild(frame, child);
          break;
        }
      }
    }
    return;
  }
  edgeAbductions.forEach((abduction, i) => {
    if (frame.used[i] === true) return;
    if (abduction.currentFrom === node && abduction.originallyFrom !== undefined) {
      frame.used[i] = true;
      if (frame.added.has(abduction.originallyFrom)) return;
      addChild(frame, abduction.originallyFrom);
    }
    if (abduction.currentTo === node && abduction.originallyTo !== undefined) {
      frame.used[i] = true;
      if (frame.added.has(abduction.originallyTo)) return;
      addChild(frame, abduction.originallyTo);
    }
  });
}

/** Whether the edge's far end is connected to a child of the container `node` instead. */
function isConnectedToChild(
  frame: SymmetryFrame,
  node: Node,
  adjacentNode: Node,
  abductions: readonly EdgeAbduction[]
): boolean {
  // Say A and A's container are both connected to B. We have already considered A's symmetry,
  // so B counts as an adjacent node only if it is not connected to a child.
  for (let i = 0; i < abductions.length; i++) {
    const abduction = abductions[i] as EdgeAbduction;
    if (
      abduction.currentFrom === node &&
      abduction.currentTo === adjacentNode &&
      abduction.originallyFrom !== undefined
    )
      return true;
    if (abduction.currentFrom === adjacentNode && abduction.currentTo === node) {
      frame.used[i] = true;
      if (abduction.originallyTo !== undefined) return true;
    }
  }
  return false;
}

/** For symmetry an abduction at a cluster or sequence vessel is not looked at. */
function skipsForSymmetry(abduction: EdgeAbduction, graph: Graph): boolean {
  // For symmetry, use cluster vessels.
  if (isClusterVessel(abduction.currentFrom) || isClusterVessel(abduction.currentTo)) return true;
  return (
    isSequenceVessel(graph, abduction.currentFrom) || isSequenceVessel(graph, abduction.currentTo)
  );
}

/**
 * Resolves the far end of an edge to the node it stands for in symmetry: for node B in
 * "A in a container, both connected to B", the node adjacent to A rather than A's container.
 */
function resolveAdjacent(
  frame: SymmetryFrame,
  node: Node,
  adjacentNode: Node,
  abductions: readonly EdgeAbduction[]
): Node {
  const graph = node.graph as Graph;
  let replacement = adjacentNode;
  for (let i = 0; i < abductions.length; i++) {
    const abduction = abductions[i] as EdgeAbduction;
    if (frame.used[i] === true || skipsForSymmetry(abduction, graph)) continue;
    if (abduction.currentFrom === node && abduction.currentTo === adjacentNode) {
      frame.used[i] = true;
      replacement = abduction.originallyTo ?? replacement;
      break;
    }
    if (abduction.currentFrom === adjacentNode && abduction.currentTo === node) {
      frame.used[i] = true;
      replacement = abduction.originallyFrom ?? replacement;
      break;
    }
  }
  // For clusters within containers, the abduction still points at the cluster node.
  if (isActiveCluster(replacement.cluster)) return (replacement.cluster as { vessel: Node }).vessel;
  if (isActiveSequence(replacement.sequence))
    return (replacement.sequence as { vessel: Node }).vessel;
  return replacement;
}

/** The nodes the abductions connect to `node`, for the children whose edges were all abducted. */
function abductedNeighbor(node: Node, abduction: EdgeAbduction, graph: Graph): Node | undefined {
  let connected: Node | undefined;
  if (abduction.originallyFrom === node) {
    // When the adjacent node is also a container.
    if (
      abduction.originallyTo !== undefined &&
      abduction.currentTo !== undefined &&
      !isClusterVessel(abduction.currentTo) &&
      !isSequenceVessel(graph, abduction.currentTo)
    ) {
      connected = abduction.originallyTo;
    } else {
      connected = abduction.currentTo;
    }
  }
  if (abduction.originallyTo === node) {
    if (
      abduction.originallyFrom !== undefined &&
      abduction.currentFrom !== undefined &&
      !isClusterVessel(abduction.currentFrom) &&
      !isSequenceVessel(graph, abduction.currentFrom)
    ) {
      connected = abduction.originallyFrom;
    } else {
      connected = abduction.currentFrom;
    }
  }
  return connected;
}

/** The distinct neighbors of `node`: its edges' far ends, then what abductions connect it to. */
function collectNeighbors(
  frame: SymmetryFrame,
  node: Node,
  abductions: readonly EdgeAbduction[]
): void {
  const graph = node.graph as Graph;
  for (const e of node.edges) {
    const adjacentNode = adjacent(node, e);
    if (isContainerNode(node) && isConnectedToChild(frame, node, adjacentNode, abductions)) {
      continue;
    }
    const replacement = resolveAdjacent(frame, node, adjacentNode, abductions);
    if (frame.added.has(replacement)) continue;
    addAdjacent(frame, replacement);
  }

  // When we resolve symmetry for children during node placement, all their edges were
  // abducted to their containers, so here we find those.
  for (const abduction of abductions) {
    const connected = abductedNeighbor(node, abduction, graph);
    if (connected === undefined) continue;
    if (frame.added.has(connected)) continue;
    addAdjacent(frame, connected);
  }
}

/**
 * Go's `nodeSymmetryInFrame` and its entry points: `node`'s symmetry. With `checkNeighbors`,
 * a neighbor that no pair matched adds its own symmetry (without its neighbors'): node A may
 * have no symmetry itself, but it still should not move because it contributes to B's.
 */
export function nodeSymmetryWith(
  node: Node,
  edgeAbductions: readonly EdgeAbduction[] | undefined,
  checkNeighbors: boolean
): number {
  const abductions = edgeAbductions ?? [];
  const frame: SymmetryFrame = {
    children: [],
    deduped: [],
    added: new Set(),
    used: abductions.map(() => false),
  };
  let score = 0;
  let maxScore = 0;

  if (isContainerNode(node)) {
    collectChildren(frame, node, edgeAbductions);
    for (const child of frame.children) {
      score += nodeSymmetryWith(child, edgeAbductions, checkNeighbors);
      maxScore++;
    }
  }

  collectNeighbors(frame, node, abductions);

  const neighbors = frame.deduped.filter((adj) => !(distanceTo(node, adj, true) > 1200));
  const { score: pairScore, matched } = symmetryScore(node, neighbors);
  score += pairScore;
  maxScore += neighbors.length;

  if (checkNeighbors) {
    neighbors.forEach((adjacentNode, i) => {
      if (matched[i] === true) return;
      score += nodeSymmetryWith(adjacentNode, edgeAbductions, false);
    });
  }

  // No adjacent nodes, not a container of a child with protruding edges.
  if (maxScore === 0) return 0;
  return score / maxScore;
}

/**
 * One axis of Go's `isMirrored`: the ranges `a` and `b` lie on opposite sides of the axis line
 * at roughly equal distances. Ranges that start at the same place do not mirror, and a NaN
 * start lets the test through, as in Go's if-chain.
 */
function straddlesAxis(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
  axisVal: number,
  tolerance: number
): boolean {
  if (aStart > bStart) {
    return (
      axisVal > bEnd &&
      axisVal < aStart &&
      !(Math.abs(aStart - axisVal - (axisVal - bEnd)) > tolerance)
    );
  }
  if (aStart < bStart) {
    return (
      axisVal > aEnd &&
      axisVal < bStart &&
      !(Math.abs(bStart - axisVal - (axisVal - aEnd)) > tolerance)
    );
  }
  return true;
}

/** Go's `isMirrored`: `nodeA` is mirrored to `nodeB` across the axis line (`isXAxis`: vertical). */
export function isMirrored(nodeA: Node, nodeB: Node, isXAxis: boolean, axisVal: number): boolean {
  const a = nodeA.topLeft as Point;
  const b = nodeB.topLeft as Point;
  const tolerance = SYMMETRY_TOLERANCE_BAND * (nodeA.graph as Graph).cellSize;
  // The centers on the other axis match.
  if (isXAxis) {
    if (a.x === b.x) return false;
    if (!straddlesAxis(a.x, a.x + nodeA.width, b.x, b.x + nodeB.width, axisVal, tolerance)) {
      return false;
    }
    return (
      Math.abs((a.y + (a.y + nodeA.height)) / 2.0 - (b.y + (b.y + nodeB.height)) / 2.0) <= tolerance
    );
  }
  if (a.y === b.y) return false;
  if (!straddlesAxis(a.y, a.y + nodeA.height, b.y, b.y + nodeB.height, axisVal, tolerance)) {
    return false;
  }
  return (
    Math.abs((a.x + (a.x + nodeA.width)) / 2.0 - (b.x + (b.x + nodeB.width)) / 2.0) <= tolerance
  );
}

/** Whether `s` can block a line from `centerNode` to `a` or `b`: Go's skips in `obstructed`. */
function isObstacleCandidate(
  s: Node | undefined,
  centerNode: Node,
  a: Node,
  b: Node,
  bounds: ObstructionBounds
): s is Node {
  if (s?.topLeft === undefined || excludesNode(bounds, s)) return false;
  if (s.graph !== centerNode.graph || s === centerNode || s === a || s === b) return false;
  if (isDescendantOf(centerNode, s) || isDescendantOf(a, s) || isDescendantOf(b, s)) return false;
  return !(isDescendantOf(s, centerNode) || isDescendantOf(s, a) || isDescendantOf(s, b));
}

/**
 * Go's `obstructed`: whether a sibling in `sib1` or `sib2` blocks the straight line from
 * `centerNode`'s center to `a`'s or `b`'s.
 */
export function obstructed(
  centerNode: Node,
  a: Node,
  b: Node,
  sib1: readonly (Node | undefined)[],
  sib2: readonly (Node | undefined)[]
): boolean {
  const bounds = includingBounds(
    includingBounds(scoringNodeBounds(centerNode), scoringNodeBounds(a)),
    scoringNodeBounds(b)
  );
  const blocks = (s: Node): boolean => {
    const centerPoint = center(centerNode);
    return passesThrough(s, centerPoint, center(a)) || passesThrough(s, centerPoint, center(b));
  };
  const check = (sibs: readonly (Node | undefined)[]): boolean =>
    sibs.some((s) => isObstacleCandidate(s, centerNode, a, b, bounds) && blocks(s));
  return check(sib1) || check(sib2);
}

/**
 * How well `n1` and `n2` mirror each other around `node`: 2 across the node's center, 0.5
 * when they only mirror, and -Infinity when they do not mirror (or are too different in size).
 */
function mirrorScore(node: Node, n1: Node, n2: Node): number {
  // We only want mirrored nodes under the same container; anything else does not look
  // aesthetically symmetrical, even if it is (in a larger graph at least).
  if (n1.container !== n2.container) return -Infinity;
  // When nodes vary by a lot in size, it also does not come off as symmetrical.
  const area1 = area(n1);
  const area2 = area(n2);
  if (area1 > 2 * area2 || area2 > 2 * area1) return -Infinity;

  // The two nodes can be symmetrical across the x or y axis, never both.
  const topLeft = node.topLeft as Point;
  for (const isX of [true, false]) {
    const axis = isX ? topLeft.x + node.width / 2 : topLeft.y + node.height / 2;
    if (isMirrored(n1, n2, isX, axis)) {
      const through =
        overlapsAlongDimension(node, n1, isX, true) && overlapsAlongDimension(node, n2, isX, true);
      return through ? 2 : 0.5;
    }
  }
  return -Infinity;
}

/** The best mirrored partner of `neigh[i]` among the neighbors after it, with its score. */
function bestPartner(
  node: Node,
  neigh: readonly Node[],
  i: number,
  matched: boolean[],
  ownSiblings: readonly Node[]
): { best: number; bestIdx: number } {
  const n1 = neigh[i] as Node;
  const otherSiblings =
    n1.container !== node.container
      ? ((node.graph as Graph).containers.get(n1.container) ?? [])
      : [];
  let bestIdx = -1;
  let best = 0;
  for (let j = i + 1; j < neigh.length; j++) {
    if (matched[j] === true) continue;
    const n2 = neigh[j] as Node;
    const ms = mirrorScore(node, n1, n2);
    // skip the obstruction search if the nodes are not aligned
    if (ms < 0) continue;
    // We only want to count mirrored objects when nothing is in the way from node to them.
    if (obstructed(node, n1, n2, ownSiblings, otherSiblings)) continue;
    if (ms > best) {
      best = ms;
      bestIdx = j;
      if (ms === 2) break;
    }
  }
  return { best, bestIdx };
}

/**
 * Go's `symmetryScoreInto`: scores how `neigh` mirror each other around `node`. `matched` tells
 * which neighbors a pair matched.
 *
 * Symmetrical through the center is ideal; a pair on two sides of a node that is not through
 * its center is not bad and is rewarded with a small score.
 */
export function symmetryScore(
  node: Node,
  neigh: readonly Node[]
): { score: number; matched: boolean[] } {
  const matched: boolean[] = neigh.map(() => false);
  if (neigh.length < 2) return { score: 0, matched };

  let score = 0;
  const ownSiblings = (node.graph as Graph).containers.get(node.container) ?? [];
  for (let i = 0; i < neigh.length; i++) {
    if (matched[i] === true) continue;
    const { best, bestIdx } = bestPartner(node, neigh, i, matched, ownSiblings);
    if (bestIdx !== -1) {
      matched[i] = true;
      matched[bestIdx] = true;
      score += best;
    }
  }
  return { score, matched };
}

/** Go's `ColumnCrossingCost`: crossings between the labeled table-column edges of a table. */
export function columnCrossingCost(
  node: Node,
  edgeAbductions: readonly EdgeAbduction[] | undefined
): number {
  if (!isTable(node)) return 0;
  const edgeToAbduction = new Map<unknown, EdgeAbduction>();
  for (const abduction of edgeAbductions ?? []) edgeToAbduction.set(abduction.edge, abduction);

  const segments: CrossingSegment[] = [];
  for (const e of node.edges) {
    const abduction = edgeToAbduction.get(e);
    const ports =
      abduction !== undefined
        ? facingTablePorts(e, abduction.originallyFrom, abduction.originallyTo)
        : facingTablePorts(e, undefined, undefined);
    if (!ports.hasFrom || !ports.hasTo) continue;
    segments.push({
      start: newPoint((ports.from as Point).x, (ports.from as Point).y),
      end: newPoint((ports.to as Point).x, (ports.to as Point).y),
    });
  }
  const crossings = countSegmentCrossings(segments);
  return CROSSING_COST_WEIGHT * crossings * (node.graph as Graph).cellSize;
}
