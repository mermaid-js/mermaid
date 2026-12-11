// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/coordinator.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/coordinator.go (d2 411e9ce52):
// `routeEdgesWithResourceGuards`, the routing of one subgraph. Tree edges and self-loops get
// their routes by rule; the flavor routers search the rest, and the shortest flavor's routes
// become the edges' points. A tree whose shared trunk would carry several captions at one
// port is kept as a fallback while the routers try other ports for those branches.
//
// Go's `ctx.Err()` polls a context, which the port does not have. Go returns the OVG beside
// an error; the port throws, and a caller reads the OVG only after a success.

import { precisionCompare, PRECISION } from '../geo/precision.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Arrowhead } from '../layoutgraph/edge-style.ts';
import {
  graphCrossingCost,
  graphNonCenterPortCost,
  graphTurnCost,
} from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { sentinelNode } from '../layoutgraph/node-routing.ts';
import type { Node } from '../layoutgraph/node.ts';
import { addIsolatedTreeEdges, treeEdgeMap } from '../layoutgraph/tree-edges.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import { route as routeLoops } from '../loops/loops.ts';
import {
  applyRouteUpdates,
  finalizeSelectedRoutes,
  prepareSelectedRoutes,
} from './coordinator-finalize.ts';
import type { SelectedRouteUpdate } from './coordinator-finalize.ts';
import {
  DEFAULT_FLAVOR,
  LONGEST_TO_SHORTEST,
  SHORTEST_TO_LONGEST,
  TOP_DOWN_LEFT_RIGHT,
} from './coordinator-flavors.ts';
import type { GenerateRouteResponse, RouteGenerationFlavor } from './coordinator-flavors.ts';
import { routeSentinelEdge } from './coordinator-sentinel.ts';
import {
  obscuresOpposingTreeCaptions,
  treeCaptionsClearNodes,
} from './coordinator-tree-captions.ts';
import type { TreeAnnotations } from './coordinator-tree-captions.ts';
import {
  generateRouteFlavorResponses,
  successfulRouteFlavorResponses,
} from './coordinator-workers.ts';
import { isRoutingResult } from './errors.ts';
import { makeLoopRoute } from './loop-router.ts';
import { buildOVGFromGraphWithGuard } from './ovg-build.ts';
import { newOVGRouterShared } from './ovg-crossing-index.ts';
import { newSharingOVGEdgeRouter } from './ovg-edge-router.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import type { OVGNode } from './ovg-node.ts';
import type { OVGBuildGuard } from './ovg-resource.ts';
import type { OVG } from './ovg.ts';
import type { Route } from './route.ts';
import { RouteSearchWorkGuard, RouteSearchWorkLimitError } from './route-search-guard.ts';
import { releaseRouterScratch } from './route-search-scratch.ts';

/** The routes made by rule before the search, and what the search needs to know of them. */
interface RuleRoutes {
  existingRoutes: Route[];
  isRouted: Set<Edge>;
  /** Go's `parentByAnnotation` and `annotationCount`; unset until the first caption. */
  parentByAnnotation: Map<Edge, Node>;
  annotationCount: Map<Node, number>;
  existingPortArrowheads: Map<OVGNode, Set<Arrowhead>>;
}

function arrowheadsAt(rules: RuleRoutes, port: OVGNode): Set<Arrowhead> {
  let arrowheads = rules.existingPortArrowheads.get(port);
  if (arrowheads === undefined) {
    arrowheads = new Set();
    rules.existingPortArrowheads.set(port, arrowheads);
  }
  return arrowheads;
}

/**
 * Routes the sentinel edge of `tree`, whose node is the child. A sentinel edge whose S shape
 * is not in the OVG is left to the search.
 */
function routeTreeEdge(tree: Tree, ovg: OVG, rules: RuleRoutes): void {
  const e = tree.sentinelEdge as Edge;
  let route: Route;
  try {
    route = routeSentinelEdge(tree, ovg.ports, ovg.centers, rules.existingPortArrowheads);
  } catch (error) {
    if (isRoutingResult(error)) return;
    throw error;
  }
  const parent = sentinelNode(tree);
  if (
    (e.from === parent && e.sourceArrowheadLabel !== undefined) ||
    (e.to === parent && e.targetArrowheadLabel !== undefined)
  ) {
    rules.parentByAnnotation.set(e, parent);
    rules.annotationCount.set(parent, (rules.annotationCount.get(parent) ?? 0) + 1);
  }
  rules.existingRoutes.push(route);
  const fromPort = route.ovgNodes[1] as OVGNode;
  const toPort = route.ovgNodes.at(-2) as OVGNode;
  // Both sets are made before either arrowhead is added, as in Go (one port can be both).
  const fromArrowheads = arrowheadsAt(rules, fromPort);
  const toArrowheads = arrowheadsAt(rules, toPort);
  fromArrowheads.add(e.sourceArrowhead);
  toArrowheads.add(e.targetArrowhead);
  rules.isRouted.add(e);
}

