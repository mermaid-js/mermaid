/**
 * The authored cases (#1497, `generated/authored/`): inputs with what no TALA input has, a
 * direction on the root and on containers, labelled edges, tables and containers in a
 * hierarchy, compact hierarchy spacing and loop clearance (`tools/tala-oracle/inputs/authored/`).
 * Every ported stage runs alone on the oracle's state before it, and the ported stages run
 * chained from the input, as in `stages.spec.ts`; the cases with routing snapshots also check
 * the OVGs and the route search, with the flavor TALA takes in a hierarchy (`TopDownLeftRight`).
 */
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PIPELINE_STAGES } from '@mermaid-js/layout-tala/engine';
import { authoredCaseNames, finalGraph, loadAuthoredCase } from './harness/authored-case.ts';
import { buildStageOVGs, routedStages } from './harness/ovg-case.ts';
import { searchedStages, searchStage } from './harness/route-search-case.ts';
import {
  expectedAfter,
  firstIndexOf,
  goChanged,
  loadPreludes,
  PRELUDES,
  runChain,
  runStageCase,
  stageFileName,
  waitingFor,
} from './harness/stage-case.ts';
import type { StageCase } from './harness/stage-case.ts';

const cases = authoredCaseNames().map(loadAuthoredCase);
const preludes = await loadPreludes(PRELUDES);
const ported = DEFAULT_PIPELINE_STAGES.map((stage, index) => ({ stage, index })).filter(
  ({ stage }) => stage.run !== undefined
);

/** The directions of a case's input: container id to direction. */
const directionsOf = (c: StageCase): Record<string, string> =>
  (expectedAfter(c, -1).graph as { directions?: Record<string, string> }).directions ?? {};

describe('the authored cases', () => {
  it('has the 14 inputs of the #1494 review and the cases for each feature (43)', () => {
    expect(cases.map((c) => c.name)).toEqual([
      'compact_zh4_down',
      'compact_zh4_right',
      'compact_zlh_labels_left',
      'compact_zlh_up',
      'labels_zh4_right',
      'labels_zhs_left',
      'loops_zh4_up',
      'loops_zhs_down',
      'loops_zhs_right',
      'loops_zlh_left',
      'nested_right_down_left',
      'nested_up_left_down',
      'tables_down',
      'tables_right_labels',
      'tables_up',
      'tree_left',
      'tree_up',
      'turn_down',
      'turn_left',
      'turn_right',
      'turn_up',
      'wrap_tree_down_left',
      'wrap_tree_right_up',
      'wrap_zh4_labels_right_down',
      'wrap_zh4_left_left',
      'wrap_zhs_down_right',
      'wrap_zhs_left_up',
      'wrap_zhs_right_down',
      'wrap_zhs_up_left',
      'zh4_down',
      'zh4_labels',
      'zh4_labels_right',
      'zh4_left',
      'zh4_right',
      'zh4_up',
      'zhs_down',
      'zhs_left',
      'zhs_right',
      'zhs_up',
      'zlh_down',
      'zlh_left',
      'zlh_right',
      'zlh_up',
    ]);
  });

  it('gives the root and the containers each of the four directions', () => {
    const seen = new Set<string>();
    for (const c of cases) {
      const entries = Object.entries(directionsOf(c));
      for (const [container, direction] of entries) {
        seen.add(`${container === '0' ? 'root' : 'container'} ${direction}`);
      }
    }
    expect([...seen].sort()).toEqual([
      'container down',
      'container left',
      'container right',
      'container up',
      'root down',
      'root left',
      'root right',
      'root up',
    ]);
  });

  // The tree and turn cases are here for what a hierarchy would take away: trees and a
  // container interior with no source.
  const noHierarchy = (name: string): boolean => /^(tree_|wrap_tree_|turn_)/.test(name);

  it.each(cases.map((c) => [c.name, c] as const))(
    '%s: Go builds a hierarchy and the stage changes the graph, or it has none',
    (name, c) => {
      const built = (finalGraph(c) as { hierarchies?: unknown[] }).hierarchies ?? [];
      expect(goChanged(c, firstIndexOf('PreprocessHierarchies'))).toBe(!noHierarchy(name));
      expect(built).toHaveLength(noHierarchy(name) ? 0 : 1);
    }
  );
});

