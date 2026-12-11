// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/discovery.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/discovery.go (d2 411e9ce52): the
// tests an automatically found hierarchy must pass: `isValid`, `minimumWorkflowExtentFits`,
// `countEdgeDirection` and `is1N1`, with the constants they use.

import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { directedEndpoints, isDirected } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { MIN_PORT_CLEARANCE } from '../layoutgraph/geometry-policy.ts';
import { allDescendantNodes } from '../layoutgraph/graph-placement.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Hierarchy } from '../layoutgraph/hierarchy.ts';
import { adjacent } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_GRAPH_SIZE } from '../limits/work.ts';
import type { HierarchyDiscovery } from './discovery.ts';
import { isHorizontalHierarchy } from './orientation.ts';
import {
  countHierarchyStructuralEdges,
  CROSSING_SPACING,
  isHierarchyStructuralEdge,
  SIBLING_SPACING,
} from './placement-node.ts';

const MIN_HIERARCHY_LEVELS = 3;
// Automatic workflow recognition is for modest graphs: long rank axes and dense edge sets can
// exhaust the geometry or placement budgets.
const MAX_AUTOMATIC_WORKFLOW_NODES = 128;
const MAX_AUTOMATIC_WORKFLOW_EDGES = 256;

function levelOf(h: Hierarchy, node: Node | undefined): number {
  return node === undefined ? 0 : (h.levels.get(node) ?? 0);
}

/** The members and all their descendants. */
function uniqueMembers(h: Hierarchy, g: Graph): Set<Node> {
  const unique = new Set<Node>();
  for (const node of h.levels.keys()) {
    unique.add(node);
    for (const descendant of allDescendantNodes(g, node, false)) unique.add(descendant);
  }
  return unique;
}

/** Whether a member has more structural edges of its own than twice √(member count). */
function hasDenselyConnectedNode(
  unique: ReadonlySet<Node>,
  edgeAbductions: readonly EdgeAbduction[] | undefined
): boolean {
  const abducted = new Map<Node | undefined, number>();
  for (const ea of edgeAbductions ?? []) {
    if (!isHierarchyStructuralEdge(ea.edge)) continue;
    if (ea.originallyFrom !== undefined) {
      abducted.set(ea.currentFrom, (abducted.get(ea.currentFrom) ?? 0) + 1);
    }
    if (ea.originallyTo !== undefined) {
      abducted.set(ea.currentTo, (abducted.get(ea.currentTo) ?? 0) + 1);
    }
  }
  const maxEdges = Math.trunc(2 * Math.ceil(Math.sqrt(unique.size)));
  for (const node of unique) {
    if (countHierarchyStructuralEdges(node) - (abducted.get(node) ?? 0) > maxEdges) return true;
  }
  return false;
}

/**
 * Go's `(*Discovery).isValid`: a compact hierarchy whose edges mostly point forward. A fully
 * directed branched workflow keeps its reading order even when it is too tall. A split and
 * rejoin (`is1N1`) is kept only when its scope names a direction, and then it is recorded.
 */
export function isValid(
  d: HierarchyDiscovery,
  h: Hierarchy,
  g: Graph,
  edgeAbductions: readonly EdgeAbduction[] | undefined,
  sourceCount: number,
  sinkCount: number
): boolean {
  if (h.levelCount < MIN_HIERARCHY_LEVELS) return false;
  // A square hierarchy has levelCount levels of levelCount nodes.
  const unique = uniqueMembers(h, g);
  const aspectRatio = unique.size / (h.levelCount * h.levelCount);
  const tooTall = aspectRatio < 0.5;
  const tooWide = aspectRatio > 2.0;
  // At least 60% of the structural edges point forward; the workflow exception wants all.
  const { forward, backOrNeutral } = countEdgeDirection(h, g);
  const edgesFlowInOneDirection = forward >= 1.5 * backOrNeutral;
  const allEdgesForward = backOrNeutral === 0;
  // More nodes than ranks needs a parallel rank. Only top-level blocks count.
  let branchedWorkflow =
    g.nodes.length > h.levelCount &&
    sourceCount === 1 &&
    sinkCount === 1 &&
    allEdgesForward &&
    unique.size <= MAX_AUTOMATIC_WORKFLOW_NODES &&
    forward + backOrNeutral <= MAX_AUTOMATIC_WORKFLOW_EDGES;
  if (tooTall && branchedWorkflow && !minimumWorkflowExtentFits(h, g)) branchedWorkflow = false;
  if (
    tooWide ||
    (tooTall && !branchedWorkflow) ||
    !edgesFlowInOneDirection ||
    hasDenselyConnectedNode(unique, edgeAbductions)
  ) {
    return false;
  }
  if (!is1N1(h, edgeAbductions)) return true;
  // A cluster can turn a split and rejoin onto another axis. Keep the flow of its directed
  // branches when the author names this scope's direction; keep plain diamonds flexible.
  const explicitDirection = g.directions.has((g.nodes[0] as Node).container);
  if (
    d.skipDirectedSplitJoins ||
    !explicitDirection ||
    !branchedWorkflow ||
    !minimumWorkflowExtentFits(h, g)
  ) {
    return false;
  }
  d.usedDirectedSplitJoin = true;
  return true;
}

