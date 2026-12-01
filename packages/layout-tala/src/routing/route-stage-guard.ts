// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/route_stage_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/route_stage_guard.go (d2 411e9ce52): the
// routing stage's work guard (`routeWorkGuard`), which is also the aggregate of the OVG builds
// and the route searches of one stage; the route mutation snapshot and its rollback
// (`captureRouteMutations`, `validateRouteStageGeometry`, `runAtomicRouteStage` and its
// variants); and `stableSortRouteValues`.
//
// Go's `runAtomicRouteStage` runs `layoutgraph.Validate` (topology_preflight.go) first, and so
// does the port (`validate`, #1479). Go's guard polls a context in `check` and `finish`; the
// port has none, so
// `RouteWorkGuard` has neither. `routeStageGraphBoundingBox` needs `graphbounds/` and is in
// route-stage-guard-bounds.ts, beside its one caller, `routeGraphWithWorkLimit` (#1476). The
// context helpers (`contextWithRouteAggregateWork`) are gone: the aggregate is passed to each
// guard.
import { InvariantError } from '../invariant/errors.ts';
import { isEdgePosition } from '../label/edge-positions.ts';
import { UNSET } from '../label/position.ts';
import { MAX_ENGINE_ROUTE_POINTS, WorkLimitError } from '../limits/work.ts';
import type { RenderWorkBudget } from '../limits/work.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { restoreRoutingCosts, routingCosts } from '../layoutgraph/graph-costs.ts';
import type { RoutingCostState } from '../layoutgraph/graph-costs.ts';
import type { Label } from '../layoutgraph/label.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Point } from '../geo/point.ts';
import { RoutingError } from './errors.ts';
import { MAX_OVG_WORK_UNITS } from './ovg-resource.ts';
import { MAX_ROUTE_SEARCH_FLAVORS, MAX_ROUTE_SEARCH_WORK_UNITS } from './route-search-guard.ts';
import { restoreEdge, restorePointer, snapshotEdge, snapshotPointer } from './snapshot.ts';
import type { EdgeSnapshot, PointerSnapshot } from './snapshot.ts';
import type { WorkBudget } from './work.ts';
import { validate } from '../layoutgraph/topology-preflight.ts';

/** Go's `maxRouteStageWorkUnits`: route post-processing's budget. */
export const MAX_ROUTE_STAGE_WORK_UNITS = 50_000_000;

/**
 * Go's `maxEdgeRoutingStageWorkUnits`: the OVG builds, up to three flavors and the stage's own
 * work of one EdgeRouting stage, shared by all its subgraphs.
 */
export const MAX_EDGE_ROUTING_STAGE_WORK_UNITS =
  MAX_OVG_WORK_UNITS +
  MAX_ROUTE_SEARCH_FLAVORS * MAX_ROUTE_SEARCH_WORK_UNITS +
  MAX_ROUTE_STAGE_WORK_UNITS;

/** Go's `maxEngineTopologyReferences` (`MaxTopologyReferences`). */
export const MAX_TOPOLOGY_REFERENCES = 1_000_000;

/**
 * Go's `errRouteStageWorkLimit`: a routing stage used more than its budget. A
 * `WorkLimitError`, with Go's message.
 */
export class RouteStageWorkLimitError extends WorkLimitError {
  constructor(location: string, limit: number) {
    super(location, limit);
    this.name = 'RouteStageWorkLimitError';
    this.message = `TALA route-stage work limit exceeded: TALA ${location} work exceeds limit ${limit}`;
  }
}

/**
 * Go's `routeWorkGuard`. Go's limit is a `uint64`; an unbounded guard (`unboundedRouteWork`)
 * has `Number.MAX_SAFE_INTEGER`. `defersSearchWork` says that a route search guard with the
 * default flavor limit charges this one only when it finishes (Go's `deferAggregate`).
 */
export class RouteWorkGuard implements WorkBudget {
  readonly location: string;
  readonly limit: number;
  readonly defersSearchWork: boolean;
  private readonly renderBudget: RenderWorkBudget | undefined;
  used = 0;

  /** Go's `newRouteWorkGuard`. */
  constructor(location: string, limit: number, renderBudget?: RenderWorkBudget) {
    this.location = location;
    this.limit = limit;
    this.defersSearchWork = limit === MAX_EDGE_ROUTING_STAGE_WORK_UNITS;
    this.renderBudget = renderBudget;
  }

