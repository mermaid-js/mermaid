// Ported from d2 d2layouts/d2talalayout/internal/trees/layout.go (d2 411e9ce52): `Place` (as
// `treesPlace`), `placeTreesWithWorkLimit`, `hasTreeRootSentinel`, `placeTrees`,
// `sortedTreeDirections` and `buildPlacementTrees`. The placement of one tree is in
// layout-place-tree.ts. `PreprocessTrees` (`Preprocess`, `extractTrees` and the rest of this
// Go file) comes with #1469.
//
// Go's `guard.Check()` and `guard.Finish()` only poll the context, which the port does not
// have, so they are gone.

import type { Orientation } from '../geo/orientation.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import type { Arrowhead } from '../layoutgraph/edge-style.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { arrowheadTo, hasArrowTo } from '../layoutgraph/node-placement-access.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { restoreGraphState } from '../layoutgraph/transaction.ts';
import {
  chargeTopologySnapshot,
  newGraphStateSnapshot,
  tracksNode,
  updateGraphState,
} from '../layoutgraph/transaction-state.ts';
import { newTree } from '../layoutgraph/tree.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import { MAX_PLACE_TREES_WORK_UNITS } from '../limits/work.ts';
import type { WorkGuard } from '../limits/work.ts';
import { compareNumbers, sortFunc } from '../xsort/xsort.ts';
import { placeTree } from './layout-place-tree.ts';
import {
  addTreeChild,
  isIsolatedTreeGuarded,
  rootsByTreeDirection,
  treePreprocessBadState,
  treeSize,
} from './preprocess-helpers.ts';
import {
  BIDIRECTIONAL,
  INWARDS,
  newWorkGuard,
  OUTWARDS,
  requireSentinelEdge,
  UNDIRECTED,
} from './types.ts';
import type { TreeEdgeDirection } from './types.ts';

const PLACE_TREES_LOCATION = 'PlaceTrees';

/** Go's `trees.Place`: puts the trees pruned from `graph` back, each in its best place. */
export function treesPlace(ctx: RunContext, graph: Graph, container: Node | undefined): void {
  placeTreesWithWorkLimit(ctx, graph, container, MAX_PLACE_TREES_WORK_UNITS);
}

/**
 * Go's `placeTreesWithWorkLimit`: `placeTrees` under its own guard, rolled back when it fails.
 *
 * Go first calls `layoutgraph.Validate(ctx, "PlaceTrees", g)`, the engine's topology preflight
 * (`validateEngineGraph`, topology_preflight.go), which #1479 ports. It charges a guard of its
 * own, not this one, and changes nothing on a valid graph, so it is left out until then.
 */
function placeTreesWithWorkLimit(
  ctx: RunContext,
  graph: Graph,
  container: Node | undefined,
  workLimit: number
): void {
  const guard = newWorkGuard(PLACE_TREES_LOCATION);
  guard.setLimit(workLimit);
  // Without a tree root among graph.nodes, placeTrees only charges its two node scans and
  // changes nothing, so a rollback could only restore identical values: the snapshot is
  // charged exactly but not taken.
  if (!hasTreeRootSentinel(graph)) {
    const tracked = chargeTopologySnapshot(graph, guard, container);
    if (container !== undefined && !tracked) {
      throw treePreprocessBadState('cannot place trees into an unknown container');
    }
    placeTrees(ctx, graph, container, guard);
    return;
  }
  const state = newGraphStateSnapshot({ captureTopology: true, captureEdgeRoutes: true });
  updateGraphState(state, graph, guard);
  if (container !== undefined && !tracksNode(state, container)) {
    throw treePreprocessBadState('cannot place trees into an unknown container');
  }
  let complete = false;
  try {
    placeTrees(ctx, graph, container, guard);
    complete = true;
  } finally {
    if (!complete) restoreGraphState(graph, state);
  }
}

/**
 * Go's `hasTreeRootSentinel`: some node of `graph.nodes` keys `graph.trees`, the only case in
 * which `placeTrees` builds placement trees or detaches roots.
 */
function hasTreeRootSentinel(graph: Graph): boolean {
  if (graph.trees.size === 0) return false;
  for (const node of graph.nodes) {
    if (graph.trees.has(node)) return true;
  }
  return false;
}

/**
 * Go's `placeTrees`: places every placement tree, larger trees first, then detaches the roots
 * from their placement trees.
 */
function placeTrees(
  ctx: RunContext,
  graph: Graph,
  container: Node | undefined,
  guard: WorkGuard
): void {
  const placementTrees = buildPlacementTrees(graph, guard);
  const treeSizes = new Map<Tree, number>();
  for (const placementTree of placementTrees) {
    treeSizes.set(placementTree, treeSize(placementTree, guard));
  }
  // A comparator cannot fail, so Go charges an n*ceil(log2(n)) bound for the sort first, one
  // step at a time.
  for (let width = 1; width < placementTrees.length; ) {
    for (const _ of placementTrees) guard.step();
    if (width > Math.trunc(placementTrees.length / 2)) break;
    width *= 2;
  }
  // Larger trees are placed first; the order is deterministic.
  sortFunc(placementTrees, (a, b) => {
    const order = compareNumbers(treeSizes.get(b) ?? 0, treeSizes.get(a) ?? 0);
    if (order !== 0) return order;
    // By the first child's id: placement trees of one root sentinel share their node.
    return compareEntityIds(firstChild(a).node.id, firstChild(b).node.id);
  });
  // The sides used, so that an isolated tree does not repeat one.
  const rootSentinelPlacements = new Map<Node, Set<Orientation>>();
  for (const placementTree of placementTrees) {
    guard.step();
    let placements = rootSentinelPlacements.get(placementTree.node);
    if (placements === undefined) {
      placements = new Set();
      rootSentinelPlacements.set(placementTree.node, placements);
    }
    const placedOrientation = placeTree(ctx, graph, placementTree, container, placements, guard);
    placements.add(placedOrientation);
  }
  // Disconnect the roots from their placement trees.
  for (const rootSentinel of graph.nodes) {
    guard.step();
    for (const root of graph.trees.get(rootSentinel) ?? []) {
      guard.step();
      root.parent = undefined;
    }
  }
}

