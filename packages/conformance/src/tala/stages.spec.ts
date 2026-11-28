/**
 * The pipeline frame against the oracle's stage snapshots (#1466), through the stage harness.
 *
 * - The pipeline lists TALA's stages in TALA's order.
 * - The reset before the first stage gives the oracle's `Input` entry.
 * - Every ported stage, run alone on the oracle's state before it, leaves the oracle's state
 *   after it: graph, random stream offsets and pipeline flags. A stage ticket gets this check
 *   by putting its function in `engine/stages/<stage>.ts`; it adds nothing here.
 * - A stage that is not ported passes through.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_PIPELINE_STAGES, isFullyPorted } from '@mermaid-js/layout-tala/engine';
import type { PipelineStage } from '@mermaid-js/layout-tala/engine';
import {
  expectedAfter,
  INPUT,
  loadStageCase,
  pipelineAtInput,
  pipelineBefore,
  runStageCase,
  stageCaseIds,
  stateOf,
} from './harness/stage-case.ts';

const cases = stageCaseIds().map((id) => loadStageCase(id));
const indexed = DEFAULT_PIPELINE_STAGES.map((stage, index) => ({ stage, index }));
const ported = indexed.filter(({ stage }) => stage.run !== undefined);
const passingThrough = indexed.filter(({ stage }) => stage.run === undefined);

/** Whether the oracle's stage `index` left everything it records as it was. */
const unchangedInGo = (c: (typeof cases)[number], index: number): boolean => {
  const before = expectedAfter(c, index - 1);
  const after = expectedAfter(c, index);
  return (
    c.stages.find((s) => s.index === index)?.graph === null &&
    before.randomDraws === after.randomDraws &&
    before.hierarchyRandomDraws === after.hierarchyRandomDraws &&
    before.alignAxesNeeded === after.alignAxesNeeded &&
    before.forceReroute === after.forceReroute &&
    before.edgeRoutingComplete === after.edgeRoutingComplete
  );
};

describe('TALA pipeline frame', () => {
  it('lists every stage of defaultPipelineStages, in order', () => {
    for (const c of cases) {
      expect(c.stages.map((s) => s.name)).toEqual([
        'Input',
        ...DEFAULT_PIPELINE_STAGES.map((s) => s.name),
      ]);
    }
    expect(DEFAULT_PIPELINE_STAGES).toHaveLength(37);
  });

  it.each(cases.map((c) => [c.name, c] as const))(
    '%s: the reset before the first stage gives the Input entry',
    (_name, c) => {
      expect(stateOf(pipelineAtInput(c))).toStrictEqual(expectedAfter(c, INPUT));
    }
  );

  it('knows whether the pipeline lays a graph out by itself yet', () => {
    expect(isFullyPorted(DEFAULT_PIPELINE_STAGES)).toBe(passingThrough.length === 0);
  });
});

describe('TALA stages, each alone on the oracle state before it', () => {
  // One test for each ported stage and case. Empty until the first stage ticket lands.
  for (const { stage, index } of ported) {
    for (const c of cases) {
      it(`${index} ${stage.name} on ${c.name}`, () => {
        const run = runStageCase(c, index);
        expect(run.actual).toStrictEqual(run.expected);
      });
    }
  }

  it('has a snapshot before and after every stage', () => {
    for (const c of cases) {
      for (const { index } of indexed) {
        expect(() => pipelineBefore(c, index)).not.toThrow();
        expect(expectedAfter(c, index).graph.nodes.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('the stage harness', () => {
  const clusters = loadStageCase('layout/clusters');
  const stageAt = (index: number): PipelineStage => DEFAULT_PIPELINE_STAGES[index] as PipelineStage;

  it('passes an unported stage through, which matches where Go changed nothing', () => {
    let checked = 0;
    for (const c of cases) {
      for (const { stage, index } of passingThrough) {
        if (!unchangedInGo(c, index)) continue;
        const run = runStageCase(c, index, stage);
        expect(run.actual, `${c.name} ${index} ${stage.name}`).toStrictEqual(run.expected);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('starts the random streams where the stage found them', () => {
    // PreprocessClusters (5) took the first step of the stream in Go.
    expect(expectedAfter(clusters, 5).randomDraws).toBe(1);
    const walked = pipelineBefore(clusters, 5);
    walked.random.int63();
    const later = pipelineBefore(clusters, 6);
    expect(later.random.draws).toBe(1);
    expect(later.random.int63()).toBe(walked.random.int63());
  });

  it('sees a stage that leaves the wrong graph', () => {
    // NodePlacement (7) moves nodes; passing through does not.
    const run = runStageCase(clusters, 7, { name: 'NodePlacement', run: undefined });
    expect(run.actual.graph).not.toEqual(run.expected.graph);
    expect(run.actual.randomDraws).toBe(run.expected.randomDraws);
  });

  it('sees a stage that takes the wrong number of random steps', () => {
    const run = runStageCase(clusters, 8, {
      name: 'SwapStuff',
      run: (pipeline) => void pipeline.random.intn(10),
    });
    expect(run.actual.randomDraws).toBe(run.expected.randomDraws + 1);
  });

  it('sees a stage that sets a pipeline flag wrongly', () => {
    // AlignAxes (10) clears alignAxesNeeded in Go.
    const run = runStageCase(clusters, 10, { name: 'AlignAxes', run: undefined });
    expect(run.expected.alignAxesNeeded).toBe(false);
    expect(run.actual.alignAxesNeeded).toBe(true);
  });

  it('refuses a stage under the wrong index', () => {
    expect(() => runStageCase(clusters, 3, stageAt(4))).toThrow(/stage 3 is PreprocessTrees/);
  });
});
