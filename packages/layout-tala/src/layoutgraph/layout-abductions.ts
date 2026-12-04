// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/layout.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/layout.go, graph.go,
// hierarchy_access.go and placement_access.go (d2 411e9ce52): edge abductions, which move an
// edge's end from a container's descendant to the container's child for node placement and
// back. `abductEdges` (exported as `AbductEdges`), `restoreEdgeAbductions`
// (`RestoreEdgeAbductions`), `applyEdgeAbductions` (`ApplyEdgeAbductions`) and graph.go's
// `AddEdge`.

import { GoPanic } from '../go-runtime/panic.ts';
import type { EdgeAbduction } from './cluster.ts';
import { reconnect } from './edge.ts';
import type { Edge } from './edge.ts';
import type { Graph } from './graph.ts';
import { isDescendantOf } from './node-geometry.ts';
import { removeEdgeFromNode } from './node.ts';
import type { Node } from './node.ts';

/** Go's `(*Graph).AddEdge`: appends `edge` unless the graph has it. */
export function graphAddEdge(g: Graph, edge: Edge): void {
  if (g.edges.includes(edge)) return;
  g.edges.push(edge);
}

/** Go's `(*Graph).applyEdgeAbductions` (`ApplyEdgeAbductions`): moves each edge to its current ends. */
export function applyEdgeAbductions(
  _g: Graph,
  edgeAbductions: readonly EdgeAbduction[] | undefined
): void {
  for (const ea of edgeAbductions ?? []) {
    if (
      ea.originallyFrom !== undefined &&
      ea.currentFrom !== undefined &&
      ea.originallyFrom !== ea.currentFrom
    ) {
      reconnect(ea.edge, ea.currentFrom, false);
    }
    if (
      ea.originallyTo !== undefined &&
      ea.currentTo !== undefined &&
      ea.originallyTo !== ea.currentTo
    ) {
      reconnect(ea.edge, ea.currentTo, true);
    }
  }
}

/** Every node of `g`, with container children, sequence steps and cluster members. */
function reachableMembers(g: Graph): Set<Node> {
  const nodes = new Set<Node>();
  const queue: Node[] = [...g.nodes];
  // The loop reaches the nodes it appends: an array's iterator reads its length each step.
  for (const node of queue) {
    nodes.add(node);
    if (node.isContainer) queue.push(...(g.containers.get(node) ?? []));
    const s = g.sequences.get(node);
    if (s !== undefined) queue.push(...s.nodes);
    if (node.isClusterVessel) {
      const cluster = g.clusters.get(node);
      if (cluster === undefined) throw new GoPanic('TALA cluster vessel has no cluster');
      queue.push(...cluster.nodes);
    }
  }
  return nodes;
}

/** A cluster or sequence member stands for its vessel again. */
function vesselOf(node: Node): Node {
  let n = node;
  if (n.cluster !== undefined) n = n.cluster.vessel;
  if (n.sequence !== undefined) n = n.sequence.vessel;
  return n;
}

/**
 * Go's `(*Graph).restoreEdgeAbductions` (`RestoreEdgeAbductions`): gives each abducted edge
 * its original ends where both are in `g`; returns the rest, `undefined` (Go's nil) when none
 * is left.
 */
export function restoreEdgeAbductions(
  g: Graph,
  edgeAbductions: readonly EdgeAbduction[] | undefined
): EdgeAbduction[] | undefined {
  const nodes = reachableMembers(g);
  let remainingAbductions: EdgeAbduction[] | undefined;
  for (const ea of edgeAbductions ?? []) {
    if (!bothEndsIn(nodes, ea)) {
      (remainingAbductions ??= []).push(ea);
      continue;
    }
    restoreAbduction(ea);
  }
  return remainingAbductions;
}

