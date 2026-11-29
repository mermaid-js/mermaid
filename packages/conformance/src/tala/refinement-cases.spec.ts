// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * The placement refinement (#1472) on the refinement cases (`generated/refinement/`): TALA inputs
 * that decide branches the eight stage cases leave undecided (review of #1498). Each kept stage
 * runs alone on the oracle's state before it, with the hidden state of `Preprocess` and
 * `NodePlacement` carried over (`ALWAYS_NEEDED`), and its graph JSON, both stream offsets and
 * the flags are compared with Go's. `NodePlacement` itself is checked too, since the herd
 * assignments every later stage reads come from its own run.
 */
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PIPELINE_STAGES } from '@mermaid-js/layout-tala/engine';
import { runStageCase } from './harness/stage-case.ts';
import {
  checkedIndexes,
  loadRefinementCase,
  refinementCaseNames,
} from './harness/refinement-case.ts';

const cases = refinementCaseNames().map(loadRefinementCase);

describe('the placement refinement on the refinement cases', () => {
  it('has the four cases and the stages the review named', () => {
    expect(cases.map((c) => [`${c.family}/${c.name}`, checkedIndexes(c)])).toEqual([
      ['benchmark/18tables', [7, 10, 23]],
      ['ovg/cluster_edge_balance', [7, 13, 14, 15, 16, 17]],
      ['regression/container_escape_6', [7, 23]],
      ['layout/dense', [7, 15, 16]],
    ]);
  });

  const runs = cases.flatMap((c) =>
    checkedIndexes(c).map((index) => ({
      c,
      index,
      name: `${c.family}/${c.name} ${index} ${DEFAULT_PIPELINE_STAGES[index]?.name}`,
    }))
  );

  it.each(runs)('$name', ({ c, index }) => {
    const run = runStageCase(c, index);
    expect(run.actual).toStrictEqual(run.expected);
  });

  it('records where Go changed the graph', () => {
    // `dense` 15 and `container_escape_6` 23 are here for what Go refuses there: neighbours
    // of uneven size (BalanceSymmetry) and a moved end that would cross a node (Dejitter).
    const changing: string[] = [];
    for (const { c, index } of runs) {
      const before = c.stages.find((s) => s.index === index - 1);
      const after = c.stages.find((s) => s.index === index);
      if (!isDeepStrictEqual(before?.graph, after?.graph)) changing.push(`${c.name} ${index}`);
    }
    expect(changing).toEqual([
      '18tables 7',
      '18tables 10',
      '18tables 23',
      'cluster_edge_balance 7',
      'cluster_edge_balance 13',
      'cluster_edge_balance 14',
      'cluster_edge_balance 15',
      'cluster_edge_balance 16',
      'cluster_edge_balance 17',
      'container_escape_6 7',
      'dense 7',
      'dense 16',
    ]);
  });
});
