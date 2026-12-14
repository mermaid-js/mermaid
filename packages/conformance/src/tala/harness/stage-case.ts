// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// The stage-snapshot harness (#1466): a pipeline stage is checked alone, on what the Go oracle
// recorded around it. Load the state before the stage, run the stage, compare with the state
// after it. The snapshots are `generated/stages/<case>.json`; README.md beside the specs
// describes them.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  DEFAULT_PIPELINE_STAGES,
  preparePipeline,
  resetForFullLayout,
  runStage,
} from '@mermaid-js/layout-tala/engine';
import type { Pipeline, PipelineStage, StageName } from '@mermaid-js/layout-tala/engine';
import { newRunContext } from '@mermaid-js/layout-tala/layoutgraph';
import type {
  EntityId,
  Graph,
  HerdAssignment,
  Node,
  RunContext,
} from '@mermaid-js/layout-tala/layoutgraph';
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

/**
 * The engine options a case was run with (the authored cases, #1497): Go's
 * `CompactHierarchySpacing` and `LoopClearance`. A case without them ran with neither.
 */
export interface StageCaseOptions {
  readonly compactSpacing: boolean;
  readonly loopClearance: boolean;
}

/** One case with stage snapshots. */
export interface StageCase {
  readonly family: string;
  readonly name: string;
  readonly seed: bigint;
  /** The case's input file, relative to `generated/`. */
  readonly input: string;
  readonly options?: StageCaseOptions;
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

/** Whether the case keeps the entry of stage `index`. */
function hasEntry(c: StageCase, index: number): boolean {
  return c.stages.some((stage) => stage.index === index);
}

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
 * A new pipeline on `graph`, with the options the case was run with, as `runLayout` makes it.
 * Go sets the loop-clearance flag once, on the input; graph JSON does not hold it, so it is set
 * again on the graph of every stage's state. A loop host whose loop is not in that graph (a node
 * `PreprocessTrees` took out, an edge grouping redirected) would lose it; no case does.
 */
function pipelineFor(c: StageCase, graph: Graph): Pipeline {
  const pipeline = preparePipeline(graph, {
    seed: c.seed,
    compactHierarchySpacing: c.options?.compactSpacing === true,
    loopClearance: c.options?.loopClearance === true,
  });
  if (pipeline === undefined) throw new RangeError(`${c.name} has no nodes`);
  return pipeline;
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
  const pipeline = pipelineFor(c, deserialize(before.graph));
  pipeline.random.discard(before.randomDraws);
  pipeline.hierarchyPlacement.random.discard(before.hierarchyRandomDraws);
  pipeline.alignAxesNeeded = before.alignAxesNeeded;
  pipeline.forceReroute = before.forceReroute;
  pipeline.edgeRoutingComplete = before.edgeRoutingComplete;
  return pipeline;
}

/** The pipeline of the case's input file after the reset every layout starts with. */
export function pipelineAtInput(c: StageCase): Pipeline {
  const pipeline = pipelineFor(c, deserialize(readJson(c.input) as SerializedGraph));
  resetForFullLayout(pipeline);
  return pipeline;
}

/** Whether the oracle's stage `index` changed anything it records: graph, offsets or flags. */
export function goChanged(c: StageCase, index: number): boolean {
  const before = expectedAfter(c, index - 1);
  const after = expectedAfter(c, index);
  return (
    record(c, index).graph !== null ||
    before.randomDraws !== after.randomDraws ||
    before.hierarchyRandomDraws !== after.hierarchyRandomDraws ||
    before.alignAxesNeeded !== after.alignAxesNeeded ||
    before.forceReroute !== after.forceReroute ||
    before.edgeRoutingComplete !== after.edgeRoutingComplete
  );
}

/** The file name of a stage in `engine/stages/` and in `harness/preludes/`: `BinPack` is `bin-pack`. */
export function stageFileName(name: StageName): string {
  return name.replaceAll(/(?<=[a-z])(?=[A-Z])/g, '-').toLowerCase();
}

/** The first place of the stage `name` in the pipeline. */
export function firstIndexOf(name: StageName): number {
  return DEFAULT_PIPELINE_STAGES.findIndex((stage) => stage.name === name);
}

/** Every node of a graph: its own, and the vessels and members of its clusters and sequences. */
function everyNode(graph: Graph): Map<EntityId, Node> {
  const nodes = new Map<EntityId, Node>();
  for (const node of graph.nodes) nodes.set(node.id, node);
  for (const group of [...graph.clusters.values(), ...graph.sequences.values()]) {
    for (const node of [group.vessel, ...group.nodes]) nodes.set(node.id, node);
  }
  return nodes;
}

