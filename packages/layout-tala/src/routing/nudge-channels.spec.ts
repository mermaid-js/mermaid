// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/nudge_channels_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/nudge_channels_test.go (d2 411e9ce52).
// Not ported: the cancellation halves of `TestNudgeChannelsRestoresOnCancellationAndWorkLimit`
// and `TestNudgeChannelsOversizedSkipPreservesCancellation` (the port has no context), the
// allocation count of `TestNudgeChannelsSkipsOversizedInputWithoutSnapshotAllocations` (no
// counterpart in JavaScript), `TestNudgeChannelsAdmissionPreservesInputErrors` (nil contexts,
// graphs, nodes and edges cannot be written in the port's types) and the benchmark.

import { describe, expect, it } from 'vitest';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { newNode, setNodeNumColumns, setShape } from '../layoutgraph/node.ts';
import { captureExactRoute, routeChanged } from './coordinator-spec-helpers.ts';
import {
  CHANNEL_EPSILON,
  channelCoordinate,
  channelInputTooLarge,
  channelInventoryIsClosed,
  MAX_CHANNEL_SEGMENTS,
} from './nudge-channels.ts';
import type { ChannelProblem } from './nudge-channels-problem.ts';
import { channelProposalSafe } from './nudge-channels-safety.ts';
import { channelGap, solveChannelGap } from './nudge-channels-solve.ts';
import { nudgeChannelsWithLimit, routingNudgeEdgeChannels } from './nudge-channels-stage.ts';
import {
  captureRouteMutations,
  RouteStageWorkLimitError,
  RouteWorkGuard,
} from './route-stage-guard.ts';
import { SEGMENT_SPACING_BUFFER } from './tuning.ts';

function group(lower: number, upper: number, nodeClearance?: { start: number; end: number }) {
  return { segments: [], position: 0, lower, upper, fixed: false, nodeClearance };
}

describe('solveChannelGap', () => {
  it('solves coupled different intervals (TestChannelGapSolvesCoupledDifferentIntervals)', () => {
    const p: ChannelProblem = {
      groups: [group(0, 120), group(20, 180)],
      arcs: [{ from: 0, to: 1, separate: true }],
    };
    const guard = new RouteWorkGuard('channel test', 10000);
    const at60 = solveChannelGap(p, 60, guard);
    expect(at60).toStrictEqual({ earliest: [60, 120], latest: [60, 120] });
    expect(solveChannelGap(p, 61, guard)).toBeUndefined();
    // Reusing a feasible gap gives feasible midpoints.
    const at20 = solveChannelGap(p, 20, guard);
    expect(at20).toBeDefined();
    const mid = [0, 1].map((i) => (at20!.earliest[i]! + at20!.latest[i]!) / 2);
    expect(channelGap(p, mid)).toBeGreaterThanOrEqual(20);
  });

  it('lets legs of one route meet (TestChannelGapAllowsSamePathLegsToMeet)', () => {
    const p: ChannelProblem = {
      groups: [group(0, 100), group(0, 100)],
      arcs: [{ from: 0, to: 1, separate: false }],
    };
    const solution = solveChannelGap(p, 50, new RouteWorkGuard('channel test', 10000));
    expect(solution).toStrictEqual({ earliest: [50, 50], latest: [50, 50] });
  });

  it('applies node clearance as an absolute bound (TestChannelGapAppliesNodeClearance…)', () => {
    const p: ChannelProblem = { groups: [group(0, 100, { start: 10, end: 30 })], arcs: [] };
    const guard = new RouteWorkGuard('channel clearance test', 100);
    expect(solveChannelGap(p, 30, guard)).toStrictEqual({ earliest: [30], latest: [30] });
    expect(solveChannelGap(p, 31, guard)).toBeUndefined();
  });
});

