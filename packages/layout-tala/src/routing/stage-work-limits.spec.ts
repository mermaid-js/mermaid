// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/nudge_channels_test.go and
// shortcut_routes_test.go), Copyright 2022 Terrastruct Inc.

// The work limits of the two post-processing stages that carry on past theirs (review of
// #1501): Go's `NudgeEdgeChannels` and `ShortcutEdgeRoutes` swallow `errRouteStageWorkLimit`
// (nudge_channels.go, shortcut_routes.go, d2 411e9ce52), so the drawing comes back as it was
// and without an error. No graph a spec can build comes near the real 50,000,000 units, so this
// file runs with a stage budget of `STAGE_BUDGET` (a mock of `MAX_ROUTE_STAGE_WORK_UNITS`; the
// rest of route-stage-guard.ts is the real module). Both graphs use more than that. Then each
// stage's limit is swept: below the units a run takes, `nudgeChannelsWithLimit` and
// `shortcutRoutesWithLimit` throw and leave every route as it was, point objects and values,
// also after a route moved; at the units it takes, the run completes. The unit counts are the
// port's, which charges a snapshot per point where Go charges per slot of capacity (D777,
// D781).

import { describe, expect, it, vi } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import { captureExactRoute, routeChanged } from './coordinator-spec-helpers.ts';
import {
  nudgeChannelsGuarded,
  nudgeChannelsWithLimit,
  routingNudgeEdgeChannels,
} from './nudge-channels-stage.ts';
import {
  MAX_ROUTE_STAGE_WORK_UNITS,
  RouteStageWorkLimitError,
  RouteWorkGuard,
  runAtomicRouteStageWithGuard,
} from './route-stage-guard.ts';
import type * as RouteStageGuard from './route-stage-guard.ts';
import {
  routingShortcutEdgeRoutes,
  shortcutRoutesGuarded,
  shortcutRoutesWithLimit,
} from './shortcut-routes.ts';

/** The stage budget of this file: below what either graph takes. */
const STAGE_BUDGET = 190;

vi.mock('./route-stage-guard.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof RouteStageGuard>()),
  MAX_ROUTE_STAGE_WORK_UNITS: 190,
}));

function place(g: Graph, id: number, x: number, y: number): void {
  const node = newNode(id, 100, 100);
  node.topLeft = newPoint(x, y);
  addNewNodeToContainer(g, undefined, node);
}

/** Go's `channelZGraph` (nudge_channels_test.go): a Z route that nudging centers. */
function channelZGraph(): { g: Graph; e: Edge } {
  const g = newGraph();
  place(g, 1, 0, 0);
  place(g, 2, 300, 200);
  const e = connect(g, g.nodes[0]!, g.nodes[1]!);
  e.points = [newPoint(100, 50), newPoint(120, 50), newPoint(120, 250), newPoint(300, 250)];
  return { g, e };
}

/** Go's `shortcutTestGraph` (shortcut_routes_test.go): a four-bend monotone staircase. */
function shortcutTestGraph(): { g: Graph; e: Edge } {
  const g = newGraph();
  place(g, 1, 0, 200);
  place(g, 2, 500, 0);
  const e = connect(g, g.nodes[0]!, g.nodes[1]!);
  const xy = [100, 250, 200, 250, 200, 150, 400, 150, 400, 50, 500, 50];
  e.points = xy.flatMap((v, i) => (i % 2 === 0 ? [newPoint(v, xy[i + 1]!)] : []));
  return { g, e };
}

const stages = [
  {
    name: 'NudgeEdgeChannels',
    make: channelZGraph,
    guarded: nudgeChannelsGuarded,
    withLimit: nudgeChannelsWithLimit,
    stage: routingNudgeEdgeChannels,
  },
  {
    name: 'ShortcutEdgeRoutes',
    make: shortcutTestGraph,
    guarded: shortcutRoutesGuarded,
    withLimit: shortcutRoutesWithLimit,
    stage: routingShortcutEdgeRoutes,
  },
] as const;

/** The units a whole run of the stage takes on a fresh graph, and that it changes the route. */
function unitsOf(stage: (typeof stages)[number]): number {
  const { g, e } = stage.make();
  const before = captureExactRoute(e);
  const guard = new RouteWorkGuard(stage.name, Number.MAX_SAFE_INTEGER);
  runAtomicRouteStageWithGuard(g, [], guard, (gu) => {
    stage.guarded(g, gu);
  });
  expect(routeChanged(before)).toBe(true);
  return guard.used;
}

describe.each(stages)('the $name work limit', (stage) => {
  it('swallows the stage budget: the drawing comes back unchanged, without an error', () => {
    expect(MAX_ROUTE_STAGE_WORK_UNITS).toBe(STAGE_BUDGET);
    expect(unitsOf(stage)).toBeGreaterThan(STAGE_BUDGET);
    const { g, e } = stage.make();
    const before = captureExactRoute(e);
    // The stage budget is passed: the limited run throws, the stage itself does not.
    expect(() => stage.withLimit(stage.make().g, STAGE_BUDGET)).toThrow(RouteStageWorkLimitError);
    expect(() => stage.stage(g)).not.toThrow();
    expect(routeChanged(before)).toBe(false);
  });

  it('throws below the units a run takes and restores every route, and completes at them', () => {
    const units = unitsOf(stage);
    for (let limit = 1; limit < units; limit++) {
      const { g, e } = stage.make();
      const before = captureExactRoute(e);
      expect(() => stage.withLimit(g, limit), `limit ${limit}`).toThrow(RouteStageWorkLimitError);
      expect(routeChanged(before), `limit ${limit}`).toBe(false);
    }
    const { g, e } = stage.make();
    const before = captureExactRoute(e);
    stage.withLimit(g, units);
    expect(routeChanged(before)).toBe(true);
  });
});
