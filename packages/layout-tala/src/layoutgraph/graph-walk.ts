// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go and node.go
// (d2 411e9ce52): the descendant and ancestor walks (`appendDescendantNodesGuarded`,
// `forEachDescendant`, `appendAncestorsGuarded`), `rdfsWalk` and `dfsWalk` (#1472). Go's
// pooled walk scratch (`descendantWalkScratch`) is a set made for each walk.

import { GoPanic } from '../go-runtime/panic.ts';
import { InvariantError } from '../invariant/errors.ts';
import { MAX_ENGINE_NODES } from '../limits/work.ts';
import type { Graph } from './graph.ts';
import type { Node } from './node.ts';
import { BatchedSteps } from './work-batch.ts';
import { UNBOUNDED_WORK } from './work.ts';
import type { WorkStepper } from './work.ts';

interface PendingDescendant {
  node: Node;
  emit: boolean;
}

/**
 * Pushes the children of `parent` in reverse walk order, so the walk keeps Go's
 * container-before-cluster-before-sequence pre-order; one unit each.
 */
function pushChildren(
  graph: Graph,
  parent: Node | undefined,
  includeClusterNodes: boolean,
  stack: PendingDescendant[],
  steps: BatchedSteps
): void {
  const sequence = parent === undefined ? undefined : graph.sequences.get(parent);
  if (sequence !== undefined) {
    for (let i = sequence.nodes.length - 1; i >= 0; i--) {
      steps.step();
      stack.push({ node: sequence.nodes[i] as Node, emit: includeClusterNodes });
    }
  }
  const cluster = parent?.isClusterVessel === true ? graph.clusters.get(parent) : undefined;
  if (cluster !== undefined) {
    for (let i = cluster.nodes.length - 1; i >= 0; i--) {
      steps.step();
      stack.push({ node: cluster.nodes[i] as Node, emit: includeClusterNodes });
    }
  }
  if (parent === undefined || parent.isContainer) {
    const children = graph.containers.get(parent) ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      steps.step();
      stack.push({ node: children[i] as Node, emit: true });
    }
  }
}

/**
 * Go's `(*Graph).appendDescendantNodesGuarded` (and `allDescendantNodesGuarded`): the
 * descendants of `node` in pre-order, children of a container before the members of a cluster
 * before the steps of a sequence. Cluster members and sequence steps are walked through and
 * listed only with `includeClusterNodes`. One unit per push and one per pop.
 */
export function appendDescendantNodesGuarded(
  graph: Graph,
  dst: Node[],
  node: Node | undefined,
  includeClusterNodes: boolean,
  guard: WorkStepper
): Node[] {
  const steps = new BatchedSteps(guard);
  const visited = new Set<Node>();
  if (node !== undefined) visited.add(node);
  const stack: PendingDescendant[] = [];
  pushChildren(graph, node, includeClusterNodes, stack, steps);
  for (let current = stack.pop(); current !== undefined; current = stack.pop()) {
    steps.step();
    if (visited.has(current.node)) continue;
    visited.add(current.node);
    if (current.emit) dst.push(current.node);
    pushChildren(graph, current.node, includeClusterNodes, stack, steps);
  }
  steps.flush();
  return dst;
}

/** Go's `(*Graph).forEachDescendant`: `fn` for each descendant, after the walk. */
export function forEachDescendant(
  graph: Graph,
  node: Node,
  includeClusterNodes: boolean,
  fn: (descendant: Node) => void
): void {
  for (const descendant of appendDescendantNodesGuarded(
    graph,
    [],
    node,
    includeClusterNodes,
    UNBOUNDED_WORK
  )) {
    fn(descendant);
  }
}

/**
 * Go's `(*Node).AncestryParent` (quality_api.go): the next ancestor, the container, else the
 * cluster's vessel, else the sequence's.
 */
export function ancestryParent(node: Node): Node | undefined {
  if (node.container !== undefined) return node.container;
  if (node.cluster !== undefined) return node.cluster.vessel;
  if (node.sequence !== undefined) return node.sequence.vessel;
  return undefined;
}

/**
 * Go's `(*Graph).appendAncestorsGuarded`: the ancestors of `node`, nearest first, following
 * the container, else the cluster's vessel, else the sequence's (`node` not included). One unit
 * per node of the chain, `node` included. A cycle, or a chain longer than TALA's node limit,
 * is an invariant violation.
 */
export function appendAncestorsGuarded(dst: Node[], node: Node, guard: WorkStepper): Node[] {
  const steps = new BatchedSteps(guard);
  const seen = new Set<Node>();
  for (
    let current: Node | undefined = node;
    current !== undefined;
    current = ancestryParent(current)
  ) {
    steps.step();
    if (seen.has(current)) steps.flushThrow(new InvariantError('cycle in transaction ancestry'));
    seen.add(current);
    if (seen.size > MAX_ENGINE_NODES) {
      steps.flushThrow(new InvariantError('transaction ancestry exceeds node limit'));
    }
    if (current !== node) dst.push(current);
  }
  steps.flush();
  return dst;
}

/** A cluster vessel's members, else a sequence vessel's steps. */
function groupMembers(graph: Graph, node: Node): readonly Node[] {
  if (!node.isClusterVessel) return graph.sequences.get(node)?.nodes ?? [];
  const cluster = graph.clusters.get(node);
  if (cluster === undefined) throw new GoPanic('TALA cluster vessel without a cluster');
  return cluster.nodes;
}

/**
 * Go's `(*Node).rdfsWalk`: `fn` for every node under `node`, children of a container, then
 * cluster members or sequence steps, each before its parent. Each node is looked up in its own
 * graph, as in Go.
 */
export function rdfsWalk(node: Node, fn: (node: Node) => void): void {
  const graph = node.graph;
  if (graph === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no graph`);
  if (node.isContainer) {
    for (const child of graph.containers.get(node) ?? []) rdfsWalk(child, fn);
  }
  for (const member of groupMembers(graph, node)) rdfsWalk(member, fn);
  fn(node);
}

/**
 * Go's `(*Node).dfsWalk` (#1472): `apply` on the node, then on its children, then on its
 * cluster members or sequence steps, depth first; stops at the first `true` and reports it.
 * Each node is looked up in its own graph, as in Go.
 */
export function dfsWalk(node: Node, apply: (node: Node) => boolean): boolean {
  if (apply(node)) return true;
  const graph = node.graph;
  if (graph === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no graph`);
  if (node.isContainer && (graph.containers.get(node) ?? []).some((c) => dfsWalk(c, apply))) {
    return true;
  }
  return groupMembers(graph, node).some((member) => dfsWalk(member, apply));
}
