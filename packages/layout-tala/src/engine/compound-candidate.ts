// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/compound_candidate.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/engine/compound_candidate.go (d2 411e9ce52):
// `CompoundCandidate`, `compoundCrossAxisDetours` and `reroutePlaced`, the one rigid-container
// placement trial the selected drawing gets after seed selection. Go's context checks are
// cancellation, which the port does not have.

import { isHorizontal } from '../geo/orientation-methods.ts';
import type { Point } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { placeCompound } from '../hierarchy/compound.ts';
import { boundingBox } from '../layoutgraph/bounds.ts';
import { clone } from '../layoutgraph/clone.ts';
import { direction } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { graphHasFixedNode } from '../layoutgraph/node-fit-placement.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { MAX_GRAPH_SIZE } from '../limits/work.ts';
import { placementNormalize } from '../placement/stages.ts';
import { newPipeline, resetFullLayoutRouteState } from './pipeline.ts';
import type { StageRun } from './pipeline.ts';
import { balanceEdgeSegments } from './stages/balance-edge-segments.ts';
import { edgeRouting } from './stages/edge-routing.ts';
import { fixClusterEdgeBranching } from './stages/fix-cluster-edge-branching.ts';
import { placeLabels } from './stages/place-labels.ts';
import { reorderDuplicates } from './stages/reorder-duplicates.ts';
import { simplifyEdgeRoutes } from './stages/simplify-edge-routes.ts';
import { straightEdgesFallback } from './stages/straight-edges-fallback.ts';
import { swapEdgePorts } from './stages/swap-edge-ports.ts';
import { traceEdgesToShapeBorder } from './stages/trace-edges-to-shape-border.ts';

/** Whether the drawing is small enough, and has the containers, for a compound trial. */
function admitsCompoundTrial(graph: Graph): boolean {
  const top = graph.containers.get(undefined) ?? [];
  if (graph.nodes.length > 128 || graph.edges.length > 256 || top.length < 3 || top.length > 64) {
    return false;
  }
  return top.some((node) => node.isContainer) && !graphHasFixedNode(graph);
}

/**
 * Go's `CompoundCandidate`: gives the selected drawing at most one rigid-container placement
 * trial, and never another full seed pipeline. It returns `graph` itself when it has no
 * proposal. The caller validates the proposal and compares it with the ordinary result.
 */
export function compoundCandidate(ctx: RunContext, graph: Graph): Graph {
  if (!admitsCompoundTrial(graph)) return graph;
  const candidate = clone(graph);
  // A proposal made after selection, so it does not depend on the order the seeds finished
  // in: its stream is seeded with 0, not with a seed of the layout.
  if (!placeCompound(ctx, candidate, new GoRand(0))) return graph;
  // An outer-flow refinement: no routing trial when its blocks make more external connections
  // cross between disjoint lanes. This admits a proposal; routing and labels still decide
  // whether it is kept.
  if (compoundCrossAxisDetours(candidate) > compoundCrossAxisDetours(graph)) return graph;
  reroutePlaced(ctx, candidate);
  const bounds = boundingBox(candidate);
  if (
    bounds !== undefined &&
    (bounds.br.x - bounds.tl.x > MAX_GRAPH_SIZE || bounds.br.y - bounds.tl.y > MAX_GRAPH_SIZE)
  ) {
    return graph;
  }
  return candidate;
}

/**
 * Go's `compoundCrossAxisDetours`: the external connections whose outer blocks have disjoint
 * projections across the flow, so that no lane along the flow joins them. Ends inside one
 * block do not count: the proposal does not change their arrangement.
 */
export function compoundCrossAxisDetours(g: Graph): number {
  const rootOf = new Map<Node, Node>();
  for (const n of g.nodes) {
    let root = n;
    while (root.container !== undefined) root = root.container;
    rootOf.set(n, root);
  }
  const horizontal = isHorizontal(direction(g, undefined));
  let detours = 0;
  for (const edge of g.edges) {
    const from = rootOf.get(edge.from) as Node;
    const to = rootOf.get(edge.to) as Node;
    if (from === to) continue;
    const a = from.topLeft as Point;
    const b = to.topLeft as Point;
    if (horizontal) {
      if (a.y + from.height < b.y || b.y + to.height < a.y) detours++;
    } else if (a.x + from.width < b.x || b.x + to.width < a.x) {
      detours++;
    }
  }
  return detours;
}

/** The stages `reroutePlaced` runs, in Go's order. */
const REROUTE_STAGES: readonly StageRun[] = [
  edgeRouting,
  simplifyEdgeRoutes,
  swapEdgePorts,
  straightEdgesFallback,
  balanceEdgeSegments,
  fixClusterEdgeBranching,
  traceEdgesToShapeBorder,
  reorderDuplicates,
  placeLabels,
];

/**
 * Go's `reroutePlaced`: routing and label cleanup on placed nodes, with no regrouping, no
 * rescale and no other seed attempt.
 */
export function reroutePlaced(ctx: RunContext, g: Graph): void {
  const pipeline = newPipeline(g, 0);
  resetFullLayoutRouteState(pipeline);
  for (const stage of REROUTE_STAGES) stage(pipeline, ctx);
  // Authored fixed origins have already had the prescale padding removed.
  if (!graphHasFixedNode(g)) placementNormalize(g);
}
