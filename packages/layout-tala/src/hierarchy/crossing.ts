// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/crossing.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/crossing.go (d2 411e9ce52): vertex
// ordering within ranks after section 3 of Gansner et al., "A Technique for Drawing Directed
// Graphs" (1993): `initializeRanks`, `minimizeHierarchyCrossings`, `minimizeCrossings`,
// `bestIndexBySwappingNeighbors`, `crossLevelSegments`, `iterAllDescendants`, `allDescendants`,
// `addLengths`, `countCrossings`, `sortLevelNodesByAdacencyPosition` and `computeLevelRanks`.
//
// Unlike the paper, containers are ordered as blocks and then their children among
// themselves, an equal crossing count is broken by the total edge length, and one direction is
// counted at a time.
// cspell:ignore Adacency Gansner

import { euclideanDistance } from '../geo/route.ts';
import { precisionCompare } from '../geo/precision.ts';
import { countSegmentCrossings } from '../layoutgraph/segment-crossing.ts';
import type { CrossingSegment } from '../layoutgraph/segment-crossing.ts';
import { sortStableFunc } from '../xsort/index.ts';
import type { PlacementNode } from './placement-node.ts';
import { swap } from '../go-sort/pdqsort.ts';

const CROSSING_COMPARISON_PRECISION = 0.0001;

/** Nodes by level; levels run from 0 without a gap, as Go's `len(byLevel)` loops assume. */
export type ByLevel = Map<number, PlacementNode[]>;

/** The nodes of `level`; Go reads a missing level as an empty slice. */
export function levelNodes(byLevel: ByLevel, level: number): PlacementNode[] {
  return byLevel.get(level) ?? [];
}

/** Go's `crossingScratch`: the Fenwick counts the crossing count reuses. */
export interface CrossingScratch {
  rankCounts: [number, number][];
}

export function newCrossingScratch(): CrossingScratch {
  return { rankCounts: [] };
}

/** Go's `initializeRanks`. */
export function initializeRanks(byLevel: ByLevel): void {
  for (let i = 0; i < byLevel.size; i++) computeLevelRanks(levelNodes(byLevel, i));
}

/** Go's `minimizeHierarchyCrossings`: as many sweeps over the levels as the widest has nodes. */
export function minimizeHierarchyCrossings(byLevel: ByLevel): void {
  let widestLevel = 0;
  for (const nodes of byLevel.values()) widestLevel = Math.max(widestLevel, nodes.length);
  const scratch = newCrossingScratch();
  for (let n = 0; n < widestLevel; n++) {
    for (let level = 0; level < byLevel.size; level++) {
      minimizeCrossings(levelNodes(byLevel, level), byLevel, level > 0, scratch);
    }
  }
}

function isBetter(crossings: number, length: number, best: number, bestLength: number): boolean {
  if (crossings < best) return true;
  return (
    crossings === best && precisionCompare(length, bestLength, CROSSING_COMPARISON_PRECISION) === -1
  );
}

/**
 * Go's `minimizeCrossings`: sorts the level towards its neighbours above (below, for the top
 * level), tries each node against its next three, then does the same inside each container.
 */
export function minimizeCrossings(
  nodes: PlacementNode[],
  byLevel: ByLevel,
  isTopDown: boolean,
  scratch: CrossingScratch
): void {
  sortLevelNodesByAdacencyPosition(nodes, isTopDown);
  const level = (nodes[0] as PlacementNode).level;
  computeLevelRanks(levelNodes(byLevel, level));
  const segments = crossLevelSegments(nodes, true, true);
  let crossings = countCrossings(scratch, segments);
  let length = addLengths(segments);
  for (let j = 0; j < nodes.length; j++) {
    const best = bestIndexBySwappingNeighbors(nodes, j, byLevel, scratch);
    if (isBetter(best.crossings, best.length, crossings, length)) {
      crossings = best.crossings;
      length = best.length;
      swap(nodes, j, best.index);
    }
    computeLevelRanks(levelNodes(byLevel, (nodes[0] as PlacementNode).level));
  }
  for (const node of nodes) {
    if (node.children.length > 0 && node.optimizeChildrenCrossings) {
      minimizeCrossings(node.children, byLevel, isTopDown, scratch);
    }
  }
}

/**
 * Go's `bestIndexBySwappingNeighbors`: the best of swapping node `nodeIndex` with each of the
 * three nodes after it (wrapping round). The level is left as it was.
 */
export function bestIndexBySwappingNeighbors(
  nodes: PlacementNode[],
  nodeIndex: number,
  byLevel: ByLevel,
  scratch: CrossingScratch
): { crossings: number; length: number; index: number } {
  let bestCrossing = Infinity;
  let bestLength = Infinity;
  let bestIndex = 0;
  for (let i = nodeIndex + 1; i < nodeIndex + 4; i++) {
    const j = i % nodes.length;
    swap(nodes, nodeIndex, j);
    computeLevelRanks(levelNodes(byLevel, (nodes[nodeIndex] as PlacementNode).level));
    const segments = crossLevelSegments(nodes, true, true);
    const newCrossings = countCrossings(scratch, segments);
    const newLength = addLengths(segments);
    if (isBetter(newCrossings, newLength, bestCrossing, bestLength)) {
      bestCrossing = newCrossings;
      bestIndex = j;
      bestLength = newLength;
    }
    swap(nodes, j, nodeIndex);
  }
  return { crossings: bestCrossing, length: bestLength, index: bestIndex };
}

function segmentTo(pn: PlacementNode, connected: PlacementNode): CrossingSegment {
  return {
    start: { x: pn.rank, y: pn.level },
    end: { x: connected.rank, y: connected.level },
  };
}