describe('TestNudgeChannelsDoesNotTradeNodeClearanceForShorterWire', () => {
  for (const initialGap of [21, 60]) {
    it(initialGap === 21 ? 'preserves an existing narrow gap' : 'caps a comfortable gap', () => {
      const g = newGraph();
      const container = newNode(1, 200, 300);
      container.topLeft = newPoint(0, 200);
      addNewNodeToContainer(g, undefined, container);
      const from = newNode(2, 50, 50);
      from.topLeft = newPoint(50, 300);
      addNewNodeToContainer(g, container, from);
      const to = newNode(3, 50, 50);
      to.topLeft = newPoint(400, 300);
      addNewNodeToContainer(g, undefined, to);
      const originalY = container.topLeft.y - initialGap;
      const ceiling = newNode(4, 500, originalY - 10);
      ceiling.topLeft = newPoint(0, 0);
      addNewNodeToContainer(g, undefined, ceiling);
      const e = connect(g, from, to);
      e.points = [
        newPoint(75, 300),
        newPoint(75, originalY),
        newPoint(425, originalY),
        newPoint(425, 300),
      ];
      routingNudgeEdgeChannels(g);
      const gap = container.topLeft.y - e.points[1]!.y;
      expect(gap + CHANNEL_EPSILON).toBeGreaterThanOrEqual(
        Math.min(initialGap, SEGMENT_SPACING_BUFFER)
      );
      if (initialGap < SEGMENT_SPACING_BUFFER) expect(e.points[1]!.y).toBe(originalY);
      else expect(e.points[1]!.y).toBeGreaterThan(originalY);
    });
  }
});

/** Go's `channelZGraph`. */
function channelZGraph(): { g: Graph; e: Edge } {
  const g = newGraph();
  const from = addNode(g, newNode(1, 100, 100));
  from.topLeft = newPoint(0, 0);
  const to = addNode(g, newNode(2, 100, 100));
  to.topLeft = newPoint(300, 200);
  const e = connect(g, from, to);
  e.points = [newPoint(100, 50), newPoint(120, 50), newPoint(120, 250), newPoint(300, 250)];
  return { g, e };
}

function value(p: Point): { x: number; y: number } {
  return { x: p.x, y: p.y };
}

describe('TestNudgeChannelsBalancesFourPointRoutesAndPreservesPorts', () => {
  for (const kind of ['Square', 'Diamond', 'Table']) {
    it(kind, () => {
      const { g, e } = channelZGraph();
      setShape(e.from, kind);
      setShape(e.to, kind);
      if (kind === 'Table') {
        setNodeNumColumns(e.from, 1);
        setNodeNumColumns(e.to, 1);
        e.fromTableColumnIndex = 0;
        e.toTableColumnIndex = 0;
      }
      const first = value(e.points[0]!);
      const last = value(e.points[3]!);
      const from = value(e.from.topLeft!);
      const to = value(e.to.topLeft!);
      routingNudgeEdgeChannels(g);
      expect(
        [e.points[0], e.points[3], e.from.topLeft, e.to.topLeft].map((p) => value(p!))
      ).toStrictEqual([first, last, from, to]);
      expect(Math.abs(e.points[1]!.x - 200)).toBeLessThanOrEqual(CHANNEL_EPSILON);
      expect(Math.abs(e.points[2]!.x - 200)).toBeLessThanOrEqual(CHANNEL_EPSILON);
      expect(e.points[1]!.y).toBe(first.y);
      expect(e.points[2]!.y).toBe(last.y);
      // Settled: a second run changes nothing.
      const before = captureExactRoute(e);
      routingNudgeEdgeChannels(g);
      expect(routeChanged(before)).toBe(false);
    });
  }
});

describe('nudgeEdgeChannels', () => {
  it('keeps shared trunks and unrelated locked routes (TestNudgeChannelsKeepsSharedTrunks…)', () => {
    const { g, e } = channelZGraph();
    const duplicate = connect(g, e.from, e.to);
    duplicate.points = e.points.map(copyPoint);
    const loop = connect(g, e.from, e.from);
    const p = newPoint(50, 50);
    loop.points = [p, p];
    const locked = captureExactRoute(loop);
    routingNudgeEdgeChannels(g);
    expect(routeChanged(locked)).toBe(false);
    expect(e.points.map(value)).toStrictEqual(duplicate.points.map(value));
    expect(Math.abs(e.points[1]!.x - 200)).toBeLessThanOrEqual(CHANNEL_EPSILON);
  });

  it('leaves unbounded outer routes alone (TestNudgeChannelsLeavesUnboundedOuterRoutesAlone)', () => {
    const { g, e } = channelZGraph();
    e.to.topLeft!.x = 0;
    e.points = [newPoint(100, 50), newPoint(160, 50), newPoint(160, 250), newPoint(100, 250)];
    const snapshot = captureExactRoute(e);
    routingNudgeEdgeChannels(g);
    expect(routeChanged(snapshot)).toBe(false);
  });

  it('restores the routes on a work limit (TestNudgeChannelsRestoresOn…WorkLimit)', () => {
    const { g, e } = channelZGraph();
    const snapshot = captureExactRoute(e);
    expect(() => {
      nudgeChannelsWithLimit(g, 1);
    }).toThrow(RouteStageWorkLimitError);
    expect(routeChanged(snapshot)).toBe(false);
  });

  it('skips uninspected external point aliases (TestNudgeChannelsSkipsUninspected…)', () => {
    const { g, e } = channelZGraph();
    const external = newEdge(e.from, e.to);
    external.points = [e.points[1]!, newPoint(120, 150)];
    e.from.edges.push(external);
    const original = captureExactRoute(e);
    const outside = captureExactRoute(external);
    routingNudgeEdgeChannels(g);
    expect(routeChanged(original)).toBe(false);
    expect(routeChanged(outside)).toBe(false);
    const snapshot = captureRouteMutations(g, [], new RouteWorkGuard('t', 1e6));
    expect(channelInventoryIsClosed(g, snapshot, new RouteWorkGuard('t', 1e6))).toBe(false);
  });
});

