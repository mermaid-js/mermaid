/**
 * The pipeline frame against the oracle's stage snapshots (#1466), through the stage harness.
 *
 * - The pipeline lists TALA's stages in TALA's order.
 * - The reset before the first stage gives the oracle's `Input` entry.
 * - Every ported stage, run alone on the oracle's state before it, leaves the oracle's state
 *   after it: graph, random stream offsets and pipeline flags. A stage ticket gets this check
 *   by putting its function in `engine/stages/<stage>.ts`; it adds nothing here.
 * - A stage that is not ported passes through.
 * - The ported stages from the start of the pipeline also run chained on one pipeline.
 * - Every stage has a case in which Go changes something, so a stage that does nothing cannot
 *   pass; the stages for which TALA's cases have none are listed, with the reason.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PIPELINE_STAGES, isFullyPorted } from '@mermaid-js/layout-tala/engine';
import type { PipelineStage, StageName } from '@mermaid-js/layout-tala/engine';
import { serialize } from './graphjson/index.ts';
import {
  carryHiddenState,
  expectedAfter,
  goChanged,
  INPUT,
  isPorted,
  loadPreludes,
  loadStageCase,
  pipelineAtInput,
  pipelineBefore,
  portedPrefix,
  PRELUDES,
  runChain,
  runStageCase,
  stageCaseIds,
  stageFileName,
  stateOf,
  waitingFor,
} from './harness/stage-case.ts';
import { UNCHANGING_STAGES } from './harness/unchanging-stages.ts';
import {
  compactChanged,
  loadPostprocessCase,
  postprocessCaseNames,
} from './harness/postprocess-case.ts';
import { loadRefinementCase, refinementCaseNames } from './harness/refinement-case.ts';

const cases = stageCaseIds().map((id) => loadStageCase(id));
const indexed = DEFAULT_PIPELINE_STAGES.map((stage, index) => ({ stage, index }));
const ported = indexed.filter(({ stage }) => stage.run !== undefined);
const passingThrough = indexed.filter(({ stage }) => stage.run === undefined);

const preludes = await loadPreludes(PRELUDES);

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
  // For each ported stage: one test for each case, with the stage's prelude if it has one.
  // Empty until the first stage ticket lands.
  for (const { stage, index } of ported) {
    const prelude = preludes.get(stageFileName(stage.name));
    const waiting = waitingFor(prelude);
    for (const c of cases) {
      const name = `${index} ${stage.name} on ${c.name}`;
      if (waiting.length > 0) {
        // Shown as skipped in every run until the needed stage is ported (D775).
        it.skip(`${name} waits for ${waiting.join(', ')}`, () => undefined);
        continue;
      }
      it(name, () => {
        const run = runStageCase(c, index, stage, undefined, prelude);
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

  it.each(cases.map((c) => [c.name, c] as const))(
    '%s: the ported stages from Input, chained on one pipeline',
    (_name, c) => {
      // Nothing is reloaded between stages, so this sees state that graph JSON does not hold.
      for (const step of runChain(c)) {
        expect(step.actual, `${step.index} ${step.name}`).toStrictEqual(step.expected);
      }
    }
  );
});

describe('the evidence for each stage', () => {
  const stageNames = [...new Set(DEFAULT_PIPELINE_STAGES.map((stage) => stage.name))];
  /**
   * The compact records (`refinement/`, `postprocess/`): a stage's entry counts only where the
   * entry before it is kept too.
   */
  const compact = [
    ...refinementCaseNames().map(loadRefinementCase),
    ...postprocessCaseNames().map(loadPostprocessCase),
  ];
  const keeps = (c: (typeof compact)[number], index: number): boolean =>
    c.stages.some((s) => s.index === index) && c.stages.some((s) => s.index === index - 1);
  /**
   * The cases in which Go's stage changed the graph, an offset or a flag, at any of its places:
   * the stage cases and the compact records.
   */
  const changing = (name: StageName): string[] => [
    ...cases
      .filter((c) => indexed.some(({ stage, index }) => stage.name === name && goChanged(c, index)))
      .map((c) => c.name),
    ...compact
      .filter((c) =>
        indexed.some(
          ({ stage, index }) => stage.name === name && keeps(c, index) && compactChanged(c, index)
        )
      )
      .map((c) => c.name),
  ];

  it.each(stageNames.filter((name) => !(name in UNCHANGING_STAGES)))(
    '%s changes something in at least one case, so a stage that does nothing fails',
    (name) => {
      expect(changing(name)).not.toEqual([]);
    }
  );

  it.each(Object.keys(UNCHANGING_STAGES) as StageName[])(
    '%s is listed as changing nothing, and that is still so',
    (name) => {
      // When a case comes in which it does change, take it off the list.
      expect(changing(name)).toEqual([]);
      expect(UNCHANGING_STAGES[name]).toMatch(/\S/);
    }
  );

  it('has a stage file for each prelude', () => {
    const files = new Set(DEFAULT_PIPELINE_STAGES.map((stage) => stageFileName(stage.name)));
    expect([...preludes.keys()].filter((file) => !files.has(file))).toEqual([]);
  });

  it('leaves no stage waiting once every stage is ported', () => {
    if (!isFullyPorted(DEFAULT_PIPELINE_STAGES)) return;
    expect(
      ported.filter(({ stage }) => waitingFor(preludes.get(stageFileName(stage.name))).length)
    ).toEqual([]);
  });
});