function firstChild(tree: Tree): Tree {
  const child = tree.children[0];
  if (child === undefined) throw new TypeError('TALA placement tree has no child');
  return child;
}

/**
 * Go's `sortedTreeDirections`: the directions of an isolated tree's roots in a fixed order
 * (Outwards, Inwards, Bidirectional, then any other by name). In map order the layout varied
 * from run to run.
 */
export function sortedTreeDirections(
  byDirection: ReadonlyMap<TreeEdgeDirection, Tree[]>
): TreeEdgeDirection[] {
  const rank = (direction: TreeEdgeDirection): number => {
    if (direction === OUTWARDS) return 0;
    if (direction === INWARDS) return 1;
    if (direction === BIDIRECTIONAL) return 2;
    return 3;
  };
  const directions = [...byDirection.keys()];
  sortFunc(directions, (a, b) => {
    const c = compareNumbers(rank(a), rank(b));
    if (c !== 0) return c;
    if (a < b) return -1;
    return a > b ? 1 : 0;
  });
  return directions;
}

/**
 * Isolated roots of one direction share a placement tree per arrowhead at the sentinel
 * (the first loop of Go's isolated branch in `buildPlacementTrees`).
 */
function addDirectedPlacementTrees(
  rootSentinel: Node,
  matchingRoots: readonly Tree[],
  placementTrees: Tree[],
  guard: WorkGuard
): void {
  const arrowheadSentinels = new Map<Arrowhead, Tree>();
  for (const root of matchingRoots) {
    guard.step();
    if (root.sentinelEdge === undefined) {
      throw treePreprocessBadState('tree placement encountered an incomplete root');
    }
    const arrowhead = arrowheadTo(root.sentinelEdge, rootSentinel);
    let sentinel = arrowheadSentinels.get(arrowhead);
    if (sentinel === undefined) {
      sentinel = newTree(rootSentinel);
      arrowheadSentinels.set(arrowhead, sentinel);
      placementTrees.push(sentinel);
    }
    addTreeChild(sentinel, root, guard);
  }
}

/**
 * Undirected roots join the largest placement tree of this sentinel without an arrowhead at
 * it, or a new one (the undirected part of Go's isolated branch in `buildPlacementTrees`).
 */
function mergeUndirectedRoots(
  rootSentinel: Node,
  undirected: readonly Tree[],
  placementTrees: Tree[],
  firstPlacementTree: number,
  guard: WorkGuard
): void {
  let mergeWith: Tree | undefined;
  for (const tree of placementTrees.slice(firstPlacementTree)) {
    guard.step();
    if (mergeWith !== undefined && tree.children.length <= mergeWith.children.length) continue;
    // All children have compatible edges, so the first one decides.
    const first = tree.children[0];
    if (first !== undefined && !hasArrowTo(requireSentinelEdge(first), rootSentinel)) {
      mergeWith = tree;
    }
  }
  if (mergeWith === undefined) {
    // No tree fits: a new one holds the undirected roots.
    mergeWith = newTree(rootSentinel);
    placementTrees.push(mergeWith);
  }
  for (const root of undirected) addTreeChild(mergeWith, root, guard);
}

/** Go's isolated branch of `buildPlacementTrees`: the roots placed together by direction. */
function addIsolatedPlacementTrees(
  rootSentinel: Node,
  roots: readonly Tree[],
  placementTrees: Tree[],
  guard: WorkGuard
): void {
  const firstPlacementTree = placementTrees.length;
  const byDirection = rootsByTreeDirection(roots, guard);
  const undirected = byDirection.get(UNDIRECTED) ?? [];
  byDirection.delete(UNDIRECTED);
  for (const direction of sortedTreeDirections(byDirection)) {
    addDirectedPlacementTrees(
      rootSentinel,
      byDirection.get(direction) ?? [],
      placementTrees,
      guard
    );
  }
  if (undirected.length > 0) {
    mergeUndirectedRoots(rootSentinel, undirected, placementTrees, firstPlacementTree, guard);
  }
}

/**
 * Go's `buildPlacementTrees`: for each root sentinel, placement trees whose node is the
 * sentinel and whose children are its roots.
 */
function buildPlacementTrees(graph: Graph, guard: WorkGuard): Tree[] {
  const placementTrees: Tree[] = [];
  for (const rootSentinel of graph.nodes) {
    guard.step();
    const roots = graph.trees.get(rootSentinel);
    // Not a root sentinel.
    if (roots === undefined) continue;
    if (isIsolatedTreeGuarded(graph, rootSentinel, guard)) {
      addIsolatedPlacementTrees(rootSentinel, roots, placementTrees, guard);
      continue;
    }
    for (const root of roots) {
      guard.step();
      // For placement, a tree of the root sentinel joined to the tree root.
      const placementTree = newTree(rootSentinel);
      addTreeChild(placementTree, root, guard);
      placementTrees.push(placementTree);
    }
  }
  return placementTrees;
}