  /** Go's `step`. */
  step(): void {
    this.add(1);
  }

  /** Go's `add`: a batch that does not fit is refused and not counted. */
  add(units: number): void {
    if (this.used > this.limit || units > this.limit - this.used) {
      throw new RouteStageWorkLimitError(this.location, this.limit);
    }
    this.used += units;
    this.renderBudget?.charge(units);
  }

  /**
   * Charges deferred route-search work live against the render budget without advancing the
   * stage guard's local `used` count, so a single flavor cannot overshoot the render budget
   * before `flushDeferred` runs at `finish()` (D851).
   */
  chargeDeferred(units: number): void {
    this.renderBudget?.charge(units);
  }

  /**
   * Flushes deferred route-search work whose units were already charged live via
   * `chargeDeferred`, so the stage limit is enforced without double-counting the render budget
   * (D851).
   */
  flushDeferred(units: number): void {
    if (this.used > this.limit || units > this.limit - this.used) {
      throw new RouteStageWorkLimitError(this.location, this.limit);
    }
    this.used += units;
  }

  /** How many units `add` would still accept (Go's `syncStageRoom` reads it). */
  remaining(): number {
    const local = this.used >= this.limit ? 0 : this.limit - this.used;
    return this.renderBudget === undefined ? local : Math.min(local, this.renderBudget.remaining());
  }

  /** Go's `reserveSort` (standalone_route_guard.go): n units per doubling of the run width. */
  reserveSort(length: number): void {
    if (length < 2) {
      this.step();
      return;
    }
    for (let width = 1; width < length; ) {
      this.add(length);
      if (width > Math.floor(length / 2)) break;
      width *= 2;
    }
  }
}

/** Go's `routeMutationSnapshot`. */
export interface RouteMutationSnapshot {
  readonly graph: Graph | undefined;
  readonly cellSize: number;
  readonly costs: RoutingCostState | undefined;
  readonly nodes: Map<Node, PointerSnapshot<Point>>;
  readonly nodeGraphs: Map<Node, Graph | undefined>;
  readonly edges: Map<Edge, EdgeSnapshot>;
}

interface Capture {
  readonly snapshot: RouteMutationSnapshot;
  readonly queue: Node[];
  readonly guard: RouteWorkGuard;
}

function captureNode(capture: Capture, node: Node | undefined): void {
  capture.guard.step();
  if (node === undefined || capture.snapshot.nodes.has(node)) return;
  capture.snapshot.nodes.set(node, snapshotPointer(node.topLeft));
  capture.snapshot.nodeGraphs.set(node, node.graph);
  capture.queue.push(node);
}

function captureEdge(capture: Capture, edge: Edge | undefined): void {
  // Every reference is charged before de-duplication, as in Go.
  capture.guard.step();
  if (edge === undefined || capture.snapshot.edges.has(edge)) return;
  for (const _ of edge.points) capture.guard.step();
  capture.snapshot.edges.set(edge, snapshotEdge(edge));
  captureNode(capture, edge.from);
  captureNode(capture, edge.to);
}

/** The descendants of one captured node: container children, cluster and sequence members. */
function captureDescendants(capture: Capture, node: Node, root: Graph | undefined): void {
  const nodeGraph = node.graph ?? root;
  if (nodeGraph === undefined) return;
  if (node.isContainer) {
    for (const child of nodeGraph.containers.get(node) ?? []) captureNode(capture, child);
  }
  if (node.isClusterVessel) {
    for (const child of nodeGraph.clusters.get(node)?.nodes ?? []) captureNode(capture, child);
  }
  for (const child of nodeGraph.sequences.get(node)?.nodes ?? []) captureNode(capture, child);
}

/**
 * Go's `captureRouteMutations`: every route reachable from the graph's edges, its nodes' edges
 * and `extraEdges`, with its points' values, and every node's position and graph, descendants
 * included. Go charges a step per slot of a route's capacity; an array has no spare capacity,
 * so this charges one per point (the rule of D777), which can be fewer than Go's after a
 * route has shrunk.
 */
