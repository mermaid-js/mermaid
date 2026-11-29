// #1466: the pipeline frame (engine/pipeline.go). Every stage in TALA's order, an unported
// stage passes through, a run stops when the drawing grows too large or its work budget is
// used up. The stages themselves are checked against the oracle's snapshots in
// packages/conformance/src/tala/stages.spec.ts.
import { describe, expect, it } from 'vitest';
import { InvariantError } from '../invariant/errors.ts';
import { newPoint } from '../geo/point.ts';
import { UNSET, positionFromString } from '../label/position.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { MAX_GRAPH_SIZE, WorkLimitError } from '../limits/work.ts';
import { layout, LIVE_PIPELINE } from './layout.ts';
import { newPipeline, resetForFullLayout, runAllStages } from './pipeline.ts';
import type { PipelineStage, StageName } from './pipeline.ts';
import { DEFAULT_PIPELINE_STAGES, isFullyPorted } from './stages.ts';

/** `count` nodes in a chain, not placed. */
function chain(count: number): Graph {
  const graph = newGraph();
  const nodes = Array.from({ length: count }, (_, i) => newNode(i + 1, 100, 50));
  for (const node of nodes) addNewNodeToContainer(graph, undefined, node);
  nodes.slice(1).forEach((node, i) => {
    connect(graph, nodes[i] as (typeof nodes)[number], node).id = i + 1;
  });
  return graph;
}

describe('the stage table', () => {
  it("is TALA's defaultPipelineStages, in order", () => {
    expect(DEFAULT_PIPELINE_STAGES.map((s) => s.name)).toEqual([
      'Prescale',
      'PreprocessSequences',
      'Preprocess',
      'PreprocessTrees',
      'PreprocessHierarchies',
      'PreprocessClusters',
      'PreprocessHubs',
      'NodePlacement',
      'SwapStuff',
      'Transpose',
      'AlignAxes',
      'GapNormalization',
      'AlignAxes',
      'OptimizeClusters',
      'AlignAxes',
      'BalanceSymmetry',
      'Equidistance',
      'AlignAxes',
      'BinPack',
      'CleanupStuff',
      'Rescale',
      'EdgeRouting',
      'Crosshatch',
      'Dejitter',
      'EdgeRouting',
      'SimplifyEdgeRoutes',
      'SwapEdgePorts',
      'StraightEdgesFallback',
      'BalanceEdgeSegments',
      'FixClusterEdgeBranching',
      'TraceEdgesToShapeBorder',
      'ReorderDuplicates',
      'BinPack',
      'PlaceLabels',
      'NudgeEdgeChannels',
      'ShortcutEdgeRoutes',
      'Normalize',
    ]);
  });

  it('runs one function for a stage that runs more than once', () => {
    for (const name of ['AlignAxes', 'BinPack', 'EdgeRouting']) {
      const runs = DEFAULT_PIPELINE_STAGES.filter((s) => s.name === name).map((s) => s.run);
      expect(runs.length).toBeGreaterThan(1);
      expect(new Set(runs).size).toBe(1);
    }
  });
});

describe('runAllStages', () => {
  const named = (name: StageName, log: string[]): PipelineStage => ({
    name,
    run: () => void log.push(name),
  });

  it('runs the stages in order, each with the pipeline and the run context', () => {
    const log: string[] = [];
    const ctx = newRunContext('test');
    const pipeline = newPipeline(chain(2), 7);
    const seen: unknown[] = [];
    runAllStages(
      pipeline,
      [
        named('Prescale', log),
        { name: 'Preprocess', run: (p, c) => void seen.push(p, c) },
        named('Normalize', log),
      ],
      ctx
    );
    expect(log).toEqual(['Prescale', 'Normalize']);
    expect(seen).toEqual([pipeline, ctx]);
  });

  it('passes a stage that is not ported through', () => {
    const graph = chain(3);
    runAllStages(
      newPipeline(graph, 1),
      [{ name: 'NodePlacement', run: undefined }],
      newRunContext('test')
    );
    expect(graph.nodes.every((n) => n.topLeft === undefined)).toBe(true);
  });

  it('starts both random streams from the seed', () => {
    const pipeline = newPipeline(chain(1), 123);
    expect(pipeline.random.intn(1000)).toBe(pipeline.hierarchyPlacement.random.intn(1000));
    expect(pipeline.alignAxesNeeded).toBe(true);
  });

  it('drops the routes a graph came in with, and keeps a label position the caller fixed', () => {
    const graph = chain(3);
    const [free, fixed] = graph.edges;
    if (free === undefined || fixed === undefined) throw new Error('two edges');
    const unlocked = positionFromString('UNLOCKED_TOP');
    for (const edge of [free, fixed]) {
      edge.points = [newPoint(0, 0), newPoint(5, 5)];
      edge.labelPercentage = 0.3;
      edge.isCurve = true;
      edge.label = {
        text: '',
        position: unlocked,
        width: 10,
        height: 10,
        positionFixed: edge === fixed,
      };
    }
    graph.crossingCost = 4;
    resetForFullLayout(newPipeline(graph, 1));
    expect(graph.edges.map((e) => [e.points.length, e.isCurve])).toEqual([
      [0, false],
      [0, false],
    ]);
    expect([free.labelPercentage, free.label?.position]).toEqual([0, UNSET]);
    expect([fixed.labelPercentage, fixed.label?.position]).toEqual([0.3, unlocked]);
    expect(graph.crossingCost).toBe(0);
  });

  it('stops when the drawing is wider or taller than TALA allows', () => {
    const graph = chain(2);
    const spread: PipelineStage = {
      name: 'NodePlacement',
      run: (pipeline) => {
        const [a, b] = pipeline.graph.nodes;
        if (a === undefined || b === undefined) return;
        a.topLeft = newPoint(0, 0);
        b.topLeft = newPoint(MAX_GRAPH_SIZE, 0);
      },
    };
    const run = (): void => runAllStages(newPipeline(graph, 1), [spread], newRunContext('test'));
    expect(run).toThrow(InvariantError);
    expect(run).toThrow(
      `Dimensions w:${MAX_GRAPH_SIZE + 100}, h:50 reached after stage NodePlacement`
    );
  });
});

