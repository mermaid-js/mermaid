// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/atomicity_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/atomicity_test.go and
// cancellation_test.go (d2 411e9ce52): a failed `Pack` leaves every node and route exactly as
// it was.
//
// Go's probes fail the run from its context, whose `Err` the work guard polls. The port has no
// context, so a probe here is a work guard (`ProbeGuard`) that runs the probe on every unit and
// throws from it; Go's stack probes look for the function on the stack the same way, through
// `Error().stack`. A probe that panics in Go throws here too, so Go's cancel and panic pairs
// are one test each. Not ported: `TestBinPackCanceled` (a context cancelled before the call)
// and route_blocker_cancellation_test.go (the cancellation's location in the message): the port
// has no cancellation.
import { describe, expect, it } from 'vitest';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import type { Node } from '../layoutgraph/node.ts';
import { contextWithTransactionWorkGuard } from '../layoutgraph/run-context.ts';
import {
  addOp,
  clearTransaction,
  commitTransaction,
  newRequestTransaction,
} from '../layoutgraph/transaction.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { newPoint } from '../geo/point.ts';
import { pack, packAtomic, packWithWorkLimit } from './binpack.ts';
import { newWorkGuard } from './guard.ts';
import {
  addTo,
  capturePosition,
  captureRoute,
  positionRestored,
  routeRestored,
  newGraph,
  packContext,
  placedNode,
  pts,
  routeChanged,
  routed,
  routeWithSpareCapacity,
} from './testing/pack-graphs.ts';
import type { RouteSnapshot } from './testing/pack-graphs.ts';

const PROBE = 'packing probe';

/** A `BinPack` guard that runs `probe` on every unit charged, as Go's context is polled. */
class ProbeGuard extends WorkGuard {
  observed = false;

  constructor(private readonly probe: () => boolean) {
    super('BinPack', MAX_ENGINE_WORK_UNITS);
    this.setLimit(1_000_000_000);
  }

  private poll(): void {
    if (this.probe()) {
      this.observed = true;
      throw new Error(PROBE);
    }
  }

  override step(): void {
    super.step();
    this.poll();
  }

  override add(units: number): void {
    super.add(units);
    this.poll();
  }
}

/** Go's stack probes: whether `name` is on the stack. */
const onStack = (name: string) => (): boolean => new Error().stack?.includes(name) === true;

/** Go's `binPackAtomicityGraph`: a routed pair and an isolated node that packing moves. */
function atomicityGraph(): { g: Graph; isolate: Node; edge: Edge } {
  const g = newGraph();
  const from = addTo(g, undefined, placedNode(1, 10, 10, 0, 0));
  const to = addTo(g, undefined, placedNode(2, 10, 10, 500, 500));
  const isolate = addTo(g, undefined, placedNode(3, 10, 10, 1_000, 1_000));
  const edge = routed(
    g,
    from,
    to,
    routeWithSpareCapacity(...pts([10, 5], [250, 5], [250, 505], [500, 505]))
  );
  return { g, isolate, edge };
}

/** Go's `packingMutationProbe`: fires once the node moved or the route changed. */
function mutationProbe(node: Node, route: RouteSnapshot): () => boolean {
  const { x, y } = { ...(node.topLeft as { x: number; y: number }) };
  return () =>
    node.topLeft === undefined ||
    node.topLeft.x !== x ||
    node.topLeft.y !== y ||
    routeChanged(route);
}

