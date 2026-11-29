// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * `PreprocessTrees` (#1469) on the tree cases (`generated/trees/`): four TALA inputs besides the
 * eight stage cases that take the stage through code those eight do not reach. The stage runs
 * alone on the oracle's state before it, with `Preprocess`'s hidden state carried over as in
 * `stages.spec.ts`, and its graph JSON, both stream offsets and the flags are compared with Go's.
 */
import { describe, expect, it } from 'vitest';
import { firstIndexOf, runStageCase } from './harness/stage-case.ts';
import { loadTreeCase, treeCaseNames } from './harness/tree-case.ts';

const cases = treeCaseNames().map(loadTreeCase);
const index = firstIndexOf('PreprocessTrees');

describe('PreprocessTrees on the tree cases', () => {
  it('has the four cases', () => {
    expect(cases.map((c) => c.name)).toEqual([
      'dejitter_sequence',
      'edge_balance_2',
      'sql_tables',
      'tree_sentinel_merge',
    ]);
  });

  it.each(cases.map((c) => ({ c, name: `${c.family}/${c.name}` })))('$name', ({ c }) => {
    const run = runStageCase(c, index);
    // sql_tables is the case where Go's stage leaves the graph as it is: its tables keep every
    // node out of a tree. In the others a stage that does nothing fails.
    if (c.name !== 'sql_tables') {
      expect(run.expected.graph).not.toStrictEqual(
        c.stages.find((s) => s.index === index - 1)?.graph
      );
    }
    expect(run.actual).toStrictEqual(run.expected);
  });
});