export function captureRouteMutations(
  g: Graph | undefined,
  extraEdges: readonly Edge[],
  guard: RouteWorkGuard
): RouteMutationSnapshot {
  const snapshot: RouteMutationSnapshot = {
    graph: g,
    cellSize: g?.cellSize ?? 0,
    costs: g === undefined ? undefined : routingCosts(g),
    nodes: new Map(),
    nodeGraphs: new Map(),
    edges: new Map(),
  };
  const capture: Capture = { snapshot, queue: [], guard };
  if (g !== undefined) {
    for (const edge of g.edges) captureEdge(capture, edge);
    for (const node of g.nodes) {
      captureNode(capture, node);
      for (const edge of node.edges) captureEdge(capture, edge);
    }
  }
  for (const edge of extraEdges) captureEdge(capture, edge);
  // The queue grows while it is walked: each node's descendants join it.
  for (const node of capture.queue) captureDescendants(capture, node, g);
  return snapshot;
}

/** Go's `(routeMutationSnapshot).restore`. */
export function restoreRouteMutations(snapshot: RouteMutationSnapshot): void {
  if (snapshot.graph !== undefined) {
    snapshot.graph.cellSize = snapshot.cellSize;
    if (snapshot.costs !== undefined) restoreRoutingCosts(snapshot.graph, snapshot.costs);
  }
  for (const [node, topLeft] of snapshot.nodes) {
    node.topLeft = restorePointer(topLeft);
    node.graph = snapshot.nodeGraphs.get(node);
  }
  for (const [edge, state] of snapshot.edges) restoreEdge(state, edge);
}

interface Validation {
  readonly guard: RouteWorkGuard;
  readonly seenNodes: Set<Node>;
  readonly graphNodes: Set<Node>;
  readonly seenEdges: Set<Edge>;
  routePoints: number;
}

function validateNode(v: Validation, node: Node | undefined, description: string): void {
  v.guard.step();
  if (node === undefined)
    throw new RoutingError(`TALA ${v.guard.location} contains a nil ${description}`);
  if (v.seenNodes.has(node)) return;
  v.seenNodes.add(node);
  if (node.topLeft === undefined) {
    throw new RoutingError(`TALA ${v.guard.location} ${description} has no position`);
  }
}

const EDGE_LABELS = [
  ['label', 'label'],
  ['source arrowhead label', 'sourceArrowheadLabel'],
  ['target arrowhead label', 'targetArrowheadLabel'],
] as const;

function validateEdgeLabels(edge: Edge): void {
  for (const [name, field] of EDGE_LABELS) {
    const label: Label | undefined = edge[field];
    if (label !== undefined && label.position !== UNSET && !isEdgePosition(label.position)) {
      throw new InvariantError(`edge ${String(edge.id)} ${name} has an invalid edge position`);
    }
  }
}

function validateEndpoints(v: Validation, edge: Edge): void {
  if (!v.graphNodes.has(edge.from)) {
    throw new RoutingError(
      `graph edge ${String(edge.id)} source node does not belong to the graph`
    );
  }
  if (!v.graphNodes.has(edge.to)) {
    throw new RoutingError(
      `graph edge ${String(edge.id)} target node does not belong to the graph`
    );
  }
}

function validateEdge(v: Validation, edge: Edge | undefined, inGraph: boolean): void {
  const location = v.guard.location;
  v.guard.step();
  if (edge === undefined) throw new RoutingError(`TALA ${location} contains a nil edge`);
  if (v.seenEdges.has(edge)) return;
  v.seenEdges.add(edge);
  if (inGraph) validateEndpoints(v, edge);
  const capacity = edge.points.length;
  if (
    v.routePoints > MAX_ENGINE_ROUTE_POINTS ||
    capacity > MAX_ENGINE_ROUTE_POINTS - v.routePoints
  ) {
    throw new RoutingError(
      `TALA ${location} route point capacity exceeds limit ${MAX_ENGINE_ROUTE_POINTS}`
    );
  }
  v.routePoints += capacity;
  if (edge.points.length === 1) {
    throw new InvariantError(
      `edge ${String(edge.id)} has an incomplete route: expected at least two points, got 1`
    );
  }
  validateEdgeLabels(edge);
  validateNode(v, edge.from, `edge ${String(edge.id)} source`);
  validateNode(v, edge.to, `edge ${String(edge.id)} target`);
  for (const point of edge.points) {
    v.guard.step();
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      throw new RoutingError(
        `TALA ${location} edge ${String(edge.id)} has a non-finite route point`
      );
    }
  }
}

/**
 * Go's `validateRouteStageGeometry`: every node placed, every route of two points or more with
 * finite points and edge-position labels, within the route point limit.
 */
