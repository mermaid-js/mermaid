// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// The reroute harness (#1476): chosen edges of a laid-out graph are routed again by
// `routeAdditionalEdgesWithLimits`, the coordinator of TALA's standalone router, as the oracle
// routed them (`reroutes/<case>.json`). It is the one place where the flavor routers go round
// node labels, so the oracle rerouted each selection twice: with the node labels, and with
// their text cleared, which leaves the search without label boxes.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EntityId, Graph } from '@mermaid-js/layout-tala/layoutgraph';
import { computeCellSize } from '@mermaid-js/layout-tala/layoutgraph';
import {
  defaultOVGBuildLimits,
  routeAdditionalEdgesWithLimits,
} from '@mermaid-js/layout-tala/routing';
import { deserialize, parseLossless } from '../graphjson/index.ts';
import type { SerializedGraph } from '../graphjson/index.ts';
import type { OVGGuardCounts } from './ovg-case.ts';

const GENERATED = join(import.meta.dirname, '..', 'generated');

/** Go's `routing.OracleEdgeRoute`: an edge's points after the reroute. */
export interface EdgeRouteRecord {
  readonly edge: EntityId;
  readonly points: readonly { readonly x: number; readonly y: number }[];
}

/** One selection of a case: the rerouted edges, the build guard's counts, and the routes. */
export interface RerouteSelection {
  /** `all`: every edge. `odd`: every second edge, the others keep their routes. */
  readonly select: string;
  readonly edges: readonly EntityId[];
  readonly guard: OVGGuardCounts;
  readonly routes: readonly EdgeRouteRecord[];
  readonly withoutNodeLabels: readonly EdgeRouteRecord[];
}

/** A reroute case: a laid-out graph and what the oracle's reroutes of it gave. */
export interface RerouteCase {
  readonly family: string;
  readonly name: string;
  /** The laid-out graph's file, relative to `generated/`. */
  readonly graph: string;
  readonly selections: readonly RerouteSelection[];
}

/** The reroute cases, by name. */
export function rerouteCaseNames(): string[] {
  return readdirSync(join(GENERATED, 'reroutes'))
    .filter((file) => file.endsWith('.json') && !file.endsWith('.graph.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort();
}

export function loadRerouteCase(name: string): RerouteCase {
  return parseLossless(
    readFileSync(join(GENERATED, 'reroutes', `${name}.json`), 'utf8')
  ) as RerouteCase;
}

/** What a reroute of the port gave, in the oracle's form. */
export interface RerouteResult {
  readonly guard: OVGGuardCounts;
  readonly routes: EdgeRouteRecord[];
}

/**
 * Reroutes `selection` of `c` on a fresh read of its graph, as the oracle did
 * (`OracleRouteAdditional`): the cell size, then `routeAdditionalEdgesWithLimits`.
 */
export function reroute(
  c: RerouteCase,
  selection: RerouteSelection,
  clearNodeLabels: boolean
): RerouteResult {
  const text = readFileSync(join(GENERATED, c.graph), 'utf8');
  const graph: Graph = deserialize(parseLossless(text) as SerializedGraph);
  if (clearNodeLabels) {
    for (const node of graph.nodes) if (node.label !== undefined) node.label.text = '';
  }
  const selected = new Set(selection.edges.map(String));
  const edges = graph.edges.filter((edge) => selected.has(String(edge.id)));
  computeCellSize(graph);
  const ovg = routeAdditionalEdgesWithLimits(graph, edges, defaultOVGBuildLimits());
  const { work = 0, nodes = 0, edges: ovgEdges = 0, candidates = 0 } = ovg.buildGuard ?? {};
  return {
    guard: { work, nodes, edges: ovgEdges, candidates },
    routes: edges.map((edge) => ({
      edge: edge.id,
      points: edge.points.map(({ x, y }) => ({ x, y })),
    })),
  };
}