/**
 * Copies the herd assignments of `from`'s nodes to the nodes of `to` with the same ids. An
 * assignment that several nodes share stays shared, and its paired nodes are `to`'s.
 */
function carryHerds(from: Map<EntityId, Node>, to: Map<EntityId, Node>): void {
  const copies = new Map<HerdAssignment, HerdAssignment>();
  const mapped = (nodes: Set<Node>): Set<Node> =>
    new Set([...nodes].map((node) => to.get(node.id)).filter((node) => node !== undefined));
  for (const source of from.values()) {
    const target = to.get(source.id);
    if (target === undefined) continue;
    const assignment = source.herdAssignment;
    if (assignment === undefined) {
      target.herdAssignment = undefined;
      continue;
    }
    let copy = copies.get(assignment);
    if (copy === undefined) {
      copy = {
        oppositeSidePaired: mapped(assignment.oppositeSidePaired),
        sameSidePaired: mapped(assignment.sameSidePaired),
        orientation: assignment.orientation,
        val: assignment.val,
      };
      copies.set(assignment, copy);
    }
    target.herdAssignment = copy;
  }
}

/**
 * Copies the state graph JSON does not hold from the nodes and edges of `from` to those of `to`
 * with the same id: a node's margin, padding and loop offsets, whether a label or icon position
 * was fixed by the caller (what `Preprocess` leaves), and its herd assignment (what
 * `NodePlacement` leaves). No snapshot shows any of it.
 */
export function carryHiddenState(from: Graph, to: Graph): void {
  const targets = everyNode(to);
  const sources = everyNode(from);
  carryHerds(sources, targets);
  for (const source of sources.values()) {
    const target = targets.get(source.id);
    if (target === undefined) continue;
    target.margin = { ...source.margin };
    target.padding = { ...source.padding };
    target.loopOffsets = source.loopOffsets && new Map(source.loopOffsets);
    target.separateLoopCorners = source.separateLoopCorners;
    if (target.label && source.label) target.label.positionFixed = source.label.positionFixed;
    if (target.icon && source.icon) target.icon.positionFixed = source.icon.positionFixed;
  }
  const edges = new Map(to.edges.map((edge) => [edge.id, edge]));
  for (const source of from.edges) {
    const target = edges.get(source.id);
    if (target?.label && source.label) target.label.positionFixed = source.label.positionFixed;
  }
}

/**
 * The pipeline after the ported stage `name` ran alone at its own place, on the oracle's state
 * before it. A prelude takes hidden state from it with `carryHiddenState`.
 */
export function afterOwnRun(c: StageCase, name: StageName, ctx: RunContext): Pipeline {
  const index = firstIndexOf(name);
  const stage = DEFAULT_PIPELINE_STAGES[index];
  if (stage === undefined) throw new RangeError(`${name} is not a stage`);
  const pipeline = pipelineBefore(c, index);
  // The stage finds what the stages always needed before it leave, as a later stage does.
  runPrelude(undefined, pipeline, ctx, c, index);
  runStage(pipeline, stage, ctx);
  return pipeline;
}

/**
 * The graphs of `afterOwnRun`, kept for each case: a stage's own run is the same every time,
 * and `NodePlacement` would otherwise run again before every later stage of every case. Only
 * the hidden state is read from them.
 */
const ownRuns = new WeakMap<StageCase, Map<StageName, Graph>>();

function ownRunGraph(c: StageCase, name: StageName, ctx: RunContext): Graph {
  let runs = ownRuns.get(c);
  if (runs === undefined) ownRuns.set(c, (runs = new Map<StageName, Graph>()));
  let graph = runs.get(name);
  if (graph === undefined) runs.set(name, (graph = afterOwnRun(c, name, ctx).graph));
  return graph;
}

/**
 * What a stage needs done to the oracle's state before it runs, because graph JSON does not
 * hold it. A file `harness/preludes/<stage>.ts` exports one or both of these; `stages.spec.ts`
 * finds the file by its name.
 */
export interface StagePrelude {
  /**
   * Stages whose hidden state this stage reads. Each runs alone at its own place and its
   * hidden state is carried over (`afterOwnRun`, `carryHiddenState`). While one of them is not
   * ported, the stage's snapshot checks wait, and say so.
   */
  readonly needs?: readonly StageName[];
  /** Anything else: it gets the pipeline in the state the oracle recorded before the stage. */
  readonly prepare?: (pipeline: Pipeline, ctx: RunContext, c: StageCase, index: number) => void;
}

