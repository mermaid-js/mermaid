// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52): `Layout`,
// `LayoutOptions` and `runLayout`.
//
// Go's stage timing and routing snapshots (`pipelineInstrumentation`) are developer tooling and
// are not ported.

import { clone } from '../layoutgraph/clone.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { validate as validateTopology } from '../layoutgraph/topology-preflight.ts';
import { enableSeparateCorners } from '../loops/loops.ts';
import { reservePortLengths } from '../placement/stages.ts';
import { newPipeline, runAllStages } from './pipeline.ts';
import type { Pipeline, PipelineStage } from './pipeline.ts';
import { DEFAULT_PIPELINE_STAGES } from './stages.ts';

/** Go's `engine.LayoutOptions`: what one layout attempt is run with. */
export interface LayoutOptions {
  /** The seed of the attempt's random streams, an int64. */
  readonly seed: bigint | number;
  /**
   * Go's `PortLengths`: the room each named node's ports need on its free side
   * (`placement.ReservePortLengths`), which the selected seed's placement-axes trial sets.
   */
  readonly portLengths?: ReadonlyMap<EntityId, number>;
  readonly compactHierarchySpacing?: boolean;
  /**
   * Go's `LoopClearance`: loops take separate corners (`loops.EnableSeparateCorners`) and the
   * hierarchy placement moves ranks apart for them (`clearLoopRanks`).
   */
  readonly loopClearance?: boolean;
  /**
   * The stages to run. Only tests give their own; Go's tests set `pipeline.stages`.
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
  if (options.portLengths !== undefined && options.portLengths.size > 0) {
    reservePortLengths(graph, options.portLengths);
  }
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
 * Go's `runLayout`, the run: every stage on the pipeline's graph, which it changes in place.
 * Every stage of the default pipeline is ported, and a render runs them all (D775, D782,
 * D786). `options.stages` is a test's own list.
 */
export function runPipeline(ctx: RunContext, pipeline: Pipeline, options: LayoutOptions): void {
  runAllStages(pipeline, options.stages ?? DEFAULT_PIPELINE_STAGES, ctx);
}

/**
 * Go's `runLayout`: one attempt on `graph`, which it changes in place. With `validate`, the
 * topology preflight runs first (`layoutgraph.Validate`), as it does for a graph that did not
 * come through `layout`, whose clone has checked it. Returns the pipeline, or `undefined` for
 * a graph with no nodes.
 */
export function runLayout(
  ctx: RunContext,
  graph: Graph,
  options: LayoutOptions,
  validate: boolean,
  skipDirectedSplitJoins = false
): Pipeline | undefined {
  if (validate) validateTopology('Autolayout', graph);
  const pipeline = preparePipeline(graph, options, skipDirectedSplitJoins);
  if (pipeline !== undefined) runPipeline(ctx, pipeline, options);
  return pipeline;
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
    const workspace = clone(graph, ctx.renderBudget);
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
