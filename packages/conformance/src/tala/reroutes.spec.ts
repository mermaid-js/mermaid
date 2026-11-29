// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * TALA's reroute of chosen edges (#1476) against the oracle: `routeAdditionalEdgesWithLimits`
 * on a laid-out graph, with every other edge's route kept as an obstacle. Each selection's
 * routes and the OVG build guard's counts are Go's, with the node labels and without them.
 * In the hand-made case (`tools/tala-oracle/cases/`) a node label changes a route: the routers
 * go round placed node labels here, and nowhere else.
 */
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { loadRerouteCase, reroute, rerouteCaseNames } from './harness/reroute-case.ts';

const cases = rerouteCaseNames().map(loadRerouteCase);
const selections = cases.flatMap((c) =>
  c.selections.map((selection) => ({
    c,
    selection,
    id: `${c.family}/${c.name}, ${selection.select}`,
  }))
);

describe('reroutes', () => {
  it('has loops, containers, tables and a case made for node labels', () => {
    expect(cases.map((c) => c.name)).toEqual(
      expect.arrayContaining([
        'large_nested',
        'node_label_detour',
        'self_edges_large',
        'sql_tables',
      ])
    );
  });

  it.each(selections)('$id', ({ c, selection }) => {
    const { guard, routes } = reroute(c, selection, false);
    expect(routes).toStrictEqual(selection.routes);
    expect(guard).toStrictEqual(selection.guard);
  });

  it.each(selections)('$id, without node labels', ({ c, selection }) => {
    expect(reroute(c, selection, true).routes).toStrictEqual(selection.withoutNodeLabels);
  });

  it('has a case in which a node label changes a route', () => {
    const changed = selections.filter(
      ({ c, selection }) =>
        c.family === 'cases' && !isDeepStrictEqual(selection.routes, selection.withoutNodeLabels)
    );
    expect(changed.map(({ id }) => id)).toContain('cases/node_label_detour, all');
  });
});
