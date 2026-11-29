// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// The route search harness (#1475): each routed subgraph of an EdgeRouting stage is searched as
// Go's `routeEdgesWithResourceGuards` searches it, from what the oracle recorded before the
// stage (`routeSearch`): the routes the coordinator had already (tree and loop routes), the
// edges left to route, and for each flavor router its work, its routes and their distance.
// The coordinator itself, which makes the existing routes and picks a flavor, is checked as
// part of the stage (stages.spec.ts, edge-routing.spec.ts).

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { positionFromString } from '@mermaid-js/layout-tala/label';
import type { EntityId, Edge, Graph } from '@mermaid-js/layout-tala/layoutgraph';
import {
  generateRoutes,
  MAX_ROUTE_SEARCH_WORK_UNITS,
  newOVGNode,
  newOVGRouterShared,
  newSharingOVGEdgeRouter,
  releaseRouterScratch,
  RouteSearchWorkGuard,
} from '@mermaid-js/layout-tala/routing';
import type {
  OVG,
  OVGEdgeRouter,
  OVGNode,
  Route,
  RouteGenerationFlavor,
} from '@mermaid-js/layout-tala/routing';
import { buildStageSubgraphs } from './ovg-case.ts';
import type { RoutedStageRecord } from './ovg-case.ts';
import { parseLossless } from '../graphjson/index.ts';
import type { StageCase } from './stage-case.ts';

const ROUTES = join(import.meta.dirname, '..', 'generated', 'routes');

/** The cases with route search records only (`generated/routes/`), by name. */
export function routeCaseNames(): string[] {
  return readdirSync(ROUTES)
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort();
}

/**
 * Loads a route case: a stage file with, for each routed EdgeRouting stage, only the entry
 * before it (with its graph) and the stage's entry.
 */
export function loadRouteCase(name: string): StageCase {
  const text = readFileSync(join(ROUTES, `${name}.json`), 'utf8');
  const document = parseLossless(text) as Omit<StageCase, 'seed' | 'input'> & { seed: string };
  return { ...document, input: '', seed: BigInt(document.seed) };
}

/**
 * Go's `routing.OracleRouteNode`: a route node by its point and where it comes from: 0 a node
 * of its own, 1 the OVG node at its point, 2 the center of the edge's `from`, 3 of its `to`.
 */
export interface RouteNodeRecord {
  readonly x: number;
  readonly y: number;
  readonly kind: 0 | 1 | 2 | 3;
}

/** Go's `routing.OracleRoute`. */
export interface RouteRecord {
  readonly edge: EntityId;
  readonly nodes: readonly RouteNodeRecord[];
}

/** Go's `routing.OracleFlavorSearch`: one flavor router's work and answer. */
export interface FlavorRecord {
  readonly flavor: RouteGenerationFlavor;
  readonly before: number;
  readonly setup: number;
  readonly work: number;
  readonly distance: number;
  readonly error?: string;
  readonly routes: readonly RouteRecord[];
}

/** Go's `routing.OracleRouteSearch`: one subgraph's route search. */
export interface RouteSearchRecord {
  readonly existing: readonly RouteRecord[];
  readonly edges: readonly EntityId[];
  readonly flavors: readonly FlavorRecord[];
}

/** A stage entry with the oracle's route search records. */
export type SearchedStageRecord = RoutedStageRecord & {
  readonly routeSearch: readonly RouteSearchRecord[];
};

/** The EdgeRouting entries of `c` with route search records. */
export function searchedStages(c: StageCase): SearchedStageRecord[] {
  return c.stages.filter(
    (stage): stage is SearchedStageRecord =>
      (stage as Partial<SearchedStageRecord>).routeSearch !== undefined
  );
}

const key = (id: EntityId): string => String(id);

function edgeById(graph: Graph, id: EntityId): Edge {
  const edge = graph.edges.find((e) => key(e.id) === key(id));
  if (edge === undefined) throw new RangeError(`the subgraph has no edge ${key(id)}`);
  return edge;
}

