// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/tree.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/tree.go and placement_access.go
// (d2 411e9ce52): which edges are tree edges (`recordInternalTreeEdges`, `buildIsTreeEdgeMap`
// as `TreeEdgeMap`, `isIsolatedTree`, `addIsolatedTreeEdgesToMap` as `AddIsolatedTreeEdges`).
// Edge routing (#1476) routes those first; the alignment of placement (#1472) reads them too.

import { GoPanic } from '../go-runtime/panic.ts';
import type { Edge } from './edge.ts';
import { treeOrder } from './graph.ts';
import type { Graph } from './graph.ts';
import type { Node } from './node.ts';
import type { Tree } from './tree.ts';

function recordInternalTreeEdges(t: Tree, isTreeEdge: Set<Edge>): void {
  if (t.parent !== undefined && t.sentinelEdge !== undefined) isTreeEdge.add(t.sentinelEdge);
  for (const c of t.children) recordInternalTreeEdges(c, isTreeEdge);
}

/**
 * Go's `(*Graph).TreeEdgeMap`: the edges inside trees. The edge between a tree's root and its
 * root sentinel is not one of them. Go's map only ever holds `true`, so it is a set.
 */
export function treeEdgeMap(graph: Graph): Set<Edge> {
  const isTreeEdge = new Set<Edge>();
  for (const rootSentinel of treeOrder(graph)) {
    for (const root of graph.trees.get(rootSentinel) ?? []) {
      recordInternalTreeEdges(root, isTreeEdge);
    }
  }
  return isTreeEdge;
}

/** Go's `(*Graph).isIsolatedTree`: every edge of the node goes to one of its trees. */
function isIsolatedTree(graph: Graph, node: Node | undefined): boolean {
  // Go dereferences the sentinel (`isContainer` of nil panics); a tree without one is a
  // broken graph.
  if (node === undefined) throw new GoPanic('TALA tree has no sentinel');
  if (node.isContainer) return false;
  const roots = graph.trees.get(node) ?? [];
  return node.edges.every((edge) => roots.some((root) => edge === root.sentinelEdge));
}

/**
 * Go's `(*Graph).AddIsolatedTreeEdges`: adds the root edges of the sentinels that have nothing
 * but trees.
 */
export function addIsolatedTreeEdges(graph: Graph, isTreeEdge: Set<Edge>): void {
  for (const rootSentinel of treeOrder(graph)) {
    if (!isIsolatedTree(graph, rootSentinel)) continue;
    for (const root of graph.trees.get(rootSentinel) ?? []) {
      if (root.sentinelEdge !== undefined) isTreeEdge.add(root.sentinelEdge);
    }
  }
}
