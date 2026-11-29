// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/positioned_validation.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/positioned_validation.go
// (d2 411e9ce52): `ValidatePositionedGraphSelection`, the check of a positioned graph that
// label placement and the completed-layout evaluation run first.
//
// It starts with `validateEngineGraph`, TALA's bounded topology preflight
// (topology-preflight.ts, #1479). Go's context checks are gone: the port has no cancellation (D776). Go's
// checks for nil nodes, edges, ends, route points and vessels are gone too: the record types
// rule those out.

import { MAX_ENGINE_EDGES, MAX_ENGINE_NODES } from '../limits/work.ts';
import type { Edge } from './edge.ts';
import type { Graph } from './graph.ts';
import { validateEngineGraph } from './topology-preflight.ts';

const MAX_POSITIONED_ROUTE_POINTS = 1_000_000;

/** The work one validation shares: the edges checked so far and their route points. */
interface Validation {
  readonly operation: string;
  readonly validated: Set<Edge>;
  routePoints: number;
}

function validateEdge(
  v: Validation,
  edge: Edge,
  index: number,
  kind: string,
  seenInList: Set<Edge>
): void {
  const { operation } = v;
  if (seenInList.has(edge)) {
    throw new Error(`TALA ${operation} ${kind} at index ${index} repeats edge ${String(edge.id)}`);
  }
  seenInList.add(edge);
  if (v.validated.has(edge)) return;
  v.validated.add(edge);
  if (edge.points.length > MAX_POSITIONED_ROUTE_POINTS - v.routePoints) {
    throw new Error(
      `TALA ${operation} route point count exceeds limit ${MAX_POSITIONED_ROUTE_POINTS}`
    );
  }
  v.routePoints += edge.points.length;
  const labelled =
    edge.label !== undefined ||
    edge.sourceArrowheadLabel !== undefined ||
    edge.targetArrowheadLabel !== undefined;
  if (labelled && edge.points.length < 2) {
    throw new Error(
      `TALA ${operation} labeled edge ${String(edge.id)} requires at least two route points`
    );
  }
}

/**
 * Go's `ValidatePositionedGraphSelection`: every node is placed and every edge has its ends
 * and a route that a label can sit on. `extraEdges` may repeat graph edges once (the usual
 * route-only selection), but neither list may hold an edge twice. Throws Go's error.
 */
export function validatePositionedGraphSelection(
  operation: string,
  graph: Graph | undefined,
  extraEdges: readonly Edge[] = []
): void {
  // The topology preflight comes first: it bounds hidden graph state before anything is
  // allocated for a candidate.
  validateEngineGraph(operation, graph);
  if (graph === undefined) throw new Error(`TALA ${operation} requires a graph`);
  if (graph.nodes.length > MAX_ENGINE_NODES) {
    throw new Error(`TALA ${operation} node count exceeds limit ${MAX_ENGINE_NODES}`);
  }
  if (graph.edges.length > MAX_ENGINE_EDGES) {
    throw new Error(`TALA ${operation} edge count exceeds limit ${MAX_ENGINE_EDGES}`);
  }
  if (extraEdges.length > MAX_ENGINE_EDGES) {
    throw new Error(`TALA ${operation} requested edge count exceeds limit ${MAX_ENGINE_EDGES}`);
  }
  for (const node of graph.nodes) {
    if (node.topLeft === undefined) {
      throw new Error(`TALA ${operation} graph node ${String(node.id)} has no position`);
    }
  }
  const v: Validation = { operation, validated: new Set(), routePoints: 0 };
  const seenGraphEdges = new Set<Edge>();
  graph.edges.forEach((edge, index) => validateEdge(v, edge, index, 'graph edge', seenGraphEdges));
  const seenRequested = new Set<Edge>();
  extraEdges.forEach((edge, index) =>
    validateEdge(v, edge, index, 'requested edge', seenRequested)
  );
}

/**
 * Go's `ValidatePositionedGraph` (quality_api.go): the check a completed-layout evaluation
 * runs first.
 */
export function validatePositionedGraph(operation: string, graph: Graph | undefined): void {
  validatePositionedGraphSelection(operation, graph);
}