describe('layout', () => {
  it('lays a graph out on a clone and leaves the input alone', () => {
    const input = chain(4);
    const result = layout(newRunContext('test'), input, { seed: 1 });
    expect(result).not.toBe(input);
    expect(input.nodes.every((n) => n.topLeft === undefined)).toBe(true);
    expect(result.nodes.every((n) => n.topLeft !== undefined)).toBe(true);
    expect(result.edges.every((e) => e.points.length >= 2)).toBe(true);
  });

  it('uses the stand-in placement only while a stage is unported', () => {
    const ported: PipelineStage[] = [{ name: 'Normalize', run: () => undefined }];
    expect(isFullyPorted(ported)).toBe(true);
    const result = layout(newRunContext('test'), chain(2), { seed: 1, stages: ported });
    expect(result.nodes.every((n) => n.topLeft === undefined)).toBe(true);
  });

  it('keeps the live drawing on the stand-in until #1479 switches it (D782)', () => {
    // Every stage is ported, but the default pipeline does not run live before #1479.
    expect(isFullyPorted(DEFAULT_PIPELINE_STAGES)).toBe(true);
    expect(LIVE_PIPELINE).toBe(false);
    const viaStages = layout(newRunContext('test'), chain(4), {
      seed: 1,
      stages: [{ name: 'NodePlacement', run: undefined }],
    });
    const live = layout(newRunContext('test'), chain(4), { seed: 1 });
    expect(live.nodes.map((n) => n.topLeft)).toEqual(viaStages.nodes.map((n) => n.topLeft));
    expect(live.edges.map((e) => e.points)).toEqual(viaStages.edges.map((e) => e.points));
  });

  it('runs no stage while one is unported: a ported stage cannot break the live drawing', () => {
    // As Go's PreprocessTrees does: it takes nodes and edges out of the graph for a later
    // stage, here an unported one, to put back.
    let ran = 0;
    const prune: PipelineStage = {
      name: 'PreprocessTrees',
      run: (pipeline) => {
        ran += 1;
        pipeline.graph.nodes = pipeline.graph.nodes.slice(0, 1);
        pipeline.graph.edges = [];
      },
    };
    const stages: PipelineStage[] = [prune, { name: 'NodePlacement', run: undefined }];
    const result = layout(newRunContext('test'), chain(4), { seed: 1, stages });
    expect(ran).toBe(0);
    expect(result.nodes).toHaveLength(4);
    expect(result.edges).toHaveLength(3);
    expect(result.nodes.every((n) => n.topLeft !== undefined)).toBe(true);
    // The same drawing as with no stage ported at all.
    const plain = layout(newRunContext('test'), chain(4), { seed: 1 });
    expect(result.nodes.map((n) => n.topLeft)).toEqual(plain.nodes.map((n) => n.topLeft));
    expect(result.edges.map((e) => e.points)).toEqual(plain.edges.map((e) => e.points));
  });

  it('returns an empty graph as it is', () => {
    expect(layout(newRunContext('test'), newGraph(), { seed: 1 }).nodes).toEqual([]);
  });

  it('stops when the run uses more work than its budget', () => {
    const ctx = newRunContext('AutolayoutTransactions', 5);
    expect(() => layout(ctx, chain(4), { seed: 1 })).toThrow(WorkLimitError);
    expect(() =>
      layout(newRunContext('AutolayoutTransactions', 7), chain(4), { seed: 1 })
    ).not.toThrow();
  });

  it('tries a seed once more without split joins when one made the drawing too large', () => {
    const attempts: boolean[] = [];
    const stage: PipelineStage = {
      name: 'PreprocessHierarchies',
      run: (pipeline) => {
        attempts.push(pipeline.hierarchyDiscovery.skipDirectedSplitJoins);
        if (pipeline.hierarchyDiscovery.skipDirectedSplitJoins) return;
        pipeline.hierarchyDiscovery.usedDirectedSplitJoin = true;
        const [a, b] = pipeline.graph.nodes;
        if (a === undefined || b === undefined) return;
        a.topLeft = newPoint(0, 0);
        b.topLeft = newPoint(0, 2 * MAX_GRAPH_SIZE);
      },
    };
    const result = layout(newRunContext('test'), chain(2), { seed: 1, stages: [stage] });
    expect(attempts).toEqual([false, true]);
    expect(result.nodes.every((n) => n.topLeft === undefined)).toBe(true);
  });

  it('does not try again when the size has another cause', () => {
    const stage: PipelineStage = {
      name: 'NodePlacement',
      run: (pipeline) => {
        const [a, b] = pipeline.graph.nodes;
        if (a === undefined || b === undefined) return;
        a.topLeft = newPoint(0, 0);
        b.topLeft = newPoint(0, 2 * MAX_GRAPH_SIZE);
      },
    };
    expect(() => layout(newRunContext('test'), chain(2), { seed: 1, stages: [stage] })).toThrow(
      InvariantError
    );
  });
});