/**
 * The first part of Go's `routeEdgesWithResourceGuards`: every tree edge, routed from the tree
 * node that is its child (so the parent is known, and the node is not a root sentinel), and
 * every other node's self-loops. The edge from a tree's root to its root sentinel is routed
 * here only for a sentinel that has nothing but trees: the root may move relative to it.
 */
function routeByRule(g: Graph, ovg: OVG): RuleRoutes {
  const isTreeEdge = treeEdgeMap(g);
  addIsolatedTreeEdges(g, isTreeEdge);
  const rules: RuleRoutes = {
    existingRoutes: [],
    isRouted: new Set(),
    parentByAnnotation: new Map(),
    annotationCount: new Map(),
    existingPortArrowheads: new Map(),
  };
  for (const node of g.nodes) {
    const tree = g.nodeToTree.get(node);
    if (tree === undefined) {
      for (const routedEdge of routeLoops(node)) {
        rules.existingRoutes.push(makeLoopRoute(routedEdge, routedEdge.points, ovg));
        rules.isRouted.add(routedEdge);
      }
      continue;
    }
    if (tree.sentinelEdge === undefined || !isTreeEdge.has(tree.sentinelEdge)) continue;
    routeTreeEdge(tree, ovg, rules);
  }
  return rules;
}

/**
 * Go's tree fallback. A shared trunk cannot show several captions anchored at one port. When
 * every edge got a rule route and a parent has more than one caption (and ports enough to
 * give each its own), the complete tree drawing is kept as the fallback, and the branches
 * with competing captions are handed to the routers. Returns the fallback, or `undefined`.
 */
function splitTreeFallback(
  g: Graph,
  ovg: OVG,
  rules: RuleRoutes,
  ovgGuard: OVGBuildGuard
): Route[] | undefined {
  let competingAnnotations = false;
  // The loop deletes from the map: walk a copy.
  const counts = [...rules.annotationCount];
  for (const [parent, count] of counts) {
    ovgGuard.step();
    // Giving each caption its own port is impossible at this junction.
    if (count > (ovg.ports.get(parent)?.length ?? 0)) rules.annotationCount.delete(parent);
    else if (count > 1) competingAnnotations = true;
  }
  if (!competingAnnotations || rules.existingRoutes.length !== g.edges.length) return undefined;
  const treeFallback = rules.existingRoutes;
  rules.existingRoutes = [];
  for (const route of treeFallback) {
    ovgGuard.step();
    const parent = rules.parentByAnnotation.get(route.gEdge);
    const count = parent === undefined ? 0 : (rules.annotationCount.get(parent) ?? 0);
    if (count > 1) rules.isRouted.delete(route.gEdge);
    else rules.existingRoutes.push(route);
  }
  return treeFallback;
}

/** Go's flavors of a subgraph: one for a hierarchy, else three. */
export function routeFlavorsOf(g: Graph): RouteGenerationFlavor[] {
  if ((g.nodes[0] as Node).hierarchy !== undefined) return [TOP_DOWN_LEFT_RIGHT];
  return [SHORTEST_TO_LONGEST, LONGEST_TO_SHORTEST, DEFAULT_FLAVOR];
}

interface Routers {
  routers: OVGEdgeRouter[];
  /** The tree fallback's updates, prepared on the first flavor's budget. */
  fallback: SelectedRouteUpdate[] | undefined;
}

interface SearchInput {
  g: Graph;
  ovg: OVG;
  existingRoutes: Route[];
  unroutedEdges: Edge[];
  flavors: RouteGenerationFlavor[];
  searchWorkLimit: number;
  aggregate: OVGBuildGuard['aggregate'];
}

/**
 * Makes the flavor routers, which share the OVG's indexes. With a tree fallback, its updates
 * are prepared first: sentinel edges have one route for each parent and child, and loops
 * never trade routes, so their ends are prepared without reordering or changing any route the
 * workers use. A router that cannot be made within its budget is then left out.
 */
function makeRouters(input: SearchInput, treeFallback: Route[] | undefined): Routers {
  const routers: OVGEdgeRouter[] = [];
  const shared = newOVGRouterShared();
  let fallback: SelectedRouteUpdate[] | undefined;
  for (const [i, flavor] of input.flavors.entries()) {
    const work = new RouteSearchWorkGuard(flavor, input.searchWorkLimit, input.aggregate);
    if (i === 0 && treeFallback !== undefined) {
      fallback = prepareSelectedRoutes(input.g, treeFallback, undefined, work, false);
    }
    try {
      routers.push(
        newSharingOVGEdgeRouter(
          work,
          input.ovg,
          input.g,
          input.existingRoutes,
          input.unroutedEdges,
          shared
        )
      );
    } catch (error) {
      if (fallback !== undefined && error instanceof RouteSearchWorkLimitError) continue;
      throw error;
    }
  }
  return { routers, fallback };
}

/**
 * A caption check on a flavor's budget: its result, or `false` when the flavor's own search
 * budget ran out. The guard is finished before any other error is passed on, as in Go.
 */
function checkedOnBudget(work: RouteSearchWorkGuard, check: () => boolean): boolean | 'limit' {
  let result: boolean | 'limit' = 'limit';
  let failure: Error | undefined;
  try {
    result = check();
  } catch (error) {
    if (!isRoutingResult(error)) throw error;
    failure = error;
  }
  work.finish();
  if (failure !== undefined && !(failure instanceof RouteSearchWorkLimitError)) throw failure;
  return failure === undefined ? result : 'limit';
}

