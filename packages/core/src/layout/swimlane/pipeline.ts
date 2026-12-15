// Ported from v12 `swimlanes/pipeline.ts` at upstream `c9b12739f` (D532). Changed: the result
// also carries the automatic lane order, when one was computed.
import type { Graph, Layering, OrderedLayers, Coordinates, Edge } from './helpers.ts';
import { normalizeGraph } from './phase0.helpers.ts';
import { removeCycles_DFS } from './phase1.cycles.ts';

import { assignLayers_Fixed } from './phase2.fixed.ts';
import { assignLayers_Gravity } from './phase2.gravity.ts';
import { assignLayers_LaneAwareCompact } from './phase2.laneAwareCompact.ts';
import { makeProperLayering } from './phase2.dummies.ts';
import { orderLayers } from './phase3.ordering.ts';
import { assignCoordinates } from './phase4.coordinates.ts';
import { LAYERING } from './config.ts';
import { AUTOMATIC_LANE_ORDERING_RESTARTS, optimizeTopLaneOrder } from './laneOrdering.ts';

export interface LayoutOptions {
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

export function sugiyamaLayout(g: Graph, opts?: LayoutOptions): LayoutResult {
  const g0 = normalizeGraph(g);
  const laneOrder = opts?.automaticLaneOrdering
    ? optimizeTopLaneOrder(g0, { restarts: AUTOMATIC_LANE_ORDERING_RESTARTS })
    : undefined;

  // Phase 1: cycle removal
  const cycleRes = removeCycles_DFS(g0);
  const gAcyclic = cycleRes.acyclic;

  // Phase 2: layering
  const layering = assignLayers(gAcyclic, opts);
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