describe('every ported stage on the authored cases, alone on the oracle state before it', () => {
  for (const { stage, index } of ported) {
    const prelude = preludes.get(stageFileName(stage.name));
    // A stage whose prelude needs an unported stage is left out here; `stages.spec.ts` shows it
    // as skipped, and nothing may wait once every stage is ported.
    if (waitingFor(prelude).length > 0) continue;
    for (const c of cases) {
      it(`${index} ${stage.name} on ${c.name}`, () => {
        const run = runStageCase(c, index, stage, undefined, prelude);
        expect(run.actual).toStrictEqual(run.expected);
      });
    }
  }

  it.each(cases.map((c) => [c.name, c] as const))(
    '%s: the ported stages from Input, chained on one pipeline',
    (_name, c) => {
      for (const step of runChain(c)) {
        expect(step.actual, `${step.index} ${step.name}`).toStrictEqual(step.expected);
      }
    }
  );
});

describe('the engine options of the authored cases', () => {
  const hierarchies = firstIndexOf('PreprocessHierarchies');
  const nodePlacement = firstIndexOf('NodePlacement');
  const withOptions = cases.filter(
    (c) => c.options?.compactSpacing === true || c.options?.loopClearance === true
  );

  it('names the cases that ran with compact spacing and with loop clearance', () => {
    expect(withOptions.map((c) => [c.name, c.options])).toEqual(
      [
        ['compact_zh4_down', true, false],
        ['compact_zh4_right', true, false],
        ['compact_zlh_labels_left', true, false],
        ['compact_zlh_up', true, false],
        ['loops_zh4_up', false, true],
        ['loops_zhs_down', false, true],
        ['loops_zhs_right', false, true],
        ['loops_zlh_left', true, true],
      ].map(([name, compactSpacing, loopClearance]) => [name, { compactSpacing, loopClearance }])
    );
  });

  /** Whether the stage `index` leaves a different state when the case's options are off. */
  const differsWithoutOptions = (c: StageCase, index: number): boolean => {
    const off = runStageCase(
      { ...c, options: { compactSpacing: false, loopClearance: false } },
      index
    );
    return !isDeepStrictEqual(off.actual, off.expected);
  };

  it.each(withOptions.map((c) => [c.name, c] as const))(
    '%s: Go\u2019s placement is matched with the options and not without them',
    (_name, c) => {
      for (const index of [hierarchies, nodePlacement]) {
        const on = runStageCase(c, index);
        expect(on.actual).toStrictEqual(on.expected);
      }
      expect(differsWithoutOptions(c, hierarchies) || differsWithoutOptions(c, nodePlacement)).toBe(
        true
      );
    }
  );

  it('has cases in which each option changes the hierarchy placement itself', () => {
    const changing = withOptions.filter((c) => differsWithoutOptions(c, hierarchies));
    // clearLoopRanks and compact spacing both act inside PreprocessHierarchies.
    expect(changing.some((c) => c.options?.compactSpacing === true)).toBe(true);
    expect(
      changing.some((c) => c.options?.loopClearance === true && c.options.compactSpacing === false)
    ).toBe(true);
  });
});

describe('the routing snapshots of the authored cases', () => {
  const routed = cases.flatMap((c) =>
    routedStages(c).map((stage) => ({ c, stage, id: `${c.name} stage ${stage.index}` }))
  );

  it('has a case at the root and one with a container, both routed in a hierarchy', () => {
    expect([...new Set(routed.map(({ c }) => c.name))]).toEqual([
      'wrap_zh4_left_left',
      'zh4_labels_right',
    ]);
  });

  it.each(routed)('$id: the OVGs', ({ c, stage }) => {
    const { ovgs, guards } = buildStageOVGs(c, stage);
    expect(ovgs).toStrictEqual(stage.ovg);
    expect(guards).toStrictEqual(stage.ovgInputs.map((input) => input.guard));
  });

  const searched = cases.flatMap((c) =>
    searchedStages(c).map((stage) => ({ c, stage, id: `${c.name} stage ${stage.index}` }))
  );

  it.each(searched)('$id: the route search', ({ c, stage }) => {
    expect(searchStage(c, stage)).toStrictEqual(stage.routeSearch);
  });

  it('runs TopDownLeftRight, the only flavor TALA takes when a routed subgraph starts in a hierarchy', () => {
    const flavors = searched.flatMap(({ stage }) =>
      stage.routeSearch.flatMap((search) => search.flavors.map((f) => f.flavor))
    );
    expect(new Set(flavors)).toEqual(new Set(['TopDownLeftRight']));
    expect(flavors.length).toBeGreaterThan(0);
  });
});
