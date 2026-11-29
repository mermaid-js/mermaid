// Ported from d2 d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52): `Layout`,
// `LayoutOptions` and `runLayout`.
//
// Left out until a stage needs it: `PortLengths` (`placement.ReservePortLengths`), which only
// D2's adapter sets, and the validation `runLayout` can do first (`layoutgraph.Validate`,
// with the preflight, #1479). `LoopClearance` is in since #1497, for the oracle's cases.

import { clone } from '../layoutgraph/clone.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { enableSeparateCorners } from '../loops/loops.ts';
import { newPipeline, runAllStages } from './pipeline.ts';
import type { Pipeline, PipelineStage } from './pipeline.ts';
import { completeSkeleton } from './skeleton.ts';
import { DEFAULT_PIPELINE_STAGES, isFullyPorted } from './stages.ts';

/** Go's `engine.LayoutOptions`: what one layout attempt is run with. */
export interface LayoutOptions {
  /** The seed of the attempt's random streams, an int64. */
  readonly seed: bigint | number;
  readonly compactHierarchySpacing?: boolean;
  /**
   * Go's `LoopClearance`: loops take separate corners (`loops.EnableSeparateCorners`) and the
   * hierarchy placement moves ranks apart for them (`clearLoopRanks`).
   */
  readonly loopClearance?: boolean;
  /**
   * The stages to run. Only tests give their own; Go's tests set `pipeline.stages`. They run
   * only when every one of them is ported.
   */
  readonly stages?: readonly PipelineStage[];
}

/**
 * Go's `runLayout`, up to the run itself: the pipeline of one attempt on `graph`. A graph with
 * no nodes has none and is left as it is.
 */
export function preparePipeline(
  graph: Graph,
  options: LayoutOptions,
  skipDirectedSplitJoins = false
): Pipeline | undefined {
  if (graph.nodes.length === 0) return undefined;
  const pipeline = newPipeline(graph, options.seed);
  if (options.loopClearance === true) {
    enableSeparateCorners(graph);
    pipeline.hierarchyPlacement.clearLoopRanks = true;
  }
  pipeline.hierarchyPlacement.compactSpacing = options.compactHierarchySpacing === true;
  pipeline.hierarchyDiscovery.skipDirectedSplitJoins = skipDirectedSplitJoins;
  return pipeline;
}

/**
 * Whether a render runs TALA's own pipeline (D775, D782). Every stage is ported since #1467, but
 * the live path switches once, at #1479, with the topology preflight, the result validation and
 * the quality score that make a seed's result safe to draw; #1479 turns this on and deletes the
 * stand-in. Until then the default pipeline is checked by the conformance harness only.
 */
export const LIVE_PIPELINE = false;

/**
 * Go's `runLayout`, the run: every stage on the pipeline's graph, which it changes in place.
 *
 * Until the live path switches (`LIVE_PIPELINE`), the default pipeline runs no stage here: the
 * stand-in alone gives each node a place and each edge a route (D775, D782). A list of stages
 * given in `options.stages` runs when every one of them is ported. A ported stage can leave the
 * graph in a state only a later stage undoes (`PreprocessTrees` takes nodes out of the graph
 * and `NodePlacement` puts them back), so running some stages and then the stand-in would draw
 * a broken diagram.
 */
export function runPipeline(ctx: RunContext, pipeline: Pipeline, options: LayoutOptions): void {
  const stages = options.stages ?? DEFAULT_PIPELINE_STAGES;
  const live = options.stages !== undefined || LIVE_PIPELINE;
  if (live && isFullyPorted(stages)) runAllStages(pipeline, stages, ctx);
  else completeSkeleton(ctx, pipeline.graph);
}

/**
 * Go's `engine.Layout`: one complete layout of `graph` for one seed, in a new graph. The input
 * is not changed, so the caller can use it for the next seed.
 *
 * The attempt works on one direct `clone` of the input. Only when a run stops because the
 * drawing grew past `MAX_GRAPH_SIZE` after a directed split join, TALA tries the same seed
 * once more without split joins, on a second clone.
 */
export function layout(ctx: RunContext, graph: Graph, options: LayoutOptions): Graph {
  let skipDirectedSplitJoins = false;
  for (;;) {
    const workspace = clone(graph);
    const pipeline = preparePipeline(workspace, options, skipDirectedSplitJoins);
    if (pipeline === undefined) return workspace;
    try {
      runPipeline(ctx, pipeline, options);
      return workspace;
    } catch (error) {
      const retry =
        pipeline.retrySplitJoin &&
        !skipDirectedSplitJoins &&
        options.compactHierarchySpacing !== true;
      if (!retry) throw error;
      skipDirectedSplitJoins = true;
    }
  }
}