export interface Best {
  routes: Route[] | undefined;
  work: RouteSearchWorkGuard | undefined;
}

/**
 * Compares the responses in the flavors' fixed order: the shortest wins, the earlier on a tie.
 * With a tree fallback, a flavor whose changed ports would put a caption over a node is left
 * out of the comparison.
 */
export function shortestResponse(
  flavors: readonly RouteGenerationFlavor[],
  flavorToResponse: ReadonlyMap<RouteGenerationFlavor, GenerateRouteResponse>,
  annotations: TreeAnnotations | undefined
): Best {
  const best: Best = { routes: undefined, work: undefined };
  let leastDistance = Infinity;
  for (const flavor of flavors) {
    const response = flavorToResponse.get(flavor);
    if (
      response === undefined ||
      precisionCompare(response.distance, leastDistance, PRECISION) >= 0
    ) {
      continue;
    }
    if (annotations !== undefined) {
      const work = response.work as RouteSearchWorkGuard;
      const clear = checkedOnBudget(work, () =>
        treeCaptionsClearNodes(response.routes ?? [], annotations, work)
      );
      if (clear !== true) continue;
    }
    leastDistance = response.distance;
    best.routes = response.routes;
    best.work = response.work;
  }
  return best;
}

/**
 * The responses to choose from. With a fallback, a flavor that ran out of its own search
 * budget only abandons an optional trial; the stage's budget and any other failure stay for
 * the normal selection.
 */
function usableResponses(
  responses: readonly GenerateRouteResponse[],
  hasFallback: boolean
): Map<RouteGenerationFlavor, GenerateRouteResponse> {
  const kept = hasFallback
    ? responses.filter((response) => !(response.err instanceof RouteSearchWorkLimitError))
    : responses;
  if (kept.length === 0 && hasFallback) return new Map();
  return successfulRouteFlavorResponses(kept);
}

/**
 * The end of Go's `routeEdgesWithResourceGuards`: the best flavor's routes become the edges'
 * points; with a tree fallback, the fallback's do when no flavor is acceptable or the winner
 * cannot be finalized within its budget.
 */
function applyBest(
  g: Graph,
  best: Best,
  fallback: SelectedRouteUpdate[] | undefined,
  treeFallback: Route[] | undefined,
  annotations: TreeAnnotations
): void {
  if (best.work !== undefined && fallback !== undefined && annotations.parents.size === 2) {
    const work = best.work;
    const hide = checkedOnBudget(work, () =>
      obscuresOpposingTreeCaptions(treeFallback ?? [], best.routes ?? [], annotations, work)
    );
    if (hide !== false) best.work = undefined;
  }
  if (best.work !== undefined || fallback === undefined) {
    try {
      finalizeSelectedRoutes(g, best.routes, undefined, best.work, true);
      return;
    } catch (error) {
      if (fallback === undefined || !(error instanceof RouteSearchWorkLimitError)) throw error;
    }
  }
  applyRouteUpdates(fallback);
}

/**
 * Go's `routeEdgesWithResourceGuards`: builds the subgraph's OVG, routes its tree edges and
 * loops by rule and the rest by search, and sets the edges' points. `nearbyNodes` are nodes of
 * other subgraphs to route round. The stage's guard is the build guard's aggregate, which Go
 * finds in its context.
 */
export function routeEdgesWithResourceGuards(
  g: Graph,
  nearbyNodes: Node[],
  ovgGuard: OVGBuildGuard,
  searchWorkLimit: number
): OVG {
  const ovg = buildOVGFromGraphWithGuard(g, nearbyNodes, ovgGuard);
  // Route all tree edges first, then the remaining edges.
  const rules = routeByRule(g, ovg);
  const treeFallback = splitTreeFallback(g, ovg, rules, ovgGuard);
  const unroutedEdges = g.edges.filter((e) => !rules.isRouted.has(e));

  // Cached ahead of time.
  graphCrossingCost(g);
  graphTurnCost(g);
  graphNonCenterPortCost(g);

  const flavors = routeFlavorsOf(g);
  const { routers, fallback } = makeRouters(
    {
      g,
      ovg,
      existingRoutes: rules.existingRoutes,
      unroutedEdges,
      flavors,
      searchWorkLimit,
      aggregate: ovgGuard.aggregate,
    },
    treeFallback
  );
  const responses = generateRouteFlavorResponses(routers, true);
  // Every worker has returned normally; the routers do not search again.
  releaseRouterScratch(routers);

  const annotations: TreeAnnotations = {
    parents: rules.parentByAnnotation,
    counts: rules.annotationCount,
    nodes: g.nodes,
    nearby: nearbyNodes,
  };
  const flavorToResponse = usableResponses(responses, fallback !== undefined);
  const best = shortestResponse(
    flavors,
    flavorToResponse,
    fallback === undefined ? undefined : annotations
  );
  applyBest(g, best, fallback, treeFallback, annotations);
  return ovg;
}
