// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * `PreprocessSequences` and `PreprocessClusters` (#1467) on the grouping cases
 * (`generated/grouping/`): seven TALA inputs besides the stage cases that take the two stages
 * through code the stage cases do not reach. Each stage runs alone on the oracle's state before
 * it, with `Preprocess`'s hidden state carried over as in `stages.spec.ts`, and its graph JSON,
 * both stream offsets and the flags are compared with Go's.
 */
import { describe, expect, it } from 'vitest';
import { expectedAfter, firstIndexOf, runStageCase } from './harness/stage-case.ts';
import type { StageCase } from './harness/stage-case.ts';
import { groupingCaseNames, loadGroupingCase } from './harness/grouping-case.ts';

const cases = groupingCaseNames().map(loadGroupingCase);
const stages = [firstIndexOf('PreprocessSequences'), firstIndexOf('PreprocessClusters')];

describe('the discovery stages on the grouping cases', () => {
  it('has the seven cases', () => {
    expect(cases.map((c) => c.name)).toEqual([
      'container_escape_2',
      'container_escape_7',
      'dejitter_sequence',
      'dense',
      'large_nested',
      'self_edges_all_shapes',
      'tree-n-seq',
    ]);
  });

  // Every entry has its graph, so a change is a different graph or stream offset.
  const changes = (c: StageCase, index: number): boolean =>
    JSON.stringify(expectedAfter(c, index - 1), (_k, v: unknown) =>
      typeof v === 'bigint' ? String(v) : v
    ) !==
    JSON.stringify(expectedAfter(c, index), (_k, v: unknown) =>
      typeof v === 'bigint' ? String(v) : v
    );

  it('keeps, for each stage, cases in which a stage that does nothing fails', () => {
    for (const index of stages)
      expect(cases.filter((c) => changes(c, index)).length).toBeGreaterThan(1);
  });

  it.each(
    cases.flatMap((c) => stages.map((index) => ({ c, index, name: `${index} on ${c.name}` })))
  )('$name', ({ c, index }) => {
    const run = runStageCase(c, index);
    expect(run.actual).toStrictEqual(run.expected);
  });
});
