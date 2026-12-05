// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * `PreprocessHierarchies` (#1468) on the hierarchy cases (`generated/hierarchy/`): the six TALA
 * inputs besides the stage case `hierarchy_subgraphs` in which Go's stage changes something.
 * The stage runs alone on the oracle's state before it, with `Preprocess`'s hidden state carried
 * over as in `stages.spec.ts`, and its graph JSON, both stream offsets and the flags are compared
 * with Go's.
 */
import { describe, expect, it } from 'vitest';
import { firstIndexOf, runStageCase } from './harness/stage-case.ts';
import { hierarchyCaseNames, loadHierarchyCase } from './harness/hierarchy-case.ts';

const cases = hierarchyCaseNames().map(loadHierarchyCase);
const index = firstIndexOf('PreprocessHierarchies');

describe('PreprocessHierarchies on the hierarchy cases', () => {
  it('has the six cases', () => {
    expect(cases.map((c) => c.name)).toEqual([
      'all_shapes',
      'hierarchy_4_levels_1_source',
      'hierarchy_container_no_crossings',
      'large_hierarchy',
      'one_container',
      'simple_container_hierarchy',
    ]);
  });

  it.each(cases.map((c) => ({ c, name: `${c.family}/${c.name}` })))('$name', ({ c }) => {
    const run = runStageCase(c, index);
    // Each case is here because Go's stage changes it, so a stage that does nothing fails.
    expect(run.expected.graph).not.toStrictEqual(
      c.stages.find((s) => s.index === index - 1)?.graph
    );
    expect(run.actual).toStrictEqual(run.expected);
  });
});