describe('the stage harness', () => {
  const clusters = loadStageCase('layout/clusters');
  const stageAt = (index: number): PipelineStage => DEFAULT_PIPELINE_STAGES[index] as PipelineStage;

  it('passes an unported stage through, which matches where Go changed nothing', () => {
    // A stage with no function, at every place, whether or not that place is ported: once
    // every stage is, no place of the pipeline is left to pass through by itself.
    let checked = 0;
    for (const c of cases) {
      for (const { stage, index } of indexed) {
        if (goChanged(c, index)) continue;
        const run = runStageCase(c, index, { name: stage.name, run: undefined });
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

  it('runs a prelude on the state before the stage', () => {
    const run = runStageCase(clusters, 8, { name: 'SwapStuff', run: undefined }, undefined, {
      prepare: (pipeline) => {
        pipeline.forceReroute = true;
      },
    });
    expect(run.expected.forceReroute).toBe(false);
    expect(run.actual.forceReroute).toBe(true);
  });

  it('finds a prelude by its stage file name, and knows what it waits for', async () => {
    // A prelude as a stage ticket writes one, in a folder of its own.
    const dir = mkdtempSync(join(tmpdir(), 'tala-preludes-'));
    writeFileSync(
      join(dir, 'swap-stuff.ts'),
      "export const needs = ['NodePlacement'];\n" +
        'export const prepare = (pipeline) => {\n  pipeline.forceReroute = true;\n};\n'
    );
    const found = await loadPreludes(dir);
    rmSync(dir, { recursive: true, force: true });
    expect([...found.keys()]).toEqual(['swap-stuff']);
    expect(stageFileName('SwapStuff')).toBe('swap-stuff');
    expect(stageFileName('FixClusterEdgeBranching')).toBe('fix-cluster-edge-branching');
    const prelude = found.get('swap-stuff');
    expect(prelude?.needs).toEqual(['NodePlacement']);
    // NodePlacement is not ported, so SwapStuff's checks would wait for it.
    expect(waitingFor(prelude)).toEqual(isPorted('NodePlacement') ? [] : ['NodePlacement']);
    const run = runStageCase(clusters, 8, { name: 'SwapStuff', run: undefined }, undefined, {
      prepare: prelude?.prepare,
    });
    expect(run.actual.forceReroute).toBe(true);
    expect((await loadPreludes(join(dir, 'gone'))).size).toBe(0);
  });

  it('carries the state graph JSON does not hold from one graph to another', () => {
    const from = pipelineBefore(clusters, 3).graph;
    const to = pipelineBefore(clusters, 8).graph;
    const source = from.nodes[0];
    if (source === undefined) throw new Error('a node');
    source.margin.top = 12;
    source.padding.left = 7;
    source.loopOffsets = new Map([[4, 30]]);
    carryHiddenState(from, to);
    const target = [...to.nodes, ...[...to.clusters.values()].flatMap((cl) => cl.nodes)].find(
      (node) => node.id === source.id
    );
    expect(target?.margin.top).toBe(12);
    expect(target?.padding.left).toBe(7);
    expect(target?.loopOffsets).toEqual(new Map([[4, 30]]));
    expect(target?.loopOffsets).not.toBe(source.loopOffsets);
    // What graph JSON holds is not touched.
    expect(serialize(to)).toStrictEqual(expectedAfter(clusters, 7).graph);
  });

  it('chains stages on one pipeline and compares after each', () => {
    // Stages that do nothing, said to be ported: right until Go's first change.
    const idle = DEFAULT_PIPELINE_STAGES.map(({ name }) => ({ name, run: () => undefined }));
    expect(portedPrefix(idle)).toBe(idle.length);
    expect(
      portedPrefix([
        { name: 'Prescale', run: () => undefined },
        { name: 'Preprocess', run: undefined },
        { name: 'Normalize', run: () => undefined },
      ])
    ).toBe(1);
    const steps = runChain(clusters, idle, 6);
    expect(steps.map((step) => step.name)).toEqual(idle.slice(0, 6).map((stage) => stage.name));
    const firstChange = indexed.find(({ index }) => goChanged(clusters, index))?.index ?? -1;
    for (const step of steps.slice(0, firstChange)) {
      expect(step.actual).toStrictEqual(step.expected);
    }
    expect(steps[firstChange]?.actual).not.toEqual(steps[firstChange]?.expected);
    // Hidden state set by one stage is there for the next: nothing is reloaded.
    const seen: number[] = [];
    runChain(
      clusters,
      [
        {
          name: 'Prescale',
          run: (p) => void ((p.graph.nodes[0] as { margin: { top: number } }).margin.top = 9),
        },
        {
          name: 'PreprocessSequences',
          run: (p) => void seen.push(p.graph.nodes[0]?.margin.top ?? 0),
        },
      ],
      2
    );
    expect(seen).toEqual([9]);
  });

  it('refuses a stage under the wrong index', () => {
    expect(() => runStageCase(clusters, 3, stageAt(4))).toThrow(/stage 3 is PreprocessTrees/);
  });
});
