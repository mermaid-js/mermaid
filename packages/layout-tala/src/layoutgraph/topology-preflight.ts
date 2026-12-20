// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/topology_preflight.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/topology_preflight.go
// (d2 411e9ce52): TALA's bounded topology preflight, `validateEngineGraph` and
// `validateCombineNodeTopology`, with their exported forms `Validate` (hierarchy_access.go) and
// `ValidateSubgraphCombination` (placement_access.go). It walks every reference of a graph's
// topology once, within a work limit, before layout code makes snapshots or recurses: it
// checks that the structure is safe to walk, not that the layout makes sense.
//
// The parts are in topology-preflight-inventory.ts (the inventory, shared by the two
// checks), topology-preflight-parents.ts (`validateNodeParentRelation`),
// topology-preflight-descendants.ts and topology-preflight-trees.ts.
//
// What differs from Go:
// - No context: every `ctx.Err()` check, `guard.Check()` and `guard.Finish()` is gone (D776).
//   The work limit stops a run.
// - No hints and no pools: `validateEngineGraphWith`'s `useHints` (the `preflightSlot` fields)
//   and `Graph.sharedInput` are not ported. The inventory is Go's map form, which gives the
//   same answer and writes nothing to the graph; the scratch is made for each call.
// - No slice capacity: `accountSpareCapacity` and its "has invalid slice capacity" error are
//   gone, and a route counts its points (D777).
// - One check the record types rule out is gone: "graph edge %d has unplaced or missing
//   endpoints" (an `Edge` has both ends). An edge without an end is still refused when the
//   inventory follows it, as a nil "edge source" or "edge target".
// Every other nil check is kept, for a graph built with a cast or read from outside.

import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import type { RenderWorkBudget } from '../limits/work.ts';
import { ancestryParent } from './graph-walk.ts';
import type { Graph } from './graph.ts';
import { owningContainer } from './node.ts';
import type { Node } from './node.ts';
import { MAX_TOPOLOGY_REFERENCES } from './structure-limits.ts';
import { validateDescendantRelation } from './topology-preflight-descendants.ts';
import { TopologyError } from './topology-preflight-errors.ts';
import { TopologyInventory } from './topology-preflight-inventory.ts';
import type { TopologyTexts } from './topology-preflight-inventory.ts';
import { validateNodeParentRelation } from './topology-preflight-parents.ts';
import { validateTreeTopology } from './topology-preflight-trees.ts';

/** Go's `maxEnginePreflightWork`. */
const MAX_ENGINE_PREFLIGHT_WORK = MAX_TOPOLOGY_REFERENCES * 8;

const ENGINE_TEXTS: TopologyTexts = {
  subject: 'TALA engine',
  nilPrefix: 'TALA engine topology contains nil',
};

const COMBINE_TEXTS: TopologyTexts = {
  subject: 'TALA CombineSubgraphs',
  nilPrefix: 'TALA CombineSubgraphs node-owned topology contains nil',
};

/** Go's `NewWorkGuard(ctx, location, maxEngineWorkUnits)` and `SetLimit` that follows it. */
function preflightGuard(location: string, renderBudget?: RenderWorkBudget): WorkGuard {
  const guard = new WorkGuard(location, MAX_ENGINE_WORK_UNITS, renderBudget);
  guard.setLimit(MAX_ENGINE_PREFLIGHT_WORK);
  return guard;
}

/** Queues the graph's two lists, which Go reads before any map. */
function queueGraphLists(graph: Graph, inventory: TopologyInventory): void {
  for (let i = 0; i < graph.nodes.length; i++) {
    const node = graph.nodes[i];
    if (node === undefined) throw new TopologyError(`graph node at index ${i} is nil`);
    inventory.queueNode(node, true, 'graph node');
  }
  for (let i = 0; i < graph.edges.length; i++) {
    const edge = graph.edges[i];
    if (edge === undefined) throw new TopologyError(`graph edge at index ${i} is nil`);
    inventory.queueEdge(edge, true, 'graph edge');
  }
}

/**
 * One of the node-list maps of Go's `validateEngineGraphWith` (containers, hubs, common
 * siblings): each key, then the nodes listed under it.
 */
function queueNodeLists(
  inventory: TopologyInventory,
  lists: Iterable<readonly [Node | undefined, Iterable<Node>]>,
  keyRequired: boolean,
  keyWhat: string,
  memberWhat: string
): void {
  for (const [key, members] of lists) {
    inventory.queueNode(key, keyRequired, keyWhat);
    for (const member of members) inventory.queueNode(member, true, memberWhat);
  }
}

