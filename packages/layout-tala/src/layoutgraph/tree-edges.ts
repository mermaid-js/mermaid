// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/tree.go (d2 411e9ce52):
// `recordInternalTreeEdges`, `buildIsTreeEdgeMap` (exported as `TreeEdgeMap`), `isIsolatedTree`
// and `addIsolatedTreeEdgesToMap` (`AddIsolatedTreeEdges`), for the placement refinement
// (#1472). Go's `map[*Edge]bool` is a set: every entry Go writes is `true`.

import type { Edge } from './edge.ts';
import { treeOrder } from './graph.ts';
import type { Graph } from './graph.ts';
import type { Node } from './node.ts';
import type { Tree } from './tree.ts';

/** Go's `(*Tree).recordInternalTreeEdges`: the sentinel edges of the tree's inner trees. */
function recordInternalTreeEdges(tree: Tree, isTreeEdge: Set<Edge>): void {
  if (tree.parent !== undefined && tree.sentinelEdge !== undefined) {
    isTreeEdge.add(tree.sentinelEdge);
  }
  for (const child of tree.children) recordInternalTreeEdges(child, isTreeEdge);
}

/**
 * Go's `(*Graph).TreeEdgeMap`: the internal edges of every tree. The edge between a root and
 * its sentinel is not one of them.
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

/** Go's `(*Graph).isIsolatedTree`: a node that is not a container, all of whose edges are trees'. */
function isIsolatedTree(graph: Graph, node: Node | undefined): boolean {
  // Go dereferences the sentinel; a tree without one is a broken graph.
  if (node === undefined) throw new TypeError('TALA tree has no sentinel');
  if (node.isContainer) return false;
  const roots = graph.trees.get(node) ?? [];
  return node.edges.every((edge) => roots.some((root) => edge === root.sentinelEdge));
}

/**
 * Go's `(*Graph).AddIsolatedTreeEdges`: adds the sentinel edges of every isolated tree, a
 * sentinel whose edges all go to its trees.
 */
export function addIsolatedTreeEdges(graph: Graph, isTreeEdge: Set<Edge>): void {
  for (const rootSentinel of treeOrder(graph)) {
    if (!isIsolatedTree(graph, rootSentinel)) continue;
    for (const root of graph.trees.get(rootSentinel) ?? []) {
      if (root.sentinelEdge !== undefined) isTreeEdge.add(root.sentinelEdge);
    }
  }
}
