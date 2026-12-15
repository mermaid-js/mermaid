// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * Route post-processing (#1477) on the post-processing cases (`generated/postprocess/`): inputs
 * that decide what the eight stage cases leave undecided (review of #1501). Each kept entry of a
 * ported stage runs alone on the oracle's state before it, with the hidden state of
 * `Preprocess` and `NodePlacement` carried over (`ALWAYS_NEEDED`), and its graph JSON, both
 * stream offsets and the flags are compared with Go's. A stage that is not ported yet
 * (`BinPack`) is skipped.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_PIPELINE_STAGES } from '@mermaid-js/layout-tala/engine';
import { runStageCase } from './harness/stage-case.ts';
import { checkedIndexes } from './harness/refinement-case.ts';
import {
  compactChanged,
  loadPostprocessCase,
  postprocessCaseNames,
} from './harness/postprocess-case.ts';

const cases = postprocessCaseNames().map(loadPostprocessCase);

const runs = cases.flatMap((c) =>
  checkedIndexes(c)
    .filter((index) => index > 7 && DEFAULT_PIPELINE_STAGES[index] !== undefined)
    .map((index) => ({
      c,
      index,
      name: `${c.family}/${c.name} ${index} ${DEFAULT_PIPELINE_STAGES[index]?.name}`,
    }))
);

describe('route post-processing on the post-processing cases', () => {
  it('has the eight cases', () => {
    expect(cases.map((c) => `${c.family}/${c.name}`)).toEqual([
      'random/r01075_s123',
      'random/r01985_s2',
      'random/r03488_s1',
      'random/r03625_s7',
      'random/r03795_s1',
      'layout/routing_through_center',
      'benchmark/tables_slow_edge_routing',
      'benchmark/us_map',
    ]);
  });

  it.each(runs)('$name', { timeout: 60_000 }, ({ c, index }) => {
    const run = runStageCase(c, index);
    expect(run.actual).toStrictEqual(run.expected);
  });

  it('records where Go changed something', () => {
    const changing = runs
      .filter(({ c, index }) => compactChanged(c, index))
      .map(({ c, index }) => `${c.name} ${DEFAULT_PIPELINE_STAGES[index]?.name}`);
    expect(changing).toEqual([
      'r01075_s123 StraightEdgesFallback',
      'r01075_s123 BalanceEdgeSegments',
      'r01075_s123 ReorderDuplicates',
      'r01075_s123 PlaceLabels',
      'r01985_s2 Crosshatch',
      'r01985_s2 StraightEdgesFallback',
      'r01985_s2 BalanceEdgeSegments',
      'r01985_s2 BinPack',
      'r01985_s2 PlaceLabels',
      'r03488_s1 SimplifyEdgeRoutes',
      'r03488_s1 StraightEdgesFallback',
      'r03488_s1 BalanceEdgeSegments',
      'r03488_s1 PlaceLabels',
      'r03625_s7 Crosshatch',
      'r03625_s7 StraightEdgesFallback',
      'r03625_s7 BalanceEdgeSegments',
      'r03625_s7 PlaceLabels',
      'r03795_s1 StraightEdgesFallback',
      'r03795_s1 BalanceEdgeSegments',
      'r03795_s1 ReorderDuplicates',
      'r03795_s1 PlaceLabels',
      'routing_through_center SwapEdgePorts',
      'routing_through_center StraightEdgesFallback',
      'routing_through_center BalanceEdgeSegments',
      'routing_through_center TraceEdgesToShapeBorder',
      'tables_slow_edge_routing BalanceEdgeSegments',
      'tables_slow_edge_routing BinPack',
      'us_map SwapEdgePorts',
      'us_map StraightEdgesFallback',
      'us_map BalanceEdgeSegments',
    ]);
  });
});