function compareSegments(a: CrossingSegment, b: CrossingSegment): number {
  if (a.start.x === b.start.x) {
    if (a.end.x < b.end.x) return -1;
    return b.end.x < a.end.x ? 1 : 0;
  }
  if (a.start.x < b.start.x) return -1;
  return b.start.x < a.start.x ? 1 : 0;
}

/**
 * Go's `(*crossingScratch).crossLevelSegments`: one segment, in (rank, level) space, for each
 * edge of the nodes and their descendants to the level above and below, by start rank, then
 * end rank.
 */
export function crossLevelSegments(
  nodes: readonly PlacementNode[],
  aboves: boolean,
  belows: boolean
): CrossingSegment[] {
  const segments: CrossingSegment[] = [];
  iterAllDescendants(nodes, (pn) => {
    if (aboves) for (const connected of pn.aboves) segments.push(segmentTo(pn, connected));
    if (belows) for (const connected of pn.belows) segments.push(segmentTo(pn, connected));
  });
  sortStableFunc(segments, compareSegments);
  return segments;
}

/** Go's `iterAllDescendants`: the nodes, then each one's descendants, breadth by list. */
export function iterAllDescendants(
  nodes: readonly PlacementNode[],
  f: (pn: PlacementNode) => void
): void {
  for (const pn of nodes) f(pn);
  for (const pn of nodes) iterAllDescendants(pn.children, f);
}

/**
 * Go's `allDescendants`: the nodes and all their descendants; with `forOptimization`, not the
 * children of a node whose children stay in place.
 */
export function allDescendants(
  nodes: readonly PlacementNode[],
  forOptimization: boolean
): PlacementNode[] {
  const allNodes = [...nodes];
  for (const pn of nodes) {
    if (!forOptimization || pn.optimizeChildrenCrossings) {
      allNodes.push(...allDescendants(pn.children, forOptimization));
    }
  }
  return allNodes;
}

/** Go's `addLengths`: the segments' lengths, summed in order. */
export function addLengths(segments: readonly CrossingSegment[]): number {
  let length = 0.0;
  for (const s of segments) length += euclideanDistance(s.start.x, s.start.y, s.end.x, s.end.y);
  return length;
}

/** Whether every segment runs from one level to an adjacent one, to small whole ranks. */
function fitsRankCount(segments: readonly CrossingSegment[]): number | undefined {
  const level = (segments[0] as CrossingSegment).start.y;
  let maxRank = 0;
  for (const segment of segments) {
    const rank = Math.trunc(segment.end.x);
    if (
      segment.start.y !== level ||
      Math.abs(segment.end.y - level) !== 1 ||
      rank < 0 ||
      rank !== segment.end.x ||
      Math.trunc(rank / segments.length) > 4
    ) {
      return undefined;
    }
    maxRank = Math.max(maxRank, rank);
  }
  return maxRank;
}

/**
 * Go's `(*crossingScratch).countCrossings`. The segments are sorted by start rank, then end
 * rank, so between two adjacent levels a crossing is a strict inversion of end ranks, which a
 * Fenwick tree for each side counts. Fewer than 32 segments, or segments that do not all join
 * adjacent levels with small whole ranks, go to the geometric count.
 */
export function countCrossings(
  scratch: CrossingScratch,
  segments: readonly CrossingSegment[]
): number {
  if (segments.length < 32) return countSegmentCrossings(segments);
  const maxRank = fitsRankCount(segments);
  if (maxRank === undefined) return countSegmentCrossings(segments);
  const level = (segments[0] as CrossingSegment).start.y;
  const size = maxRank + 2;
  scratch.rankCounts = Array.from({ length: size }, () => [0, 0]);
  const counts = scratch.rankCounts;
  let crossings = 0;
  const seen = [0, 0];
  for (const segment of segments) {
    const side = segment.end.y > level ? 1 : 0;
    const index = segment.end.x + 1;
    let greater = seen[side] as number;
    for (let i = index; i > 0; i -= i & -i) greater -= (counts[i] as [number, number])[side];
    crossings += greater;
    for (let i = index; i < size; i += i & -i) (counts[i] as [number, number])[side]++;
    seen[side] = (seen[side] as number) + 1;
  }
  return crossings;
}

/** The mean rank of a node's neighbours above (or below); 0 without any. */
function adjacentLevelAverage(pn: PlacementNode, useConnectionsAbove: boolean): number {
  const nodes = useConnectionsAbove ? pn.aboves : pn.belows;
  if (nodes.size === 0) return 0;
  let sum = 0;
  for (const connected of nodes) sum += connected.rank;
  return sum / nodes.size;
}

/** Go's `sortLevelNodesByAdacencyPosition`: a stable sort by the neighbours' mean rank. */
export function sortLevelNodesByAdacencyPosition(
  nodes: PlacementNode[],
  useConnectionsAbove: boolean
): void {
  sortStableFunc(nodes, (a, b) => {
    const aAverage = adjacentLevelAverage(a, useConnectionsAbove);
    const bAverage = adjacentLevelAverage(b, useConnectionsAbove);
    if (aAverage < bAverage) return -1;
    return bAverage < aAverage ? 1 : 0;
  });
}

/**
 * Go's `computeLevelRanks`: each node's rank in a depth-first walk, left to right, of the
 * level's nodes and their descendants.
 */
export function computeLevelRanks(nodes: readonly PlacementNode[]): void {
  const stack: PlacementNode[] = [];
  for (let i = 0; i < nodes.length; i++) stack.push(nodes[nodes.length - i - 1] as PlacementNode);
  for (let rank = 0; stack.length > 0; rank++) {
    const current = stack.pop() as PlacementNode;
    current.rank = rank;
    for (let i = current.children.length - 1; i > -1; i--) {
      stack.push(current.children[i] as PlacementNode);
    }
  }
}
