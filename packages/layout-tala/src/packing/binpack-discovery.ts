// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/binpack.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/binpack.go (d2 411e9ce52): the part of
// `packGuarded` that sorts a container level's subgraphs before anything moves.
//
// For one container level the subgraphs fall in three kinds:
// 0. pinned nodes and what they reach, which cannot move (one list for all of them);
// 1. subgraphs with an edge or a near to another container, which cannot move;
// 2. subgraphs contained in the level, which can.

import type { Graph } from '../layoutgraph/graph.ts';
import {
  allReachableNodesContext,
  reachableNodesContext,
} from '../layoutgraph/node-reachability.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { WorkGuard } from '../limits/work.ts';
import { binPackHasExternalConnection, binPackIsDescendantOf } from './guard.ts';

/** The subgraphs of one container level. */
export interface LevelSubgraphs {
  /** Kind 0: every pinned node of the level and what it reaches, in one list. */
  fixedNodes: Node[];
  /** Kind 1, in the order of the level's children. */
  crossContainer: Node[][];
  /** Kind 2, in the order of the level's children. */
  contained: Node[][];
}

const WITH_NEARS = { includeContainers: true, includeNears: true, traverseTrees: false };
const WITHOUT_NEARS = { includeContainers: true, includeNears: false, traverseTrees: false };

function ignoring(root: Node | undefined): ReadonlySet<Node> | undefined {
  return root === undefined ? undefined : new Set([root]);
}

/**
 * Part of Go's `packGuarded`: the pinned nodes and what they reach, created first so that no
 * subgraph with a pinned node is packed.
 */
function fixedNodesSubgraph(
  children: readonly Node[],
  root: Node | undefined,
  added: Set<Node>,
  guard: WorkGuard
): Node[] {
  const fixed: Node[] = [];
  for (const n of children) {
    guard.step();
    if (n.fixedTopLeft === undefined) continue;
    for (const rn of allReachableNodesContext(n, WITH_NEARS, ignoring(root), guard)) {
      guard.step();
      if (!added.has(rn)) fixed.push(rn);
      added.add(rn);
    }
  }
  return fixed;
}

/** Part of Go's `packGuarded`: a near of `rn` in another container (reachability follows them). */
function hasNearElsewhere(rn: Node, guard: WorkGuard): boolean {
  if (rn.nears.size === 0) return false;
  guard.add(rn.nears.size);
  const container = owningContainer(rn);
  for (const near of rn.nears) {
    if (owningContainer(near) !== container) return true;
  }
  return false;
}

/** Part of Go's `packGuarded`: whether a reachable set must stay where it is. */
function crossesContainer(
  g: Graph,
  reachable: readonly Node[],
  root: Node | undefined,
  edgesPlaced: boolean,
  guard: WorkGuard
): boolean {
  for (const rn of reachable) {
    guard.step();
    if (rn.hierarchy !== undefined) return true;
    // Keep the position the combiner chose for an attachment in another container.
    if (hasNearElsewhere(rn, guard)) return true;
    const edgeOptions = { near: false, containerIsExternal: edgesPlaced };
    if (binPackHasExternalConnection(g, rn, root, edgeOptions, guard)) return true;
    const nearOptions = { near: true, containerIsExternal: false };
    if (binPackHasExternalConnection(g, rn, root, nearOptions, guard)) return true;
  }
  return false;
}

/** Part of Go's `packGuarded`: the subgraphs contained in the level (kind 2). */
function containedSubgraphs(
  g: Graph,
  children: readonly Node[],
  root: Node | undefined,
  edgesPlaced: boolean,
  marks: { added: Set<Node>; contained: Set<Node> },
  guard: WorkGuard
): Node[][] {
  // Go's closure keeps its first error and refuses every node after it, so the walk goes on to
  // its end (charging its units) before the error is returned.
  const visit: { failed: boolean; error: unknown } = { failed: false, error: undefined };
  const shouldVisit = (n: Node): boolean => {
    if (root === undefined) return true;
    if (visit.failed) return false;
    try {
      return binPackIsDescendantOf(n, root, guard);
    } catch (error) {
      visit.failed = true;
      visit.error = error;
      return false;
    }
  };
  const subgraphs: Node[][] = [];
  for (const n of children) {
    guard.step();
    if (marks.added.has(n)) continue;
    const reachable = reachableNodesContext(n, shouldVisit, WITH_NEARS, ignoring(root), guard);
    if (visit.failed) throw visit.error;
    if (crossesContainer(g, reachable, root, edgesPlaced, guard)) continue;
    for (const rn of reachable) {
      guard.step();
      marks.added.add(rn);
      marks.contained.add(rn);
    }
    subgraphs.push(reachable);
  }
  return subgraphs;
}

/** Part of Go's `packGuarded`: what the rest reaches, without the contained nodes (kind 1). */
function crossContainerSubgraphs(
  children: readonly Node[],
  root: Node | undefined,
  marks: { added: Set<Node>; contained: Set<Node> },
  guard: WorkGuard
): Node[][] {
  const subgraphs: Node[][] = [];
  for (const n of children) {
    guard.step();
    if (marks.added.has(n)) continue;
    const filtered: Node[] = [];
    for (const rn of allReachableNodesContext(n, WITHOUT_NEARS, ignoring(root), guard)) {
      guard.step();
      if (!marks.contained.has(rn)) filtered.push(rn);
    }
    for (const rn of filtered) {
      guard.step();
      marks.added.add(rn);
    }
    subgraphs.push(filtered);
  }
  return subgraphs;
}

/** The three kinds of subgraph of the level under `root`. */
export function levelSubgraphs(
  g: Graph,
  root: Node | undefined,
  edgesPlaced: boolean,
  guard: WorkGuard
): LevelSubgraphs {
  const children = g.containers.get(root) ?? [];
  const marks = { added: new Set<Node>(), contained: new Set<Node>() };
  const fixedNodes = fixedNodesSubgraph(children, root, marks.added, guard);
  const contained = containedSubgraphs(g, children, root, edgesPlaced, marks, guard);
  const crossContainer = crossContainerSubgraphs(children, root, marks, guard);
  return { fixedNodes, crossContainer, contained };
}