/** Queues what the graph's maps hold, map by map in Go's order. */
function queueGraphMaps(graph: Graph, inventory: TopologyInventory): void {
  queueNodeLists(inventory, graph.containers, false, 'container key', 'container child');
  for (const [vessel, cluster] of graph.clusters) {
    inventory.queueNode(vessel, true, 'cluster vessel key');
    inventory.queueCluster(cluster, true, 'cluster record');
  }
  for (const [vessel, sequence] of graph.sequences) {
    inventory.queueNode(vessel, true, 'sequence vessel key');
    inventory.queueSequence(sequence, true, 'sequence record');
  }
  for (const [root, roots] of graph.trees) {
    // The trees pruned from the root are keyed by no node.
    inventory.queueNode(root, false, 'tree root key');
    for (const tree of roots) inventory.queueTree(tree, true, 'tree root');
  }
  for (const [node, tree] of graph.nodeToTree) {
    inventory.queueNode(node, true, 'node-to-tree key');
    inventory.queueTree(tree, true, 'node-to-tree value');
  }
  queueNodeLists(inventory, graph.hubs, true, 'hub key', 'hub spoke');
  for (const node of graph.directions.keys()) inventory.queueNode(node, false, 'direction key');
  queueNodeLists(
    inventory,
    graph.commonUncleSiblings ?? [],
    true,
    'common-sibling key',
    'common sibling'
  );
}

/**
 * The three parent relations both checks walk: the raw container, the effective container
 * (an active cluster or sequence replaces the node's own) and the ancestry. Each is checked on
 * its own, so that a stale parent the container map does not show cannot make a later walk
 * recurse without end.
 */
function validateParentRelations(inventory: TopologyInventory): void {
  const { guard, nodeQueue } = inventory;
  const slotOf = inventory.slotOf.bind(inventory);
  validateNodeParentRelation(guard, slotOf, nodeQueue, 'container parent', (n) => n.container);
  validateNodeParentRelation(
    guard,
    slotOf,
    nodeQueue,
    'effective container parent',
    owningContainer
  );
  validateNodeParentRelation(guard, slotOf, nodeQueue, 'ancestry parent', ancestryParent);
}

/**
 * Go's `validateEngineGraph`: the bounded walk of every topology reference of `graph`.
 * `location` names the operation in a `WorkLimitError`. Throws a `TopologyError` with Go's
 * text for a graph that is not safe to walk, and a `WorkLimitError` when the walk passes
 * `MAX_TOPOLOGY_REFERENCES * 8` units.
 */
export function validateEngineGraph(
  location: string,
  graph: Graph | undefined,
  renderBudget: RenderWorkBudget | undefined = graph?.renderBudget
): void {
  if (graph === undefined) throw new TopologyError('TALA engine requires a graph');
  const inventory = new TopologyInventory(preflightGuard(location, renderBudget), ENGINE_TEXTS);
  queueGraphLists(graph, inventory);
  queueGraphMaps(graph, inventory);
  inventory.drain();
  validateParentRelations(inventory);
  validateDescendantRelation(graph, inventory);
  validateTreeTopology(graph, inventory.treeQueue, inventory.guard);
}

/** Go's `Validate`: `validateEngineGraph` for the stages outside `layoutgraph`. */
export function validate(operation: string, g: Graph | undefined): void {
  validateEngineGraph(operation, g);
}

/**
 * Go's `ValidateSubgraphCombination` (`validateCombineNodeTopology`): the records that the
 * nodes and edges of `graphs` reach, as one bounded inventory. Split subgraphs share the
 * graph's maps and have their own node and edge lists; walking the union keeps the check
 * linear in the records, not in the number of subgraphs. Each graph's own maps are checked by
 * `validate`.
 */
export function validateSubgraphCombination(graphs: readonly (Graph | undefined)[]): void {
  const budget = graphs.find((g) => g?.renderBudget !== undefined)?.renderBudget;
  const inventory = new TopologyInventory(
    preflightGuard('CombineSubgraphs', budget),
    COMBINE_TEXTS
  );
  for (const graph of graphs) {
    if (graph === undefined) throw new TopologyError('TALA CombineSubgraphs received a nil graph');
    for (let i = 0; i < graph.nodes.length; i++) {
      const node = graph.nodes[i];
      if (node === undefined) {
        throw new TopologyError(`TALA CombineSubgraphs graph node at index ${i} is nil`);
      }
      inventory.queueNode(node, true, 'graph node');
    }
    for (let i = 0; i < graph.edges.length; i++) {
      const edge = graph.edges[i];
      if (edge === undefined) {
        throw new TopologyError(`TALA CombineSubgraphs graph edge at index ${i} is nil`);
      }
      inventory.queueEdge(edge, true, 'graph edge');
    }
  }
  inventory.drain();
  validateParentRelations(inventory);
}
