// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * TALA's `EdgeRouting` stage (#1476) beyond what stages.spec.ts checks on the stage cases:
 *
 * - the stage's own split of the graph and its choice of nearby nodes give Go's visibility
 *   graphs: the OVG the stage hands its observer after each subgraph is the routing snapshot
 *   the oracle took at the same place;
 * - the same on the route cases (`generated/routes/`), against the OVGs built from what the
 *   oracle recorded of Go's subgraphs and nearby nodes;
 * - the stage on the route cases, which have what the stage cases lack: tables, with edges that
 *   end at table columns, and self-loops on every shape.
 */
import { describe, expect, it } from 'vitest';
import { deserializeOVG, routeGraph, serializeOVG } from '@mermaid-js/layout-tala/routing';
import type { SerializedOVG } from '@mermaid-js/layout-tala/routing';
import { buildStageOVGs, routedStages } from './harness/ovg-case.ts';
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

const routedRouteStages = routeCases.flatMap((c) =>
  routedStages(c).map((stage) => ({ c, stage, id: idOf(c, stage.index) }))
);

/**
 * Runs the stage at `index` of `c` and gives the OVG it hands its observer after each subgraph,
 * as the engine takes its snapshots (JSON, read back, JSON again), and whether the pass routes:
 * a second pass that finds every route complete builds nothing.
 */
function observedOVGs(c: StageCase, index: number): { ovgs: SerializedOVG[]; routes: boolean } {
  const ovgs: SerializedOVG[] = [];
  const pass = { routes: false };
  runStageCase(c, index, {
    name: 'EdgeRouting',
    run: (pipeline) => {
      pass.routes = pipeline.forceReroute || !pipeline.edgeRoutingComplete;
      pipeline.edgeRoutingComplete = routeGraph(pipeline.graph, {
        forceReroute: pipeline.forceReroute,
        routesPreviouslyCompleted: pipeline.edgeRoutingComplete,
        observer: (ovg) => {
          ovgs.push(serializeOVG(deserializeOVG(serializeOVG(ovg))));
        },
      });
    },
  });
  return { ovgs, routes: pass.routes };
}

describe('EdgeRouting', () => {
  it.each(snapshotStages)(
    '$id: the stage builds the OVG of each routing snapshot',
    ({ c, stage }) => {
      const { ovgs, routes } = observedOVGs(c, stage.index);
      // After a pass that builds nothing, Go's pipeline still holds the first pass's snapshots.
      expect(ovgs).toStrictEqual(routes ? stage.ovg : []);
    }
  );

  // The route cases have no routing snapshots, but they say what Go built each OVG from
  // (`ovgInputs`: the subgraph and the nearby nodes Go chose). The stage chooses its nearby
  // nodes from each subgraph's bounds, which include the loop offsets: in
  // `self_edges_all_shapes`, 22 subgraphs of one node with three loops each, that choice
  // decides every OVG.
  it.each(routedRouteStages)(
    "$id: the stage's own split and nearby nodes give the OVGs of Go's inputs",
    ({ c, stage }) => {
      const { ovgs, routes } = observedOVGs(c, stage.index);
      expect(ovgs).toStrictEqual(routes ? buildStageOVGs(c, stage).ovgs : []);
    }
  );

  it.each(routeCases.flatMap(routingStages))('$id: the stage on a route case', ({ c, index }) => {
    const run = runStageCase(c, index);
    expect(run.actual).toStrictEqual(run.expected);
  });
});
