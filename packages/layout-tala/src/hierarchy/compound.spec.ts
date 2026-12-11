// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/compound_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/compound_test.go (d2 411e9ce52).
// `TestCompoundCancellationRollsBackGeometryAndMembership` cancels the context when the
// container block first moves; the port has no context, so the same moment is caught by a hook
// on the block's point that throws once, as in atomicity.spec.ts. Go compares graph JSON (graphjson.Serialize) before and after a skipped
// candidate; graph JSON is test-only in the conformance package, so this spec compares a
// snapshot of what PlaceCompound may change: every node's box, container and hierarchy level,
// every edge's ends, and the containers.
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { addNewNodeToContainer, direction, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { doesOverlapExact, surrounds } from '../layoutgraph/node-overlap.ts';
import { hierarchyLevel } from '../layoutgraph/node-routing.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { WorkGuard } from '../limits/work.ts';
import { compoundInterfaceScore, orderCompoundInterfaces } from './compound-order.ts';
import { placeCompound } from './compound.ts';
import type { CompoundBlock, CompoundInterface } from './compound.ts';
import { disconnect, newHierarchyWithLevels } from './testing/discovery-graphs.ts';
import { connectForward } from './testing/placement-graphs.ts';

const OUTER_FLOW = [
  [0, 2],
  [0, 3],
  [1, 3],
  [2, 4],
  [3, 5],
] as const;

/** Go's `compoundTestGraph`: six blocks in a row, the fourth a container of two. */
function compoundTestGraph(): { g: Graph; outer: Node[]; children: Node[] } {
  const g = newGraph();
  const outer: Node[] = [];
  for (let i = 0; i < 6; i++) {
    const n = newNode(i + 1, 120, 90);
    n.topLeft = newPoint(i * 400, 300);
    addNewNodeToContainer(g, undefined, n);
    outer.push(n);
  }
  for (const [from, to] of OUTER_FLOW) connectForward(g, outer[from]!, outer[to]!);
  const container = outer[3]!;
  container.width = 300;
  container.height = 220;
  const children = [newNode(7, 80, 50), newNode(8, 80, 50)];
  children.forEach((n, i) => {
    n.topLeft = newPoint(container.topLeft!.x + 40 + i * 120, container.topLeft!.y + 60 + i * 60);
    addNewNodeToContainer(g, container, n);
  });
  connectForward(g, children[0]!, children[1]!);
  // A real boundary edge must keep its descendant endpoint after composition.
  connectForward(g, children[1]!, outer[5]!);
  g.directions.set(container, Orientation.Right);
  return { g, outer, children };
}

function offsetFrom(n: Node, block: Node): Point {
  return { x: n.topLeft!.x - block.topLeft!.x, y: n.topLeft!.y - block.topLeft!.y };
}

/** Whether `a` comes before `b` along `flow`, with a gap. */
function before(a: Node, b: Node, flow: Orientation): boolean {
  const [at, bt] = [a.topLeft!, b.topLeft!];
  if (flow === Orientation.Bottom) return at.y + a.height < bt.y;
  if (flow === Orientation.Top) return bt.y + b.height < at.y;
  if (flow === Orientation.Left) return bt.x + b.width < at.x;
  return at.x + a.width < bt.x;
}

/** What PlaceCompound may change, as plain data. */
function snapshot(g: Graph): unknown {
  return {
    nodes: g.nodes.map((n) => ({
      id: n.id,
      topLeft: n.topLeft === undefined ? undefined : copyPoint(n.topLeft),
      size: [n.width, n.height],
      container: n.container?.id,
      level: n.hierarchy === undefined ? undefined : hierarchyLevel(n),
      levelCount: n.hierarchy?.levelCount,
    })),
    edges: g.edges.map((e) => [e.from.id, e.to.id]),
    containers: [...g.containers].map(([c, children]) => [c?.id, children.map((n) => n.id)]),
  };
}

class Cancelled extends Error {}

describe('compound_test.go', () => {
  describe('TestCompoundPreservesDetailedInteriorsAndOuterDirection', () => {
    for (const flow of [Orientation.Bottom, Orientation.Top, Orientation.Left, Orientation.Right]) {
      it(String(flow), () => {
        const { g, outer, children } = compoundTestGraph();
        g.directions.set(undefined, flow);
        const inner = newHierarchyWithLevels(
          new Map([
            [children[0]!, 0],
            [children[1]!, 1],
          ])
        );
        for (const child of children) child.hierarchy = inner;
        const offsets = children.map((n) => offsetFrom(n, outer[3]!));
        const endpoints = new Map(g.edges.map((e) => [e, [e.from, e.to]] as const));
        expect(placeCompound(newRunContext('test'), g, new GoRand(1))).toBe(true);
        children.forEach((n, i) => {
          expect(offsetFrom(n, outer[3]!)).toEqual(offsets[i]);
          expect(n.hierarchy).toBe(inner);
          expect(hierarchyLevel(n)).toBe(i);
          expect(surrounds(outer[3], n, 0)).toBe(true);
        });
        expect(direction(g, outer[3])).toBe(Orientation.Right);
        for (const e of g.edges) {
          expect(e.from).toBe(endpoints.get(e)![0]);
          expect(e.to).toBe(endpoints.get(e)![1]);
        }
        for (const [a, b] of OUTER_FLOW) expect(before(outer[a]!, outer[b]!, flow)).toBe(true);
        outer.forEach((a, i) => {
          for (const b of outer.slice(i + 1)) expect(doesOverlapExact(a, b)).toBe(false);
        });
      });
    }
  });

  describe('TestCompoundKeepsFixedAndDisconnectedGraphsUnchanged', () => {
    for (const kind of ['fixed descendant', 'disconnected', 'no internal edges']) {
      it(kind, () => {
        const { g, children } = compoundTestGraph();
        if (kind === 'fixed descendant') {
          children[0]!.fixedTopLeft = copyPoint(children[0]!.topLeft!);
        } else if (kind === 'disconnected') {
          const n = newNode(20, 50, 50);
          n.topLeft = newPoint(4000, 100);
          addNewNodeToContainer(g, undefined, n);
        } else {
          // `disconnect` changes `g.edges`: walk a copy.
          const edges = [...g.edges];
          for (const e of edges) {
            if (e.from === children[0] && e.to === children[1]) disconnect(g, e);
          }
        }
        const beforeState = snapshot(g);
        expect(placeCompound(newRunContext('test'), g, undefined)).toBe(false);
        expect(snapshot(g)).toEqual(beforeState);
      });
    }
  });

  it('TestCompoundOrderingUsesBoundaryOffsets', () => {
    const g = newGraph();
    const h = newHierarchy();
    h.levelCount = 2;
    const add = (id: number, x: number, y: number, w: number, level: number): CompoundBlock => {
      const n = newNode(id, w, 60);
      n.topLeft = newPoint(x, y);
      addNewNodeToContainer(g, undefined, n);
      n.hierarchy = h;
      h.levels.set(n, level);
      return { original: n, proxy: n, members: [] };
    };
    const source = add(1, 0, 0, 200, 0);
    const left = add(2, 0, 200, 40, 1);
    const right = add(3, 160, 200, 40, 1);
    const edges: CompoundInterface[] = [
      { from: source, to: left, fromOffset: { x: 180, y: 0 }, toOffset: { x: 20, y: 0 } },
      { from: source, to: right, fromOffset: { x: 20, y: 0 }, toOffset: { x: 20, y: 0 } },
    ];
    const guard = new WorkGuard('compound ordering test', 10000);
    expect(compoundInterfaceScore(edges, false, guard).crossings).toBe(1);
    orderCompoundInterfaces([source, left, right], edges, false, guard);
    expect(compoundInterfaceScore(edges, false, guard).crossings).toBe(0);
    expect(left.proxy.topLeft!.x).toBeGreaterThan(right.proxy.topLeft!.x);
  });
  it('TestCompoundCancellationRollsBackGeometryAndMembership', () => {
    const { g, outer } = compoundTestGraph();
    const beforeState = snapshot(g);
    const hierarchies = new Map(g.nodes.map((n) => [n, n.hierarchy]));
    const positions = new Map(g.nodes.map((n) => [n, n.topLeft]));
    // Go's cancelAfterCompoundMove: cancelled once the container block leaves its place.
    const moved = outer[3]!.topLeft!;
    let x = moved.x;
    let fired = false;
    Object.defineProperty(moved, 'x', {
      configurable: true,
      enumerable: true,
      get: () => x,
      set: (value: number) => {
        x = value;
        if (!fired) {
          fired = true;
          throw new Cancelled('canceled');
        }
      },
    });
    expect(() => placeCompound(newRunContext('test'), g, undefined)).toThrow(Cancelled);
    expect(fired).toBe(true);
    expect(snapshot(g)).toEqual(beforeState);
    for (const n of g.nodes) {
      expect(n.topLeft).toBe(positions.get(n));
      expect(n.hierarchy).toBe(hierarchies.get(n));
    }
  });
});
