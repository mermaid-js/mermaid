// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/discovery.go (d2 411e9ce52):
// `Discovery`, `Assign`, `(*Discovery).Assign`, `RemoveIsolatedMemberships`, `assign` and
// `build`. The checks of a found hierarchy (`isValid` and what it calls) are in
// discovery-checks.ts, the DAG in discovery-dag.ts. Go's `Validate(ctx,
// "AssignNodeHierarchy", g)` is the topology preflight, which #1479 ports.

import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { allDescendantNodes, copyEntitiesFrom } from '../layoutgraph/graph-placement.ts';
import { addNodeUnchecked, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { forcesHierarchy } from '../layoutgraph/hierarchy-access.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import type { Hierarchy } from '../layoutgraph/hierarchy.ts';
import { abductEdges, restoreEdgeAbductions } from '../layoutgraph/layout-abductions.ts';
import { setGraphReference } from '../layoutgraph/node-fit-placement.ts';
import { isTable } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { ensureTransactionWorkGuard } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import {
  restoreNodeGraphOwnershipJournal,
  splitSubgraphsTracked,
} from '../layoutgraph/subgraph-split.ts';
import type { NodeGraphOwnershipJournal } from '../layoutgraph/subgraph-split.ts';
import {
  newGraphStateSnapshot,
  ownedNodes,
  updateGraphState,
} from '../layoutgraph/transaction-state.ts';
import { restoreGraphState } from '../layoutgraph/transaction.ts';
import type { WorkGuard } from '../limits/work.ts';
import { isValid } from './discovery-checks.ts';
import { makeSimpleDAG, mapDAGToGraphLevels } from './discovery-dag.ts';
import { isSink, isSource } from './placement-geometry.ts';
import { rankDAG } from './rank.ts';

/**
 * Go's `hierarchy.Discovery`: whether an automatic split and rejoin may be promoted when its
 * scope names a direction, and whether this run did so (the pipeline retries without it when
 * the drawing grows too large).
 */
export interface HierarchyDiscovery {
  skipDirectedSplitJoins: boolean;
  usedDirectedSplitJoin: boolean;
}

/** Go's `hierarchy.Assign`: `new(Discovery).Assign`. */
export function assign(
  ctx: RunContext,
  g: Graph,
  root: Node | undefined,
  hierarchicalNodes: ReadonlySet<Node>
): void {
  const d: HierarchyDiscovery = { skipDirectedSplitJoins: false, usedDirectedSplitJoin: false };
  assignHierarchies(d, ctx, g, root, hierarchicalNodes);
}

/** Clears the hierarchy of every node `g` owns, and those nodes' entries in their hierarchies. */
function clearOwnedMemberships(owned: ReadonlySet<Node>, guard: WorkGuard): void {
  const seenHierarchies = new Set<Hierarchy>();
  for (const node of owned) {
    guard.step();
    if (node.hierarchy !== undefined) seenHierarchies.add(node.hierarchy);
  }
  for (const hierarchy of seenHierarchies) {
    for (const node of hierarchy.levels.keys()) {
      guard.step();
      if (owned.has(node)) hierarchy.levels.delete(node);
    }
  }
  for (const node of owned) {
    guard.step();
    node.hierarchy = undefined;
  }
}

/**
 * Go's `(*Discovery).Assign`: forgets the hierarchies of the nodes `g` owns and finds them
 * again under `root`, among `hierarchicalNodes`. On a throw the graph is rolled back.
 */
export function assignHierarchies(
  d: HierarchyDiscovery,
  ctx: RunContext,
  g: Graph,
  root: Node | undefined,
  hierarchicalNodes: ReadonlySet<Node>
): void {
  d.usedDirectedSplitJoin = false;
  const guard = ensureTransactionWorkGuard(ctx);
  const state = newGraphStateSnapshot({ captureTopology: true, captureEdgeRoutes: true });
  updateGraphState(state, g, guard);
  try {
    clearOwnedMemberships(ownedNodes(state, g, guard), guard);
    assignUnder(d, g, root, hierarchicalNodes);
  } catch (error) {
    restoreGraphState(g, state);
    throw error;
  }
}

/**
 * Go's `RemoveIsolatedMemberships`: a leaf that took its container's hierarchy but has no edge
 * of its own leaves it, and stays a plain routing obstacle.
 */
export function removeIsolatedMemberships(g: Graph): void {
  for (const node of g.nodes) {
    if (node.hierarchy !== undefined && node.edges.length === 0 && !node.isContainer) {
      node.hierarchy.levels.delete(node);
      node.hierarchy = undefined;
    }
  }
}

/** Gives each node of a found hierarchy, and its descendants, the hierarchy and its level. */
function joinHierarchy(g: Graph, subgraph: Graph, hierarchy: Hierarchy): void {
  for (const node of subgraph.nodes) {
    node.hierarchy = hierarchy;
    for (const descendant of allDescendantNodes(g, node, false)) {
      hierarchy.levels.set(descendant, hierarchy.levels.get(node) ?? 0);
      descendant.hierarchy = hierarchy;
    }
  }
}

/** Go's `(*Discovery).assign`: inner containers first, then each component of `root`'s children. */
function assignUnder(
  d: HierarchyDiscovery,
  g: Graph,
  root: Node | undefined,
  hierarchicalNodes: ReadonlySet<Node>
): void {
  const force = forcesHierarchy(g, root);
  const hierarchyGraph = newGraph();
  copyEntitiesFrom(hierarchyGraph, g);
  const children = g.containers.get(root) ?? [];
  for (const node of children) addNodeUnchecked(hierarchyGraph, node);
  const edgeAbductions: EdgeAbduction[] = abductEdges(g, root, hierarchyGraph);
  let edgesRestored = false;
  let splitOwnership: NodeGraphOwnershipJournal | undefined;
  try {
    for (const child of children) {
      // A container that cannot be in a hierarchy may hold one.
      if (!hierarchicalNodes.has(child) && child.isContainer) {
        assignUnder(d, g, child, hierarchicalNodes);
      }
    }
    // Nears do not join components here.
    const split = splitSubgraphsTracked(
      hierarchyGraph,
      { includeContainers: false, includeNears: false, traverseTrees: false },
      undefined
    );
    splitOwnership = split.journal;
    for (const subgraph of split.graphs) {
      const hierarchy = build(d, subgraph, force, hierarchicalNodes, edgeAbductions);
      if (hierarchy !== undefined) joinHierarchy(g, subgraph, hierarchy);
    }
    restoreEdgeAbductions(g, edgeAbductions);
    edgesRestored = true;
  } finally {
    if (!edgesRestored) restoreEdgeAbductions(g, edgeAbductions);
    // Reachability can include nodes outside hierarchyGraph: put their owners back first.
    if (splitOwnership !== undefined) restoreNodeGraphOwnershipJournal(splitOwnership);
    setGraphReference(g.nodes, g);
  }
}

/**
 * Go's `(*Discovery).build`: ranks one component by network simplex on its simple DAG. Without
 * `force`, the component needs a source, a sink and a node that is not a table, and the result
 * must pass `isValid`.
 */
export function build(
  d: HierarchyDiscovery,
  g: Graph,
  force: boolean,
  hierarchicalNodes: ReadonlySet<Node>,
  edgeAbductions: readonly EdgeAbduction[] | undefined
): Hierarchy | undefined {
  if (g.nodes.length <= 1) return undefined;
  let sourceCount = 0;
  let sinkCount = 0;
  let allNodesAreTable = true;
  for (const node of g.nodes) {
    if (!hierarchicalNodes.has(node)) return undefined;
    allNodesAreTable = allNodesAreTable && isTable(node);
    // Source and sink must be different nodes.
    if (isSource(node)) sourceCount++;
    else if (isSink(node)) sinkCount++;
  }
  if (!force && (allNodesAreTable || sourceCount === 0 || sinkCount === 0)) return undefined;
  const hierarchy = newHierarchy();
  const ranks = rankDAG(makeSimpleDAG(g));
  hierarchy.levels = mapDAGToGraphLevels(g, ranks.nodeToLevel);
  hierarchy.levelCount = ranks.levelCount;
  if (force || isValid(d, hierarchy, g, edgeAbductions, sourceCount, sinkCount)) return hierarchy;
  return undefined;
}
