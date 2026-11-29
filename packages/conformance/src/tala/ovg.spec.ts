// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * TALA's orthogonal visibility graph (#1474) against the oracle's routing snapshots: for each
 * EdgeRouting stage of the stage cases, each routed subgraph's OVG is built from the oracle's
 * state before the stage and the subgraph it recorded, and compared with the snapshot the
 * stage took, node for node and edge for edge, and the build guard's counts after each with
 * the oracle's. The route search that runs on the OVG comes
 * with #1475; the stage itself with #1476.
 */
import { describe, expect, it } from 'vitest';
import { buildStageOVGs, routedStages } from './harness/ovg-case.ts';
import { loadStageCase, stageCaseIds } from './harness/stage-case.ts';

const cases = stageCaseIds().map(loadStageCase);
const routed = cases.flatMap((c) =>
  routedStages(c).map((stage) => ({ c, stage, id: `${c.family}/${c.name} stage ${stage.index}` }))
);

describe('OVG snapshots', () => {
  it('has the inputs of every routing snapshot', () => {
    expect(routed.length).toBeGreaterThan(0);
    for (const c of cases) {
      for (const stage of c.stages) {
        const ovg = stage.ovg ?? [];
        const inputs = (stage as { ovgInputs?: readonly unknown[] }).ovgInputs ?? [];
        expect(inputs.length, `${c.name} stage ${stage.index}`).toBe(ovg.length);
      }
    }
  });

  it.each(routed)('$id', ({ c, stage }) => {
    const { ovgs, guards } = buildStageOVGs(c, stage);
    expect(ovgs).toStrictEqual(stage.ovg);
    // The build charges what Go's charges: work, nodes, edges and candidates, after each
    // subgraph. This stands in for Go's four `…CountedMatchesStepped` tests.
    expect(guards).toStrictEqual(stage.ovgInputs.map((input) => input.guard));
  });
});