describe('pack is atomic', () => {
  it('restores the geometry and routes when the run fails after a move (TestBinPackCancellationRestoresExactGeometryAndRoute, TestBinPackPanicRestoresExactGeometryAndRoute)', () => {
    const { g, isolate, edge } = atomicityGraph();
    const position = capturePosition(isolate);
    const route = captureRoute(edge);
    const guard = new ProbeGuard(mutationProbe(isolate, route));

    expect(() => packAtomic(packContext(), g, undefined, guard)).toThrow(PROBE);

    expect(guard.observed).toBe(true);
    expect(positionRestored(position)).toBe(true);
    expect(routeRestored(route)).toBe(true);
  });

  it('restores a route before the next candidate (TestBinPackCandidateRejectionRestoresRouteBackingBeforeNextCandidate)', () => {
    const { g, edge } = atomicityGraph();
    const original = captureRoute(edge);
    const ctx = contextWithTransactionWorkGuard(packContext(), newWorkGuard(1_000_000));
    const txn = newRequestTransaction(g, ctx, {
      ignoreContainerEscape: true,
      affectEdgeRoutes: true,
    });
    addOp(txn, () => {
      const first = edge.points[0] as { x: number };
      first.x = 999;
      edge.points[0] = newPoint(777, 888);
      edge.points.push(newPoint(500, 500));
      throw new Error('reject first candidate');
    });
    expect(() => commitTransaction(txn)).toThrow('reject first candidate');
    expect(routeRestored(original)).toBe(true);

    clearTransaction(txn);
    let leaked = true;
    addOp(txn, () => {
      leaked = routeChanged(original);
    });
    expect(commitTransaction(txn)).toBeUndefined();
    expect(leaked).toBe(false);
    expect(routeRestored(original)).toBe(true);
  });

  it('restores everything when the work limit stops it after a move (TestBinPackWorkLimitAfterMutationRestoresExactState)', () => {
    const { g, isolate, edge } = atomicityGraph();
    const position = capturePosition(isolate);
    const route = captureRoute(edge);
    // The snapshot and the discovery take less than the whole search, so the limit trips
    // after nodes have been moved away.
    expect(() => packWithWorkLimit(packContext(), g, undefined, 75)).toThrow(
      'TALA BinPack work exceeds limit 75'
    );
    expect(positionRestored(position)).toBe(true);
    expect(routeRestored(route)).toBe(true);
  });

  it('restores everything when the run fails in candidate discovery (TestBinPackCancellationInsideCandidateDiscoveryRestoresExactState)', () => {
    const { g, isolate, edge } = atomicityGraph();
    const position = capturePosition(isolate);
    const route = captureRoute(edge);
    const guard = new ProbeGuard(onStack('placementCandidatesGuarded'));

    expect(() => packAtomic(packContext(), g, undefined, guard)).toThrow(PROBE);

    expect(guard.observed).toBe(true);
    expect(positionRestored(position)).toBe(true);
    expect(routeRestored(route)).toBe(true);
  });

  it('restores everything when the run fails in the route inventory (TestBinPackCancellationInsideRoutedInventoryValidationRestoresExactState)', () => {
    const g = newGraph();
    const nodes = Array.from({ length: 100 }, (_, i) =>
      addTo(g, undefined, placedNode(i + 1, 10, 10, i * 20, 0))
    );
    const first = nodes[0] as Node;
    const last = nodes[99] as Node;
    const edge = routed(g, first, last, routeWithSpareCapacity(...pts([10, 5], [1980, 5])));
    const positions = [capturePosition(first), capturePosition(last)];
    const route = captureRoute(edge);
    const guard = new ProbeGuard(onStack('allEdgesHaveCompleteRoutesGuarded'));

    expect(() => packAtomic(packContext(), g, undefined, guard)).toThrow(PROBE);

    expect(guard.observed).toBe(true);
    for (const p of positions) expect(positionRestored(p)).toBe(true);
    expect(routeRestored(route)).toBe(true);
  });

  it('restores everything when the run fails in the routed container scan (TestBinPackCancellationInsideRoutedContainerRouteScanRestoresExactState)', () => {
    const g = newGraph();
    const container = addTo(g, undefined, placedNode(1, 700, 600, 20, 30));
    container.desiredWidth = 700;
    const first = addTo(g, container, placedNode(2, 20, 20, 80, 90));
    const moving = addTo(g, container, placedNode(3, 20, 20, 40, 130));
    const external = addTo(g, undefined, placedNode(4, 20, 20, 80, -240));
    const routePoints = Array.from({ length: 300 }, (_, i) => newPoint(90, 90 - i));
    const edge = routed(g, first, external, routeWithSpareCapacity(...routePoints));
    edge.style.borderRadius = '0';
    const rootEdge = routed(
      g,
      container,
      external,
      routeWithSpareCapacity(...pts([50, 30], [50, -230]))
    );
    const positions = [container, first, moving].map(capturePosition);
    const size = { width: container.width, height: container.height };
    const routes = [captureRoute(edge), captureRoute(rootEdge)];
    const guard = new ProbeGuard(onStack('routedContainerSegmentStaysInsideShrink'));

    expect(() => packAtomic(packContext(), g, container, guard)).toThrow(PROBE);

    expect(guard.observed).toBe(true);
    for (const p of positions) expect(positionRestored(p)).toBe(true);
    expect({ width: container.width, height: container.height }).toEqual(size);
    for (const r of routes) expect(routeRestored(r)).toBe(true);
  });

  it('puts nodes back in their own point objects (TestBinPackCancellationRestoresState)', () => {
    const g = newGraph();
    const first = addTo(g, undefined, placedNode(1, 10, 10, 0, 0));
    const second = addTo(g, undefined, placedNode(2, 10, 10, 100, 100));
    computeCellSize(g);
    const positions = [capturePosition(first), capturePosition(second)];
    const guard = new ProbeGuard(() => {
      const topLeft = second.topLeft as { x: number; y: number };
      return topLeft.x >= 100000 || topLeft.y >= 100000;
    });

    expect(() => packAtomic(packContext(), g, undefined, guard)).toThrow(PROBE);

    for (const p of positions) expect(positionRestored(p)).toBe(true);
  });

  it('packs the probe graphs when nothing fails', () => {
    const { g, isolate } = atomicityGraph();
    pack(packContext(), g, undefined);
    expect(isolate.topLeft).not.toEqual({ x: 1_000, y: 1_000 });
  });
});
