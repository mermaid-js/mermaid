/**
 * TALA's `EdgeRouting` stage (#1476) beyond what stages.spec.ts checks on the stage cases:
 *
 * - the stage's own split of the graph and its choice of nearby nodes give Go's visibility
 *   graphs: the OVG the stage hands its observer after each subgraph is the routing snapshot
 *   the oracle took at the same place;
 * - the stage on the route cases (`generated/routes/`), which have what the stage cases lack:
 *   tables, with edges that end at table columns.
 */
import { describe, expect, it } from 'vitest';
import { deserializeOVG, routeGraph, serializeOVG } from '@mermaid-js/layout-tala/routing';
import type { SerializedOVG } from '@mermaid-js/layout-tala/routing';
import { routedStages } from './harness/ovg-case.ts';
import { loadRouteCase, routeCaseNames } from './harness/route-search-case.ts';
import { loadStageCase, runStageCase, stageCaseIds } from './harness/stage-case.ts';
import type { StageCase } from './harness/stage-case.ts';

const stageCases = stageCaseIds().map(loadStageCase);
const routeCases = routeCaseNames().map(loadRouteCase);

const idOf = (c: StageCase, index: number): string => `${c.family}/${c.name} stage ${index}`;

const routingStages = (c: StageCase) =>
  c.stages
    .filter((stage) => stage.name === 'EdgeRouting')
    .map((stage) => ({ c, index: stage.index, id: idOf(c, stage.index) }));

const snapshotStages = stageCases.flatMap((c) =>
  routedStages(c).map((stage) => ({ c, stage, id: idOf(c, stage.index) }))
);

describe('EdgeRouting', () => {
  it.each(snapshotStages)(
    '$id: the stage builds the OVG of each routing snapshot',
    ({ c, stage }) => {
      const ovgs: SerializedOVG[] = [];
      const pass = { routes: false };
      runStageCase(c, stage.index, {
        name: 'EdgeRouting',
        run: (pipeline) => {
          pass.routes = pipeline.forceReroute || !pipeline.edgeRoutingComplete;
          pipeline.edgeRoutingComplete = routeGraph(pipeline.graph, {
            forceReroute: pipeline.forceReroute,
            routesPreviouslyCompleted: pipeline.edgeRoutingComplete,
            // JSON, read back, JSON again, as the engine takes its snapshots.
            observer: (ovg) => ovgs.push(serializeOVG(deserializeOVG(serializeOVG(ovg)))),
          });
        },
      });
      // A second pass that finds every route complete builds nothing; Go's pipeline then still
      // holds the snapshots of the first pass.
      expect(ovgs).toStrictEqual(pass.routes ? stage.ovg : []);
    }
  );

  it.each(routeCases.flatMap(routingStages))('$id: the stage on a route case', ({ c, index }) => {
    const run = runStageCase(c, index);
    expect(run.actual).toStrictEqual(run.expected);
  });
});
