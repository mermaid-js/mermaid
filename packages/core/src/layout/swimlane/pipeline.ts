// Ported from v12 `swimlanes/pipeline.ts` at upstream `c9b12739f` (D532). Changed: the result
// also carries the automatic lane order, when one was computed.
import type { Graph, Layering, OrderedLayers, Coordinates, Edge } from './helpers.ts';
import { normalizeGraph } from './phase0.helpers.ts';
import { removeCycles_DFS } from './phase1.cycles.ts';

import { assignLayers_Fixed } from './phase2.fixed.ts';
import { assignLayers_Gravity } from './phase2.gravity.ts';
import { assignLayers_LaneAwareCompact } from './phase2.laneAwareCompact.ts';
import { makeProperLayering } from './phase2.dummies.ts';
import { LimitError, MAX_STEPS } from '../../limits/index.ts';
import { orderLayers, SWEEP_PAIRS } from './phase3.ordering.ts';
import { assignCoordinates } from './phase4.coordinates.ts';
import { LAYERING } from './config.ts';
import { AUTOMATIC_LANE_ORDERING_RESTARTS, optimizeTopLaneOrder } from './laneOrdering.ts';

export interface LayoutOptions {
  maxLayoutWork?: number;
  // Layering
  compactSingleInput?: boolean; // default true for compact swimlanes
  ignoreCrossLaneEdges?: boolean;
  optimizeRanksByCrossings?: boolean;
  automaticLaneOrdering?: boolean;
  // Coordinates
  layerGap?: number;
  nodeGap?: number;
  laneGap?: number; // between the nodes of neighbouring lanes (TB and BT)
  // Direction (for proper spacing calculation)
  direction?: 'TB' | 'LR' | 'BT' | 'RL';
  /** Each node's layer, given by the caller (#1426 prototype): replaces phase 2's layering. */
  fixedRanks?: Readonly<Record<string, number>>;
}

export interface LayoutResult {
  acyclic: Graph;
  reversed: Edge[];
  layering: Layering;
  ordered: OrderedLayers;
  coordinates: Coordinates;
  /** The automatic lane order (`automaticLaneOrdering`), else undefined: source order. */
  laneOrder?: string[];
}

/** Phase 2: the caller's layers when it gives them, else v12's lane-aware or gravity layering. */
function assignLayers(gAcyclic: Graph, opts?: LayoutOptions): Layering {
  if (opts?.fixedRanks) return assignLayers_Fixed(gAcyclic, opts.fixedRanks);
  const compactSingleInput = opts?.compactSingleInput ?? LAYERING.DEFAULT_COMPACT_SINGLE_INPUT;
  return (opts?.ignoreCrossLaneEdges ?? true)
    ? assignLayers_LaneAwareCompact(gAcyclic, {
        compactSingleInput,
        ignoreCrossLaneEdges: true,
        direction: opts?.direction,
      })
    : assignLayers_Gravity(gAcyclic, {
        compactSingleInput,
        ignoreCrossLaneEdges: false,
        optimizeRanksByCrossings: opts?.optimizeRanksByCrossings ?? true,
      });
}

/**
 * Reserve routing candidates before cycle removal, then charge the exact number of
 * intermediate ranks crossed before allocating any dummy nodes (D532, D542, #9259).
 * A route can encounter every obstacle and each other route. Use the directed pairs
 * as a deterministic estimate, independent of geometry and machine speed.
 */
function checkWork(g: Graph, max: number, layering?: Layering): void {
  // Ranking omits loops and label nodes. Routing sees both, but never the virtual
  // edges to and from a label. Count the original routes on the complete layout.
  let edges = 0;
  for (const edge of g.layout.edges) {
    if (!edge.isLayoutOnly) edges++;
  }
  let work = edges * (g.layout.nodes.length + edges - 1);
  if (layering) {
    const { rankOf } = layering;
    for (const { src, dst } of g.edges) {
      const span = (rankOf[dst] ?? 0) - (rankOf[src] ?? 0);
      work += Math.max(0, span - 1) * 2 * SWEEP_PAIRS;
    }
  }
  if (work > max) {
    throw new LimitError(
      'maxLayoutWork',
      max,
      work,
      `Swimlane layout needs an estimated ${work} routing candidates and ordering steps, exceeding maxLayoutWork (${max}).`
    );
  }
}

export function sugiyamaLayout(g: Graph, opts?: LayoutOptions): LayoutResult {
  const g0 = normalizeGraph(g);
  const max = opts?.maxLayoutWork ?? MAX_STEPS;
  checkWork(g0, max);
  const laneOrder = opts?.automaticLaneOrdering
    ? optimizeTopLaneOrder(g0, { restarts: AUTOMATIC_LANE_ORDERING_RESTARTS })
    : undefined;

  // Phase 1: cycle removal
  const cycleRes = removeCycles_DFS(g0);
  const gAcyclic = cycleRes.acyclic;

  // Phase 2: layering
  const layering = assignLayers(gAcyclic, opts);
  checkWork(gAcyclic, max, layering);
  const { layering: properLayering, graphWithDummies } = makeProperLayering(layering, gAcyclic);
  // Phase 3: ordering
  const ordered = orderLayers(properLayering, graphWithDummies, { laneOrder });

  // Phase 4: coordinates
  const coordinates = assignCoordinates(ordered, graphWithDummies, {
    layerGap: opts?.layerGap,
    nodeGap: opts?.nodeGap,
    laneGap: opts?.laneGap,
    direction: opts?.direction,
    laneOrder,
  });

  return {
    acyclic: gAcyclic,
    reversed: cycleRes.reversed,
    layering: properLayering,
    ordered,
    coordinates,
    laneOrder,
  };
}
