// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/sifting.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/sifting.go (d2 411e9ce52): global
// sifting after Matuszewski et al., "Using Sifting for k-Layer Straightline Crossing
// Minimization" (Fig. 1 and section 4): `globalSifting`, `nodesInDescendingDegreeOrder`,
// `buildNodeToSiblings`, `sifting` and `improved`.
//
// Each node, by descending degree, is swapped all the way right, then all the way left, and
// left at the best place seen. Unlike the paper, the edge length breaks ties; a round without
// improvement is repeated once accepting equal crossings, and then the sifting stops.
// cspell:ignore Matuszewski Straightline

import { PRECISION, precisionCompare } from '../geo/precision.ts';
import { compareNumbers } from '../go-sort/index.ts';
import { sortStableFunc } from '../xsort/index.ts';
import {
  addLengths,
  allDescendants,
  computeLevelRanks,
  countCrossings,
  crossLevelSegments,
  levelNodes,
  newCrossingScratch,
} from './crossing.ts';
import type { ByLevel, CrossingScratch } from './crossing.ts';
import { degree, graphNodeOf } from './placement-node.ts';
import type { PlacementNode } from './placement-node.ts';
import { nodeDebugId } from '../layoutgraph/node-placement-access.ts';
import { swap } from '../go-sort/pdqsort.ts';

/** The most rounds; the paper suggests no value. */
const MAX_SIFTING_ROUNDS = 10;

/** Go's `globalSifting`. */
export function globalSifting(byLevel: ByLevel): void {
  const queue = nodesInDescendingDegreeOrder(byLevel);
  const nodeToSiblings = buildNodeToSiblings(queue, byLevel);
  const scratch = newCrossingScratch();
  let improveIfEqualCrossings = false;
  for (let iter = 0; iter < MAX_SIFTING_ROUNDS; iter++) {
    let improvedAny = false;
    for (const node of queue) {
      const oldRank = node.rank;
      sifting(
        node,
        nodeToSiblings.get(node) as PlacementNode[],
        byLevel,
        improveIfEqualCrossings,
        scratch
      );
      if (node.rank !== oldRank) improvedAny = true;
    }
    if (!improvedAny) {
      // No improvement even reordering at equal crossings.
      if (improveIfEqualCrossings) break;
      improveIfEqualCrossings = true;
    } else {
      improveIfEqualCrossings = false;
    }
  }
}

/** Go's `nodesInDescendingDegreeOrder`: by degree, then from the top left. */
export function nodesInDescendingDegreeOrder(byLevel: ByLevel): PlacementNode[] {
  const nodes: PlacementNode[] = [];
  for (let level = 0; level < byLevel.size; level++) {
    nodes.push(...allDescendants(levelNodes(byLevel, level), true));
  }
  sortStableFunc(nodes, (a, b) => {
    const byDegree = compareNumbers(degree(b), degree(a));
    if (byDegree !== 0) return byDegree;
    const byLevelOrder = compareNumbers(a.level, b.level);
    if (byLevelOrder !== 0) return byLevelOrder;
    return compareNumbers(a.rank, b.rank);
  });
  return nodes;
}

/** Go's `buildNodeToSiblings`: the list a node is reordered within. */
export function buildNodeToSiblings(
  nodes: readonly PlacementNode[],
  byLevel: ByLevel
): Map<PlacementNode, PlacementNode[]> {
  const nodeToSiblings = new Map<PlacementNode, PlacementNode[]>();
  for (const node of nodes) {
    nodeToSiblings.set(
      node,
      node.container !== undefined ? node.container.children : levelNodes(byLevel, node.level)
    );
  }
  return nodeToSiblings;
}

interface Best {
  crossings: number;
  length: number;
  index: number;
}

/** Sifting's state: the siblings, the level and the best place seen. */
interface Sift {
  node: PlacementNode;
  siblings: PlacementNode[];
  byLevel: ByLevel;
  improveIfEqualCrossings: boolean;
  scratch: CrossingScratch;
  best: Best;
}

/** Swaps siblings `i` and `j`, re-ranks the level and keeps the new place if it is better. */
function trySwap(s: Sift, i: number, j: number, place: number): void {
  swap(s.siblings, i, j);
  computeLevelRanks(levelNodes(s.byLevel, s.node.level));
  const segments = crossLevelSegments(s.siblings, true, true);
  const crossings = countCrossings(s.scratch, segments);
  const length = addLengths(segments);
  if (improved(crossings, s.best.crossings, length, s.best.length, s.improveIfEqualCrossings)) {
    s.best = { crossings, length, index: place };
  }
}

function name(node: PlacementNode): string {
  return nodeDebugId(graphNodeOf(node));
}

/** Moves the node to the right end of its siblings, keeping the best place on the way. */
function siftRight(s: Sift): void {
  const { siblings, node } = s;
  if (node === siblings[siblings.length - 1]) {
    // Already the rightmost.
    s.best.index = siblings.length - 1;
    return;
  }
  for (let i = 0; i < siblings.length - 1; i++) {
    if (s.best.index === -1) {
      if (siblings[i] !== node) continue;
      s.best.index = i;
    }
    trySwap(s, i + 1, i, i + 1);
  }
  if (siblings[siblings.length - 1] !== node) {
    throw new Error(
      `sifting: expected node ${name(node)} to have moved to the right of siblings slice`
    );
  }
  if (s.best.index === -1) throw new Error(`sifting: node ${name(node)} not found`);
}

/** Go's `sifting`: moves `node` to the place among `siblings` with the fewest crossings. */
export function sifting(
  node: PlacementNode,
  siblings: PlacementNode[],
  byLevel: ByLevel,
  improveIfEqualCrossings: boolean,
  scratch: CrossingScratch
): void {
  const segments = crossLevelSegments(siblings, true, true);
  const best = {
    crossings: countCrossings(scratch, segments),
    length: addLengths(segments),
    index: -1,
  };
  if (best.crossings === 0 || siblings.length === 1) return;
  const s: Sift = { node, siblings, byLevel, improveIfEqualCrossings, scratch, best };
  siftRight(s);
  for (let i = siblings.length - 1; i > 0; i--) trySwap(s, i - 1, i, i - 1);
  if (siblings[0] !== node) {
    throw new Error(
      `sifting: expected node ${name(node)} to have moved to the left of siblings slice`
    );
  }
  // The node is first; swap it to the best place.
  for (let i = 0; i < siblings.length; i++) {
    if (i === s.best.index) break;
    swap(siblings, i + 1, i);
  }
  computeLevelRanks(levelNodes(byLevel, node.level));
}

/** Go's `improved`: fewer crossings, else (equal crossings) a shorter or, if allowed, equal length. */
export function improved(
  crossings: number,
  bestCrossings: number,
  length: number,
  bestLength: number,
  improveIfEqualCrossings: boolean
): boolean {
  if (crossings !== bestCrossings) return crossings < bestCrossings;
  if (improveIfEqualCrossings) return length <= bestLength;
  return precisionCompare(length, bestLength, PRECISION) < 0;
}