describe('TestChannelProposalRejectsShortLegAndNewPointContact', () => {
  for (const contact of [false, true]) {
    it(contact ? 'new T contact' : 'short leg', () => {
      const { g, e } = channelZGraph();
      let x = 105.0;
      if (contact) {
        x = 200;
        const other = connect(g, e.from, e.to);
        other.points = [newPoint(200, 150), newPoint(250, 150)];
      }
      const proposal = new Map<Point, Point>([
        [e.points[1]!, newPoint(x, 50)],
        [e.points[2]!, newPoint(x, 250)],
      ]);
      expect(channelProposalSafe(g, proposal, new RouteWorkGuard('channel test', 10000))).toBe(
        false
      );
    });
  }

  it('accepts the centered corridor', () => {
    const { g, e } = channelZGraph();
    const proposal = new Map<Point, Point>([
      [e.points[1]!, newPoint(200, 50)],
      [e.points[2]!, newPoint(200, 250)],
    ]);
    expect(channelProposalSafe(g, proposal, new RouteWorkGuard('channel test', 10000))).toBe(true);
  });
});

/** Go's `oversizedChannelGraph`. */
function oversizedChannelGraph(kind: 'nodes' | 'edges' | 'points'): { g: Graph; e: Edge } {
  const { g, e } = channelZGraph();
  if (kind === 'nodes') {
    while (g.nodes.length <= MAX_CHANNEL_SEGMENTS) {
      const n = addNode(g, newNode(g.nodes.length + 1, 100, 100));
      n.topLeft = newPoint(g.nodes.length * 200, 500);
    }
  } else if (kind === 'edges') {
    while (g.edges.length <= MAX_CHANNEL_SEGMENTS) {
      connect(g, e.from, e.to).points = e.points.map(copyPoint);
    }
  } else {
    while (e.points.length <= MAX_CHANNEL_SEGMENTS) {
      e.points.push(copyPoint(e.points[e.points.length - 1]!));
    }
  }
  return { g, e };
}

describe('TestNudgeChannelsSkipsOversizedInputWithoutSnapshotAllocations', () => {
  for (const kind of ['nodes', 'edges', 'points'] as const) {
    it(kind, () => {
      const { g, e } = oversizedChannelGraph(kind);
      const snapshot = captureExactRoute(e);
      // A one-unit budget cannot validate or snapshot this graph: admission skips it first.
      nudgeChannelsWithLimit(g, 1);
      routingNudgeEdgeChannels(g);
      expect(routeChanged(snapshot)).toBe(false);
    });
  }
});

describe('TestChannelAdmissionBoundary', () => {
  for (const count of [MAX_CHANNEL_SEGMENTS, MAX_CHANNEL_SEGMENTS + 1]) {
    it(`${count}`, () => {
      const nodes = newGraph();
      for (let i = 0; i < count; i++) nodes.nodes.push(newNode(i + 1, 1, 1));
      const edges = newGraph();
      const a = newNode(1, 1, 1);
      for (let i = 0; i < count; i++) edges.edges.push(newEdge(a, a));
      const points = newGraph();
      const long = newEdge(a, a);
      long.points = Array.from({ length: count }, () => newPoint(0, 0));
      points.edges.push(newEdge(a, a), long);
      for (const g of [nodes, edges, points]) {
        expect(channelInputTooLarge(g)).toBe(count > MAX_CHANNEL_SEGMENTS);
      }
    });
  }
});

it('channelCoordinate reads x for a horizontal nudge, else y', () => {
  expect(channelCoordinate(newPoint(1, 2), true)).toBe(1);
  expect(channelCoordinate(newPoint(1, 2), false)).toBe(2);
});