/** A route record's nodes, from the OVG where Go took them from it. */
function routeNodes(ovg: OVG, edge: Edge, record: RouteRecord): OVGNode[] {
  return record.nodes.map(({ x, y, kind }) => {
    let found: OVGNode | undefined;
    if (kind === 2) found = ovg.centers.get(edge.from);
    else if (kind === 3) found = ovg.centers.get(edge.to);
    else if (kind === 1) found = ovg.occupiedPoints.get({ x, y });
    else found = newOVGNode({ x, y });
    if (found === undefined) throw new RangeError(`no OVG node for route node ${x},${y}`);
    return found;
  });
}

/**
 * An existing route, rebuilt. A loop's route moves its edge first (`loops.Route` sets its
 * points and puts its label above), as Go's coordinator did before the search.
 */
function existingRoute(graph: Graph, ovg: OVG, record: RouteRecord): Route {
  const edge = edgeById(graph, record.edge);
  const ovgNodes = routeNodes(ovg, edge, record);
  const inner = ovgNodes.slice(1, -1).map((node) => node.point);
  if (edge.from === edge.to) {
    edge.points = inner;
    if (edge.label !== undefined) edge.label.position = positionFromString('OUTSIDE_TOP_CENTER');
  }
  return {
    gEdge: edge,
    ovgNodes,
    fromPort: { ...(ovgNodes[1] as OVGNode).point },
    toPort: { ...(ovgNodes[ovgNodes.length - 2] as OVGNode).point },
  };
}

/** A route in the oracle's form. */
export function recordOf(ovg: OVG, route: Route): RouteRecord {
  return {
    edge: route.gEdge.id,
    nodes: route.ovgNodes.map((node) => {
      let kind: RouteNodeRecord['kind'] = 0;
      if (node === ovg.centers.get(route.gEdge.from)) kind = 2;
      else if (node === ovg.centers.get(route.gEdge.to)) kind = 3;
      else if (ovg.occupiedPoints.get(node.point) === node) kind = 1;
      return { x: node.point.x, y: node.point.y, kind };
    }),
  };
}

/** One flavor's answer in the oracle's form. */
function flavorRecord(
  ovg: OVG,
  record: FlavorRecord,
  router: OVGEdgeRouter | undefined,
  setup: number,
  error: string | undefined
): FlavorRecord {
  if (router === undefined) {
    return { ...record, setup, work: 0, distance: 0, error, routes: [] };
  }
  const response = generateRoutes(router, true);
  const result: FlavorRecord = {
    flavor: record.flavor,
    before: record.before,
    setup,
    work: router.work.used,
    distance: response.err === undefined ? response.distance : 0,
    routes: (response.routes ?? []).map((route) => recordOf(ovg, route)),
  };
  return response.err === undefined ? result : { ...result, error: response.err.message };
}

/**
 * The route search of each routed subgraph of `stage`, in the oracle's form: the existing
 * routes and edges as recorded, and each flavor's work and routes as the port finds them.
 */
export function searchStage(c: StageCase, stage: SearchedStageRecord): RouteSearchRecord[] {
  const built = buildStageSubgraphs(c, stage);
  return stage.routeSearch.map((search, i) => {
    const { subgraph, ovg } = built[i] as (typeof built)[number];
    const existing = search.existing.map((record) => existingRoute(subgraph, ovg, record));
    const edges = search.edges.map((id) => edgeById(subgraph, id));
    const shared = newOVGRouterShared();
    const routers = search.flavors.map((record) => {
      const guard = new RouteSearchWorkGuard(record.flavor, MAX_ROUTE_SEARCH_WORK_UNITS);
      // Go's coordinator may charge the first flavor's guard before its router is made.
      guard.add(record.before);
      try {
        const router = newSharingOVGEdgeRouter(guard, ovg, subgraph, existing, edges, shared);
        return { record, router, setup: guard.used, error: undefined };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { record, router: undefined, setup: guard.used, error: message };
      }
    });
    const flavors = routers.map(({ record, router, setup, error }) =>
      flavorRecord(ovg, record, router, setup, error)
    );
    releaseRouterScratch(routers.flatMap(({ router }) => (router === undefined ? [] : [router])));
    return { existing: search.existing, edges: search.edges, flavors };
  });
}
