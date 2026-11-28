/**
 * TALA's route search (#1475) against the oracle: for each routed subgraph of each
 * EdgeRouting stage of the stage cases, every flavor router is made and run as Go's
 * coordinator makes and runs it, and its work, routes and distance are compared with Go's.
 * The OVG it searches is checked by ovg.spec.ts; the stage itself comes with #1476.
 */
import { describe, expect, it } from 'vitest';
import { searchedStages, searchStage } from './harness/route-search-case.ts';
import { loadStageCase, stageCaseIds } from './harness/stage-case.ts';

const cases = stageCaseIds().map(loadStageCase);
const searched = cases.flatMap((c) =>
  searchedStages(c).map((stage) => ({ c, stage, id: `${c.family}/${c.name} stage ${stage.index}` }))
);

describe('route search', () => {
  it('has a record for every routing snapshot', () => {
    expect(searched.length).toBeGreaterThan(0);
    for (const { stage } of searched) expect(stage.routeSearch).toHaveLength(stage.ovg.length);
  });

  it.each(searched)('$id', ({ c, stage }) => {
    expect(searchStage(c, stage)).toStrictEqual(stage.routeSearch);
  });
});
