// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * `BinPack` (#1473) on the packing cases (`generated/packing/`): TALA inputs in which the stage
 * reaches code the eight stage cases do not (found by running all 53 distinctly named inputs as
 * stage cases, on each of which both `BinPack` stages match, and comparing the coverage of
 * `packing/`). Each stage runs alone on the oracle's state before it, with the hidden state of
 * `Preprocess` and `NodePlacement` carried over, and its graph JSON, both stream offsets and
 * the flags are compared with Go's.
 */
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { checkedIndexes } from './harness/refinement-case.ts';
import { loadPackingCase, packingCaseNames } from './harness/packing-case.ts';
import { runStageCase } from './harness/stage-case.ts';

const cases = packingCaseNames().map(loadPackingCase);

describe('BinPack on the packing cases', () => {
  it('has the seven cases, each with both BinPack stages', () => {
    expect(cases.map((c) => [`${c.family}/${c.name}`, checkedIndexes(c)])).toEqual([
      ['regression/container_escape_2', [18, 32]],
      ['regression/container_escape_6', [18, 32]],
      ['regression/container_escape_7', [18, 32]],
      ['layout/large_nested', [18, 32]],
      ['layout/routing_through_center', [18, 32]],
      ['layout/self_edges_all_shapes', [18, 32]],
      ['layout/simple_container_hierarchy', [18, 32]],
    ]);
  });

  const runs = cases.flatMap((c) =>
    checkedIndexes(c).map((index) => ({ c, index, name: `${c.family}/${c.name} ${index}` }))
  );

  it.each(runs)('$name', ({ c, index }) => {
    const run = runStageCase(c, index);
    expect(run.actual).toStrictEqual(run.expected);
  });

  it('records where Go changed the graph', () => {
    // In the others Go's pack leaves the graph JSON as it was; the code it runs there to decide
    // that is what those entries check.
    const changing = runs
      .filter(({ c, index }) => {
        const before = c.stages.find((s) => s.index === index - 1);
        const after = c.stages.find((s) => s.index === index);
        return !isDeepStrictEqual(before?.graph, after?.graph);
      })
      .map(({ c, index }) => `${c.name} ${index}`);
    expect(changing).toEqual([
      'container_escape_6 18',
      'container_escape_7 18',
      'large_nested 18',
      'large_nested 32',
      'routing_through_center 18',
      'simple_container_hierarchy 18',
    ]);
  });
});