/**
 * Go's `minimumWorkflowExtentFits`: the ranks at their current sizes and the least gaps fit
 * TALA's largest drawing. Container fitting and padding can still grow them.
 */
export function minimumWorkflowExtentFits(h: Hierarchy, g: Graph): boolean {
  const horizontal = isHorizontalHierarchy(g.nodes);
  const levelSize = Array.from({ length: h.levelCount }, () => 0);
  const levelBreadth = Array.from({ length: h.levelCount }, () => 0);
  for (const [node, level] of h.levels) {
    const size = horizontal ? node.width : node.height;
    const breadth = horizontal ? node.height : node.width;
    levelSize[level] = Math.max(levelSize[level] as number, size);
    levelBreadth[level] = (levelBreadth[level] as number) + Math.ceil(breadth) + SIBLING_SPACING;
    if (levelBreadth[level] - SIBLING_SPACING > MAX_GRAPH_SIZE) return false;
  }
  let extent = (h.levelCount - 1) * (CROSSING_SPACING + 2 * MIN_PORT_CLEARANCE);
  for (const size of levelSize) extent += Math.ceil(size);
  return extent <= MAX_GRAPH_SIZE;
}

/**
 * Go's `countEdgeDirection`: structural edges directed from a lower level to a higher one,
 * and the rest (backwards, undirected, both ways).
 */
export function countEdgeDirection(
  h: Hierarchy,
  g: Graph
): { forward: number; backOrNeutral: number } {
  let forward = 0;
  let structural = 0;
  for (const e of g.edges) {
    if (!isHierarchyStructuralEdge(e)) continue;
    structural++;
    if (!isDirected(e)) continue;
    const ends = directedEndpoints(e);
    if (levelOf(h, ends?.to) > levelOf(h, ends?.from)) forward++;
  }
  return { forward, backOrNeutral: structural - forward };
}

/** A terminal stands for one real endpoint on every branch, abducted or not. */
function terminalHasOneEndpoint(
  terminal: Node,
  originals: ReadonlyMap<Edge, EdgeAbduction>
): boolean {
  let first: Node | undefined;
  for (const edge of terminal.edges) {
    if (!isHierarchyStructuralEdge(edge)) continue;
    let endpoint = terminal;
    const original = originals.get(edge);
    if (original !== undefined) {
      if (edge.from === terminal && original.originallyFrom !== undefined) {
        endpoint = original.originallyFrom;
      } else if (edge.to === terminal && original.originallyTo !== undefined) {
        endpoint = original.originallyTo;
      }
    }
    if (first !== undefined && first !== endpoint) return false;
    first = endpoint;
  }
  return true;
}

/** Every middle node has an edge to level 0 and one to level 2, and no other. */
function middleJoinsBoth(h: Hierarchy, node: Node): boolean {
  let hasEdgeAbove = false;
  let hasEdgeBelow = false;
  for (const e of node.edges) {
    if (!isHierarchyStructuralEdge(e)) continue;
    const level = levelOf(h, adjacent(node, e));
    if (level === 0) hasEdgeAbove = true;
    else if (level === 2) hasEdgeBelow = true;
    else return false;
    if (hasEdgeAbove && hasEdgeBelow) break;
  }
  return hasEdgeAbove && hasEdgeBelow;
}

/**
 * Go's `is1N1`: three levels, one source above any number of middle nodes above one sink, the
 * source and sink each one real endpoint, every middle node joined to both, and no edge from
 * the source straight to the sink.
 */
export function is1N1(h: Hierarchy, edgeAbductions: readonly EdgeAbduction[] | undefined): boolean {
  if (h.levelCount !== 3) return false;
  const nodesByLevel = membersByLevel(h);
  const top = nodesByLevel.get(0) ?? [];
  const bottom = nodesByLevel.get(2) ?? [];
  if (top.length !== 1 || bottom.length !== 1) return false;
  const originals = new Map<Edge, EdgeAbduction>();
  for (const abduction of edgeAbductions ?? []) originals.set(abduction.edge, abduction);
  const source = top[0] as Node;
  if (!terminalHasOneEndpoint(source, originals)) return false;
  if (!terminalHasOneEndpoint(bottom[0] as Node, originals)) return false;
  for (const node of nodesByLevel.get(1) ?? []) if (!middleJoinsBoth(h, node)) return false;
  return sourceReachesOnlyMiddle(h, source);
}

function membersByLevel(h: Hierarchy): Map<number, Node[]> {
  const nodesByLevel = new Map<number, Node[]>();
  for (const [node, level] of h.levels) {
    const list = nodesByLevel.get(level);
    if (list === undefined) nodesByLevel.set(level, [node]);
    else list.push(node);
  }
  return nodesByLevel;
}

/** The source has no edge straight to the sink. */
function sourceReachesOnlyMiddle(h: Hierarchy, source: Node): boolean {
  for (const e of source.edges) {
    if (!isHierarchyStructuralEdge(e)) continue;
    if (levelOf(h, adjacent(source, e)) !== 1) return false;
  }
  return true;
}