/** Part of Go's `restoreEdgeAbductions`: whether both original ends are among `nodes`. */
function bothEndsIn(nodes: ReadonlySet<Node>, ea: EdgeAbduction): boolean {
  const fromEnd = ea.originallyFrom ?? ea.currentFrom;
  const toEnd = ea.originallyTo ?? ea.currentTo;
  const existsFrom = fromEnd !== undefined && nodes.has(fromEnd);
  const existsTo = toEnd !== undefined && nodes.has(toEnd);
  return existsFrom && existsTo;
}

/** Part of Go's `restoreEdgeAbductions`: gives one abducted edge its original ends back. */
function restoreAbduction(ea: EdgeAbduction): void {
  if (ea.originallyFrom !== undefined) {
    ea.originallyFrom = vesselOf(ea.originallyFrom);
    // A plain cluster abduction did not change the edge.
    if (ea.currentFrom !== ea.originallyFrom) reconnect(ea.edge, ea.originallyFrom, false);
  }
  if (ea.originallyTo !== undefined) {
    ea.originallyTo = vesselOf(ea.originallyTo);
    if (ea.currentTo !== ea.originallyTo) reconnect(ea.edge, ea.originallyTo, true);
  }
}

/** Where an edge's ends sit among `container`'s children (Go's six locals). */
interface EndPlaces {
  fromAChild: boolean;
  toAChild: boolean;
  fromAChildDescendant: boolean;
  toAChildDescendant: boolean;
  fromChildAncestor: Node | undefined;
  toChildAncestor: Node | undefined;
}

function endPlaces(children: readonly Node[], edge: Edge): EndPlaces {
  const p: EndPlaces = {
    fromAChild: false,
    toAChild: false,
    fromAChildDescendant: false,
    toAChildDescendant: false,
    fromChildAncestor: undefined,
    toChildAncestor: undefined,
  };
  for (const child of children) {
    if (child === edge.from) p.fromAChild = true;
    else if (isDescendantOf(edge.from, child)) {
      p.fromAChildDescendant = true;
      p.fromChildAncestor = child;
    }
    if (child === edge.to) p.toAChild = true;
    else if (isDescendantOf(edge.to, child)) {
      p.toAChildDescendant = true;
      p.toChildAncestor = child;
    }
  }
  return p;
}

function abduction(edge: Edge, fields: Partial<Omit<EdgeAbduction, 'edge'>>): EdgeAbduction {
  return {
    edge,
    originallyFrom: fields.originallyFrom,
    originallyTo: fields.originallyTo,
    currentFrom: fields.currentFrom,
    currentTo: fields.currentTo,
  };
}

/** The state of one `abductEdges`. */
interface Abducting {
  toGraph: Graph;
  groupAbductions: EdgeAbduction[];
  used: boolean[];
  containerAbductions: EdgeAbduction[];
}

/** An edge between two children: kept, and matched to the group abduction it came from. */
function keepChildEdge(a: Abducting, edge: Edge): void {
  graphAddEdge(a.toGraph, edge);
  for (const [i, ea] of a.groupAbductions.entries()) {
    if (a.used[i] === true) continue;
    if (ea.currentFrom === edge.from && ea.currentTo === edge.to) {
      const containerAbduction = abduction(edge, { currentFrom: edge.from, currentTo: edge.to });
      if (ea.originallyFrom !== undefined) containerAbduction.originallyFrom = ea.originallyFrom;
      else containerAbduction.originallyTo = ea.originallyTo;
      a.used[i] = true;
      a.containerAbductions.push(containerAbduction);
      break;
    }
  }
}