/**
 * The stages every later stage takes hidden state from, once they are ported: `Preprocess`
 * sets margins, paddings, loop offsets and fixed label positions, and `NodePlacement` herd
 * assignments; their snapshot entries show none of it.
 */
export const ALWAYS_NEEDED: readonly StageName[] = ['Preprocess', 'NodePlacement'];

/**
 * The last stage that reads the hidden state of an always-needed stage, for those whose state
 * is not read to the end. Herd assignments are read only by placement code (the placement costs
 * and the placement stages' transactions); routing, packing and labeling never reach it. So
 * `NodePlacement`'s own run, which takes seconds on the benchmark inputs, is not carried to the
 * stages after `Dejitter`, the last stage that moves nodes. Should one of them come to read herds,
 * its check fails against Go's record, which was made with them.
 */
const LAST_READER: Partial<Record<StageName, StageName>> = { NodePlacement: 'Dejitter' };

/** Whether stage `index` can read the hidden state of the always-needed stage `name`. */
function readsHiddenState(name: StageName, index: number): boolean {
  const last = LAST_READER[name];
  return last === undefined || index <= firstIndexOf(last);
}

function runPrelude(
  prelude: StagePrelude | undefined,
  pipeline: Pipeline,
  ctx: RunContext,
  c: StageCase,
  index: number
): void {
  // A case that keeps only some entries (the route cases) may lack the one an always-needed
  // stage starts from; that stage's hidden state is then not carried.
  const always = ALWAYS_NEEDED.filter(
    (name) => hasEntry(c, firstIndexOf(name) - 1) && readsHiddenState(name, index)
  );
  const needs = new Set([...always, ...(prelude?.needs ?? [])]);
  for (const name of needs) {
    if (firstIndexOf(name) >= index) continue;
    carryHiddenState(ownRunGraph(c, name, ctx), pipeline.graph);
  }
  prelude?.prepare?.(pipeline, ctx, c, index);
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
 * that index unless one is given; `ctx` is a new run's unless one is given. `prelude` runs
 * first, on the oracle's state before the stage.
 */
export function runStageCase(
  c: StageCase,
  index: number,
  stage: PipelineStage | undefined = DEFAULT_PIPELINE_STAGES[index],
  ctx: RunContext = newRunContext('AutolayoutTransactions'),
  prelude?: StagePrelude
): StageRun {
  if (stage === undefined) throw new RangeError(`the pipeline has no stage ${index}`);
  if (stage.name !== record(c, index).name) {
    throw new RangeError(`stage ${index} is ${record(c, index).name}, not ${stage.name}`);
  }
  const pipeline = pipelineBefore(c, index);
  runPrelude(prelude, pipeline, ctx, c, index);
  runStage(pipeline, stage, ctx);
  return { actual: stateOf(pipeline), expected: expectedAfter(c, index), pipeline };
}

/**
 * Runs the first `count` stages of `stages` on one pipeline, from the case's input, and returns
 * the state after each beside the oracle's. Nothing is reloaded between stages, so state that
 * graph JSON does not hold passes from stage to stage as it does in a layout.
 */
export function runChain(
  c: StageCase,
  stages: readonly PipelineStage[] = DEFAULT_PIPELINE_STAGES,
  count: number = stages.length,
  ctx: RunContext = newRunContext('AutolayoutTransactions')
): { index: number; name: StageName; actual: StageState; expected: StageState }[] {
  const pipeline = pipelineAtInput(c);
  return stages.slice(0, count).map((stage, index) => {
    runStage(pipeline, stage, ctx);
    return {
      index,
      name: stage.name,
      actual: stateOf(pipeline),
      expected: expectedAfter(c, index),
    };
  });
}

/** The preludes in `dir`, by stage file name. A folder that does not exist has none. */
export async function loadPreludes(dir: string): Promise<Map<string, StagePrelude>> {
  const preludes = new Map<string, StagePrelude>();
  if (!existsSync(dir)) return preludes;
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.ts') || file.endsWith('.spec.ts')) continue;
    const module = (await import(pathToFileURL(join(dir, file)).href)) as StagePrelude;
    preludes.set(file.slice(0, -'.ts'.length), { needs: module.needs, prepare: module.prepare });
  }
  return preludes;
}

/** The folder a stage ticket puts its prelude in. */
export const PRELUDES = join(import.meta.dirname, 'preludes');