export function validateRouteStageGeometry(
  g: Graph,
  extraEdges: readonly Edge[],
  guard: RouteWorkGuard
): void {
  if (extraEdges.length > MAX_TOPOLOGY_REFERENCES) {
    throw new RoutingError(
      `TALA ${guard.location} extra edge references exceed limit ${MAX_TOPOLOGY_REFERENCES}`
    );
  }
  const v: Validation = {
    guard,
    seenNodes: new Set(),
    graphNodes: new Set(),
    seenEdges: new Set(),
    routePoints: 0,
  };
  g.nodes.forEach((node, index) => {
    validateNode(v, node, `graph node at index ${index}`);
    v.graphNodes.add(node);
  });
  for (const edge of g.edges) validateEdge(v, edge, true);
  for (const node of g.nodes) for (const edge of node.edges) validateEdge(v, edge, false);
  for (const edge of extraEdges) validateEdge(v, edge, false);
}

/**
 * Go's `runAtomicRouteStage`: one error boundary for a whole route stage. `fn` runs with a new
 * stage guard, and every route mutation is rolled back when it throws.
 */
export function runAtomicRouteStage(
  location: string,
  g: Graph,
  extraEdges: readonly Edge[],
  workLimit: number,
  fn: (guard: RouteWorkGuard) => void
): void {
  validate(location, g);
  runAtomicRouteStageAfterPreflight(location, g, extraEdges, workLimit, fn);
}

/**
 * Go's `runAtomicRouteStageAfterPreflight`: `fn` with a new stage guard, rolled back when it
 * fails. The caller has run the topology preflight.
 */
export function runAtomicRouteStageAfterPreflight(
  location: string,
  g: Graph,
  extraEdges: readonly Edge[],
  workLimit: number,
  fn: (guard: RouteWorkGuard) => void
): void {
  runAtomicRouteStageWithGuard(
    g,
    extraEdges,
    new RouteWorkGuard(location, workLimit, g.renderBudget),
    fn
  );
}

/** Go's `runAtomicRouteStageWithGuard`: validates the geometry first. */
export function runAtomicRouteStageWithGuard(
  g: Graph,
  extraEdges: readonly Edge[],
  guard: RouteWorkGuard,
  fn: (guard: RouteWorkGuard) => void
): void {
  validateRouteStageGeometry(g, extraEdges, guard);
  runAtomicRouteStageWithValidatedGeometry(g, extraEdges, guard, fn);
}

/**
 * Go's `runAtomicRouteStageWithValidatedGeometry`: `fn`, with every route mutation restored
 * when it throws (Go restores on an error and on a panic, and rethrows the panic).
 */
export function runAtomicRouteStageWithValidatedGeometry(
  g: Graph,
  extraEdges: readonly Edge[],
  guard: RouteWorkGuard,
  fn: (guard: RouteWorkGuard) => void
): void {
  const snapshot = captureRouteMutations(g, extraEdges, guard);
  try {
    fn(guard);
  } catch (error) {
    restoreRouteMutations(snapshot);
    throw error;
  }
}

function mergeRuns<T>(
  values: T[],
  temporary: T[],
  width: number,
  less: (a: T, b: T) => boolean,
  guard: RouteWorkGuard
): void {
  for (let start = 0; start < values.length; start += 2 * width) {
    const middle = Math.min(start + width, values.length);
    const end = Math.min(start + 2 * width, values.length);
    let left = start;
    let right = middle;
    let output = start;
    while (left < middle && right < end) {
      guard.step();
      // The left value wins a tie, which keeps the sort stable.
      if (less(values[right] as T, values[left] as T)) temporary[output++] = values[right++] as T;
      else temporary[output++] = values[left++] as T;
    }
    while (left < middle) {
      guard.step();
      temporary[output++] = values[left++] as T;
    }
    while (right < end) {
      guard.step();
      temporary[output++] = values[right++] as T;
    }
  }
}

/** Go's `stableSortRouteValues`: a bottom-up stable merge sort, one step per element moved. */
export function stableSortRouteValues<T>(
  values: T[],
  less: (a: T, b: T) => boolean,
  guard: RouteWorkGuard
): void {
  if (values.length < 2) {
    guard.step();
    return;
  }
  const temporary = [...values];
  for (let width = 1; width < values.length; ) {
    mergeRuns(values, temporary, width, less, guard);
    guard.add(values.length);
    for (let i = 0; i < values.length; i++) values[i] = temporary[i] as T;
    if (width > Math.floor(values.length / 2)) break;
    width *= 2;
  }
}
