// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * TALA's route search (#1475) against the oracle: for each routed subgraph of each
 * EdgeRouting stage, every flavor router is made and run as Go's coordinator makes and runs
 * it, and its work, routes and distance are compared with Go's. The stage cases give the
 * stages; the route cases (`generated/routes/`) add edges that end at table columns, which no
 * stage case has. The OVG the routers search is checked by ovg.spec.ts; the stage itself
 * comes with #1476.
 */
import { describe, expect, it } from 'vitest';
import {
  loadRouteCase,
  routeCaseNames,
  searchedStages,
  searchStage,
} from './harness/route-search-case.ts';
import { loadStageCase, stageCaseIds } from './harness/stage-case.ts';

const stageCases = stageCaseIds().map(loadStageCase);
const routeCases = routeCaseNames().map(loadRouteCase);
const searched = [...stageCases, ...routeCases].flatMap((c) =>
  searchedStages(c).map((stage) => ({ c, stage, id: `${c.family}/${c.name} stage ${stage.index}` }))
);

describe('route search', () => {
  it('has a record for every routing snapshot of the stage cases', () => {
    for (const c of stageCases) {
      for (const stage of searchedStages(c)) {
        expect(stage.routeSearch).toHaveLength(stage.ovg.length);
      }
    }
    expect(searched.length).toBeGreaterThan(0);
  });

  it('has route cases with edges at table columns', () => {
    expect(routeCases.map((c) => c.name)).toEqual(
      expect.arrayContaining(['18tables', 'sql_tables', 'tables_slow_edge_routing'])
    );
  });

  it.each(searched)('$id', ({ c, stage }) => {
    expect(searchStage(c, stage)).toStrictEqual(stage.routeSearch);
  });
});