/** One edge of `abductEdges`'s first pass. */
function abductEdge(a: Abducting, edge: Edge, p: EndPlaces): void {
  if (
    (p.fromAChild && edge.from === p.toChildAncestor) ||
    (p.toAChild && edge.to === p.fromChildAncestor)
  ) {
    // An edge from a child into its own descendant, or back: left out during placement and
    // restored after, so neither end weighs the other in median placement.
    a.containerAbductions.push(
      abduction(edge, { originallyTo: edge.to, originallyFrom: edge.from })
    );
    removeEdgeFromNode(edge.from, edge);
    removeEdgeFromNode(edge.to, edge);
  } else if (p.fromAChild && p.toAChild) {
    keepChildEdge(a, edge);
  } else if (p.fromAChildDescendant && p.toAChild) {
    const ancestor = p.fromChildAncestor as Node;
    a.containerAbductions.push(
      abduction(edge, { originallyFrom: edge.from, currentFrom: ancestor, currentTo: edge.to })
    );
    reconnect(edge, ancestor, false);
    graphAddEdge(a.toGraph, edge);
  } else if (p.toAChildDescendant && p.fromAChild) {
    const ancestor = p.toChildAncestor as Node;
    a.containerAbductions.push(
      abduction(edge, { originallyTo: edge.to, currentTo: ancestor, currentFrom: edge.from })
    );
    reconnect(edge, ancestor, true);
    graphAddEdge(a.toGraph, edge);
  } else if (
    p.fromAChildDescendant &&
    p.toAChildDescendant &&
    p.fromChildAncestor !== p.toChildAncestor
  ) {
    // From one child's descendant to another's; under one child the edge stays as it is.
    const fromAncestor = p.fromChildAncestor as Node;
    const toAncestor = p.toChildAncestor as Node;
    a.containerAbductions.push(
      abduction(edge, {
        originallyTo: edge.to,
        originallyFrom: edge.from,
        currentTo: toAncestor,
        currentFrom: fromAncestor,
      })
    );
    reconnect(edge, fromAncestor, false);
    reconnect(edge, toAncestor, true);
    graphAddEdge(a.toGraph, edge);
  }
}

/** Whether a group abduction `ea` is the inner half of `containerAbduction`. */
function matches(containerAbduction: EdgeAbduction, ea: EdgeAbduction): boolean {
  if (containerAbduction.originallyFrom === undefined) {
    // It abducted the target.
    return (
      containerAbduction.currentFrom === ea.currentFrom &&
      containerAbduction.originallyTo === ea.currentTo
    );
  }
  if (containerAbduction.originallyTo === undefined) {
    // It abducted the source.
    return (
      containerAbduction.currentTo === ea.currentTo &&
      containerAbduction.originallyFrom === ea.currentFrom
    );
  }
  return (
    containerAbduction.originallyTo === ea.currentTo &&
    containerAbduction.originallyFrom === ea.currentFrom
  );
}

/**
 * Go's `(*Graph).abductEdges` (`AbductEdges`): for node placement inside `container`, moves
 * each edge that ends at a child's descendant to that child, adds the edges between children
 * to `toGraph`, and records each change, joined to the cluster or sequence abduction it
 * extends, so the stage can undo it. Go reads `fromGraph.clusters` and `fromGraph.sequences`
 * in map order; where two group abductions match one edge, the first in that order wins, and
 * here that is the maps' insertion order.
 */
export function abductEdges(
  fromGraph: Graph,
  container: Node | undefined,
  toGraph: Graph
): EdgeAbduction[] {
  const groupAbductions: EdgeAbduction[] = [];
  for (const cluster of fromGraph.clusters.values())
    groupAbductions.push(...cluster.edgeAbductions);
  for (const sequence of fromGraph.sequences.values()) {
    groupAbductions.push(...sequence.edgeAbductions);
  }
  const a: Abducting = {
    toGraph,
    groupAbductions,
    used: groupAbductions.map(() => false),
    containerAbductions: [],
  };
  const children = fromGraph.containers.get(container) ?? [];
  for (const edge of fromGraph.edges) abductEdge(a, edge, endPlaces(children, edge));

  // Either end, current or original, of a container abduction can be a vessel.
  for (const containerAbduction of a.containerAbductions) {
    for (const [i, ea] of groupAbductions.entries()) {
      if (a.used[i] === true || !matches(containerAbduction, ea)) continue;
      a.used[i] = true;
      if (ea.originallyFrom !== undefined) containerAbduction.originallyFrom = ea.originallyFrom;
      else containerAbduction.originallyTo = ea.originallyTo;
      break;
    }
  }
  return a.containerAbductions;
}
