// Ported from d2 d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52): the
// pipeline record, `newPipeline`, `resetFullLayoutRouteState` and `runAllStages`. The stage
// table is in stages.ts, one stage per file in stages/. Go's stage timing and routing
// snapshots (`stageDurations`, `storeSnapshots`, `snapshots`) are developer tooling and are
// not ported; the conformance harness records what it needs around `runStage`.

import { GoRand } from '../go-rand/index.ts';
import { resetClusters } from '../grouping/lifecycle.ts';
import { InvariantError } from '../invariant/errors.ts';
import { isUnlocked, UNSET } from '../label/position.ts';
import { boundingBox } from '../layoutgraph/bounds.ts';
import { resetPlacementCosts } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { MAX_GRAPH_SIZE } from '../limits/work.ts';

/** The stage names of Go's `defaultPipelineStages`. Three of them run more than once. */
export type StageName =
  | 'Prescale'
  | 'PreprocessSequences'
  | 'Preprocess'
  | 'PreprocessTrees'
  | 'PreprocessHierarchies'
  | 'PreprocessClusters'
  | 'PreprocessHubs'
  | 'NodePlacement'
  | 'SwapStuff'
  | 'Transpose'
  | 'AlignAxes'
  | 'GapNormalization'
  | 'OptimizeClusters'
  | 'BalanceSymmetry'
  | 'Equidistance'
  | 'BinPack'
  | 'CleanupStuff'
  | 'Rescale'
  | 'EdgeRouting'
  | 'Crosshatch'
  | 'Dejitter'
  | 'SimplifyEdgeRoutes'
  | 'SwapEdgePorts'
  | 'StraightEdgesFallback'
  | 'BalanceEdgeSegments'
  | 'FixClusterEdgeBranching'
  | 'TraceEdgesToShapeBorder'
  | 'ReorderDuplicates'
  | 'PlaceLabels'
  | 'NudgeEdgeChannels'
  | 'ShortcutEdgeRoutes'
  | 'Normalize';

/** Go's stage method: `func (p *pipeline) …(ctx context.Context) error`. It throws on error. */
export type StageRun = (pipeline: Pipeline, ctx: RunContext) => void;

/** Go's `pipelineStage`. A stage that is not ported yet has no `run`. */
export interface PipelineStage {
  readonly name: StageName;
  readonly run: StageRun | undefined;
}

/**
 * Go's `hierarchy.Placement`, as far as the pipeline sets it. #1468 moves this record to
 * `hierarchy/` and adds what placement keeps.
 */
export interface HierarchyPlacement {
  /** A stream of its own, from the layout seed. Ranking does not draw from `Pipeline.random`. */
  random: GoRand;
  clearLoopRanks: boolean;
  compactSpacing: boolean;
}

/** Go's `hierarchy.Discovery`, as far as the pipeline reads and sets it (#1468). */
export interface HierarchyDiscovery {
  skipDirectedSplitJoins: boolean;
  usedDirectedSplitJoin: boolean;
}

/** Go's `pipeline`: the state of one layout attempt on one graph. */
export interface Pipeline {
  graph: Graph;
  seed: bigint | number;
  /** Go's `pipeline.random`: the stream the grouping stages draw from. */
  random: GoRand;
  hierarchyPlacement: HierarchyPlacement;
  hierarchyDiscovery: HierarchyDiscovery;
  /** Set when the run stopped on its size and may be tried again without split joins. */
  retrySplitJoin: boolean;
  /** Set by `Dejitter`, read by the second `EdgeRouting`. */
  forceReroute: boolean;
  /** Set by `EdgeRouting`. */
  edgeRoutingComplete: boolean;
  /** Set by the placement stages, read and cleared by `AlignAxes`. */
  alignAxesNeeded: boolean;
}

/** Go's `newPipeline`. Both random streams start from the seed. */
export function newPipeline(graph: Graph, seed: bigint | number): Pipeline {
  return {
    graph,
    seed,
    random: new GoRand(seed),
    hierarchyPlacement: {
      random: new GoRand(seed),
      clearLoopRanks: false,
      compactSpacing: false,
    },
    hierarchyDiscovery: { skipDirectedSplitJoins: false, usedDirectedSplitJoin: false },
    retrySplitJoin: false,
    forceReroute: false,
    edgeRoutingComplete: false,
    alignAxesNeeded: true,
  };
}

/**
 * Go's `(*pipeline).resetFullLayoutRouteState`: a full layout owns the routes, so a route the
 * graph came in with goes, with the label positions and costs that came from it. A label
 * position the caller fixed stays.
 */
export function resetFullLayoutRouteState(pipeline: Pipeline): void {
  for (const edge of pipeline.graph.edges) {
    edge.points = [];
    if (edge.label?.positionFixed !== true) {
      edge.labelPercentage = 0;
      if (edge.label !== undefined && isUnlocked(edge.label.position)) {
        edge.label.position = UNSET;
      }
    }
    edge.isCurve = false;
  }
  resetPlacementCosts(pipeline.graph);
}

/** What Go's `runAllStages` does before its first stage. */
export function resetForFullLayout(pipeline: Pipeline): void {
  resetClusters(pipeline.graph);
  resetFullLayoutRouteState(pipeline);
}

/**
 * Runs one stage and then checks the graph's size, as the body of Go's `runAllStages` loop
 * does. A stage that is not ported passes through: the graph is left as it is.
 */
export function runStage(pipeline: Pipeline, stage: PipelineStage, ctx: RunContext): void {
  stage.run?.(pipeline, ctx);
  // Only checked once the nodes have been placed.
  const bounds = boundingBox(pipeline.graph);
  if (bounds === undefined) return;
  const width = bounds.br.x - bounds.tl.x;
  const height = bounds.br.y - bounds.tl.y;
  if (width > MAX_GRAPH_SIZE || height > MAX_GRAPH_SIZE) {
    pipeline.retrySplitJoin = pipeline.hierarchyDiscovery.usedDirectedSplitJoin;
    throw new InvariantError(
      `Dimensions w:${width}, h:${height} reached after stage ${stage.name}`
    );
  }
}

/**
 * Go's `(*pipeline).runAllStages`: the reset, then every stage of `stages` in order. `ctx`
 * holds the run's transaction work guard, which Go's version puts in its context.
 */
export function runAllStages(
  pipeline: Pipeline,
  stages: readonly PipelineStage[],
  ctx: RunContext
): void {
  resetForFullLayout(pipeline);
  for (const stage of stages) runStage(pipeline, stage, ctx);
}
