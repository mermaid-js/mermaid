// The stage-snapshot harness (#1466): a pipeline stage is checked alone, on what the Go oracle
// recorded around it. Load the state before the stage, run the stage, compare with the state
// after it. The snapshots are `generated/stages/<case>.json`; README.md beside the specs
// describes them.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEFAULT_PIPELINE_STAGES,
  newPipeline,
  resetForFullLayout,
  runStage,
} from '@mermaid-js/layout-tala/engine';
import type { Pipeline, PipelineStage } from '@mermaid-js/layout-tala/engine';
import { newRunContext } from '@mermaid-js/layout-tala/layoutgraph';
import type { RunContext } from '@mermaid-js/layout-tala/layoutgraph';
import { deserialize, parseLossless, serialize } from '../graphjson/index.ts';
import type { SerializedGraph } from '../graphjson/index.ts';

const GENERATED = join(import.meta.dirname, '..', 'generated');
const readJson = (path: string): unknown =>
  parseLossless(readFileSync(join(GENERATED, path), 'utf8'));

/** The index of the entry before the first stage: the graph after the pipeline's reset. */
export const INPUT = -1;

/** One entry of a stage file: the state after a stage, as the oracle recorded it. */
export interface StageRecord {
  readonly index: number;
  readonly name: string;
  /** Steps the pipeline's random stream has taken so far. */
  readonly randomDraws: number;
  /** Steps the hierarchy placement's stream has taken so far. */
  readonly hierarchyRandomDraws: number;
  readonly alignAxesNeeded: boolean;
  readonly forceReroute: boolean;
  readonly edgeRoutingComplete: boolean;
  /** The graph, or `null` when the stage left its JSON as it was. */
  readonly graph: SerializedGraph | null;
  /** On `EdgeRouting`: TALA's routing snapshots, one for each routed subgraph (#1474). */
  readonly ovg?: readonly unknown[];
}

/** One case with stage snapshots. */
export interface StageCase {
  readonly family: string;
  readonly name: string;
  readonly seed: bigint;
  /** The case's input file, relative to `generated/`. */
  readonly input: string;
  /** Entry `INPUT`, then one entry for each stage of `DEFAULT_PIPELINE_STAGES`. */
  readonly stages: readonly StageRecord[];
}

/** What a stage leaves behind that the oracle recorded, in a form two runs can be compared in. */
export interface StageState {
  readonly graph: SerializedGraph;
  readonly randomDraws: number;
  readonly hierarchyRandomDraws: number;
  readonly alignAxesNeeded: boolean;
  readonly forceReroute: boolean;
  readonly edgeRoutingComplete: boolean;
}

/** The cases that have stage snapshots, as `family/name`. */
export function stageCaseIds(): readonly string[] {
  return (readJson('manifest.json') as { stageCases: readonly string[] }).stageCases;
}

/** Loads the stage snapshots of `id` (`layout/clusters`, or just `clusters`). */
export function loadStageCase(id: string): StageCase {
  const name = id.split('/').at(-1) ?? id;
  const document = readJson(`stages/${name}.json`) as Omit<StageCase, 'seed'> & { seed: string };
  return { ...document, seed: BigInt(document.seed) };
}

const record = (c: StageCase, index: number): StageRecord => {
  const found = c.stages.find((stage) => stage.index === index);
  if (found === undefined) throw new RangeError(`${c.name} has no stage ${index}`);
  return found;
};

/** The graph JSON after stage `index`: the last one recorded at or before it. */
function graphAfter(c: StageCase, index: number): SerializedGraph {
  for (let i = index; i >= INPUT; i--) {
    const { graph } = record(c, i);
    if (graph !== null) return graph;
  }
  throw new RangeError(`${c.name} has no graph at or before stage ${index}`);
}

/** The state the oracle recorded after stage `index` (`INPUT` for the reset). */
export function expectedAfter(c: StageCase, index: number): StageState {
  const r = record(c, index);
  return {
    graph: graphAfter(c, index),
    randomDraws: r.randomDraws,
    hierarchyRandomDraws: r.hierarchyRandomDraws,
    alignAxesNeeded: r.alignAxesNeeded,
    forceReroute: r.forceReroute,
    edgeRoutingComplete: r.edgeRoutingComplete,
  };
}

/** The state of a pipeline now, in the oracle's terms. */
export function stateOf(pipeline: Pipeline): StageState {
  return {
    graph: serialize(pipeline.graph),
    randomDraws: pipeline.random.draws,
    hierarchyRandomDraws: pipeline.hierarchyPlacement.random.draws,
    alignAxesNeeded: pipeline.alignAxesNeeded,
    forceReroute: pipeline.forceReroute,
    edgeRoutingComplete: pipeline.edgeRoutingComplete,
  };
}

/**
 * A pipeline in the state stage `index` found it in: the graph after the stage before, both
 * random streams at the place they had reached, and the pipeline's flags.
 *
 * It holds what the oracle recorded. Graph JSON does not hold all of a graph's state (herd
 * assignments, placement costs, what a hierarchy placement keeps between stages). A stage that
 * needs such state from an earlier stage runs that stage first, on this pipeline.
 */
export function pipelineBefore(c: StageCase, index: number): Pipeline {
  const before = expectedAfter(c, index - 1);
  const pipeline = newPipeline(deserialize(before.graph), c.seed);
  pipeline.random.discard(before.randomDraws);
  pipeline.hierarchyPlacement.random.discard(before.hierarchyRandomDraws);
  pipeline.alignAxesNeeded = before.alignAxesNeeded;
  pipeline.forceReroute = before.forceReroute;
  pipeline.edgeRoutingComplete = before.edgeRoutingComplete;
  return pipeline;
}

/** The pipeline of the case's input file after the reset every layout starts with. */
export function pipelineAtInput(c: StageCase): Pipeline {
  const pipeline = newPipeline(deserialize(readJson(c.input) as SerializedGraph), c.seed);
  resetForFullLayout(pipeline);
  return pipeline;
}

/** The result of one stage run on the oracle's state, beside what the oracle recorded. */
export interface StageRun {
  readonly actual: StageState;
  readonly expected: StageState;
  readonly pipeline: Pipeline;
}

/**
 * Runs stage `index` of `c` alone and returns what it left beside what the oracle recorded:
 * `expect(run.actual).toStrictEqual(run.expected)`. `stage` is the pipeline's own stage at
 * that index unless one is given; `ctx` is a new run's unless one is given.
 */
export function runStageCase(
  c: StageCase,
  index: number,
  stage: PipelineStage | undefined = DEFAULT_PIPELINE_STAGES[index],
  ctx: RunContext = newRunContext('AutolayoutTransactions')
): StageRun {
  if (stage === undefined) throw new RangeError(`the pipeline has no stage ${index}`);
  if (stage.name !== record(c, index).name) {
    throw new RangeError(`stage ${index} is ${record(c, index).name}, not ${stage.name}`);
  }
  const pipeline = pipelineBefore(c, index);
  runStage(pipeline, stage, ctx);
  return { actual: stateOf(pipeline), expected: expectedAfter(c, index), pipeline };
}
