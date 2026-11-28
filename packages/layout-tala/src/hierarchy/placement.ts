// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/placement.go (d2 411e9ce52):
// `Placement`, `Place`, `(Placement).Place`, `place`, `placeNodesInHierarchy` and
// `placeAndAlignLevels`. Go's `Validate(ctx, "PlaceHierarchies", g)` is the topology preflight
// (topology_preflight.go), which #1479 ports; Go's context checks are cancellation, which the
// port does not have.

import { Orientation } from '../geo/orientation.ts';
import type { GoRand } from '../go-rand/index.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { copyEntitiesFrom } from '../layoutgraph/graph-placement.ts';
import { addNodeUnchecked, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { abductEdges, restoreEdgeAbductions } from '../layoutgraph/layout-abductions.ts';
import { setGraphReference } from '../layoutgraph/node-fit-placement.ts';
import { containerDirection } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { detachPlacementNears } from '../layoutgraph/nodes-nears.ts';
import { ensureTransactionWorkGuard } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import {
  restoreNodeGraphOwnershipJournal,
  splitSubgraphsTracked,
} from '../layoutgraph/subgraph-split.ts';
import type { NodeGraphOwnershipJournal } from '../layoutgraph/subgraph-split.ts';
import { newGraphStateSnapshot, updateGraphState } from '../layoutgraph/transaction-state.ts';
import { restoreGraphState } from '../layoutgraph/transaction.ts';
import { alignHierarchy } from './brandes-kopf.ts';
import {
  computeLevelRanks,
  initializeRanks,
  levelNodes,
  minimizeHierarchyCrossings,
} from './crossing.ts';
import type { ByLevel } from './crossing.ts';
import { clearLoopRanks } from './loop-clearance.ts';
import { isHorizontalHierarchy } from './orientation.ts';
import { mirrorRankBlocks, placeNodesByLevel, transposeHierarchy } from './placement-geometry.ts';
import {
  breakLongConnections,
  connectPlacementNodes,
  createPlacementNodes,
  groupPlacementNodesByLevel,
  removeTableColumnNodes,
} from './placement-levels.ts';
import { globalSifting } from './sifting.ts';

/**
 * Go's `hierarchy.Placement`: how one attempt places its hierarchies. `random` is a stream of
 * its own (the pipeline seeds it from the layout seed), drawn by the shuffles of
 * `createPlacementNodes`. `compactSpacing` drops the outer rank margin and shortens a gap with
 * one unlabelled edge; `clearLoopRanks` moves ranks apart for self-loops.
 */
export interface HierarchyPlacement {
  random: GoRand | undefined;
  compactSpacing: boolean;
  clearLoopRanks: boolean;
}

/** Go's `hierarchy.Place`: `(Placement{Random: random}).Place`. */
export function place(
  ctx: RunContext,
  g: Graph,
  root: Node | undefined,
  random: GoRand | undefined
): void {
  placeHierarchies({ random, compactSpacing: false, clearLoopRanks: false }, ctx, g, root);
}

/**
 * Go's `(Placement).Place`: places every hierarchy under `root`, each ranked component on its
 * own. Near hints between components are set aside while it runs. On a throw the graph is
 * rolled back.
 */
export function placeHierarchies(
  p: HierarchyPlacement,
  ctx: RunContext,
  g: Graph,
  root: Node | undefined
): void {
  if ((g.containers.get(root)?.length ?? 0) === 0) return;
  const guard = ensureTransactionWorkGuard(ctx);
  const state = newGraphStateSnapshot({ captureTopology: true, captureEdgeRoutes: true });
  updateGraphState(state, g, guard);
  try {
    // Keep near hints across components for packing the finished components.
    const restoreNears = detachPlacementNears(g.nodes);
    try {
      placeUnder(p, ctx, g, root);
    } finally {
      restoreNears();
    }
  } catch (error) {
    restoreGraphState(g, state);
    throw error;
  }
}

/** Go's `(Placement).place`: the hierarchies in `root`'s containers first, then `root`'s own. */
function placeUnder(p: HierarchyPlacement, ctx: RunContext, g: Graph, root: Node | undefined) {
  const hGraph = newGraph();
  copyEntitiesFrom(hGraph, g);
  const children = g.containers.get(root) ?? [];
  for (const child of children) addNodeUnchecked(hGraph, child);
  let edgeAbductions: EdgeAbduction[] | undefined = abductEdges(g, root, hGraph);
  let edgesRestored = false;
  let splitOwnership: NodeGraphOwnershipJournal | undefined;
  try {
    for (const child of children) {
      if (child.hierarchy === undefined && child.isContainer) placeUnder(p, ctx, g, child);
    }
    const split = splitSubgraphsTracked(
      hGraph,
      { includeContainers: false, includeNears: true, traverseTrees: false },
      undefined
    );
    splitOwnership = split.journal;
    for (const subgraph of split.graphs) {
      if ((subgraph.nodes[0] as Node).hierarchy === undefined) continue;
      computeCellSize(subgraph);
      setGraphReference(g.nodes, subgraph);
      edgeAbductions = restoreEdgeAbductions(subgraph, edgeAbductions);
      placeNodesInHierarchy(p, ctx, subgraph);
    }
    restoreEdgeAbductions(g, edgeAbductions);
    edgesRestored = true;
  } finally {
    if (!edgesRestored) restoreEdgeAbductions(g, edgeAbductions);
    // The split follows nears outside hGraph and repoints their owners too: put every owner
    // back, then point the graph's nodes at it.
    if (splitOwnership !== undefined) restoreNodeGraphOwnershipJournal(splitOwnership);
    setGraphReference(g.nodes, g);
  }
}

/** A member of the hierarchy is pinned: derived state never overrides an absolute position. */
function hasPinnedMember(g: Graph): boolean {
  const hierarchy = (g.nodes[0] as Node).hierarchy;
  if (hierarchy === undefined) return false;
  for (const node of hierarchy.levels.keys()) if (node.fixedTopLeft !== undefined) return true;
  return false;
}

/**
 * Go's `(Placement).placeNodesInHierarchy`: orders and places the ranks of one hierarchy. A
 * hierarchy with a pinned member is left as it is. On a throw the routes and geometry roll back.
 */
export function placeNodesInHierarchy(p: HierarchyPlacement, ctx: RunContext, g: Graph): void {
  if (hasPinnedMember(g)) return;
  const guard = ensureTransactionWorkGuard(ctx);
  const state = newGraphStateSnapshot({ captureEdgeRoutes: true });
  updateGraphState(state, g, guard);
  try {
    const placementNodes = createPlacementNodes(g, g.nodes, p.random);
    connectPlacementNodes(g, placementNodes);
    const byLevel = groupPlacementNodesByLevel(placementNodes);
    initializeRanks(byLevel);
    breakLongConnections(placementNodes, byLevel);
    minimizeHierarchyCrossings(byLevel);
    globalSifting(byLevel);
    placeAndAlignLevels(p, g, byLevel);
    const direction = containerDirection(g.nodes[0] as Node);
    if (direction === Orientation.Left || direction === Orientation.Top) {
      mirrorRankBlocks(g, direction);
    }
    if (p.clearLoopRanks) clearLoopRanks(g, byLevel, direction, guard);
  } catch (error) {
    restoreGraphState(g, state);
    throw error;
  }
}

/**
 * Go's `(Placement).placeAndAlignLevels`: places the ranks top down (a horizontal hierarchy in
 * transposed coordinates), then aligns them without the table columns.
 */
function placeAndAlignLevels(p: HierarchyPlacement, g: Graph, byLevel: ByLevel): void {
  const isHorizontal = isHorizontalHierarchy(g.nodes);
  if (isHorizontal) transposeHierarchy(g);
  try {
    placeNodesByLevel(p, g, byLevel, isHorizontal);
    for (let level = 0; level < byLevel.size; level++) {
      const row = removeTableColumnNodes(levelNodes(byLevel, level));
      byLevel.set(level, row);
      computeLevelRanks(row);
    }
    alignHierarchy(byLevel, p.compactSpacing);
  } finally {
    if (isHorizontal) transposeHierarchy(g);
  }
}
