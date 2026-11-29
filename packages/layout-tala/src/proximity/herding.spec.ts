// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/proximity), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/proximity (d2 411e9ce52): herding_test.go
// (`TestGroupSheep`, `TestGroupNestedSheep`, `TestGroupClusterSheep`,
// `TestAssignHerdVirality`, `TestUseBothSides`, `TestRandomHerdVirality`,
// `TestApplyVirallyRejectsConflictingOrientations`,
// `TestAssignHerdsRejectsUnindexedUncleChildren`, `TestAssignHerdsReconcilesOverlappingGroups`)
// and proximity_test.go (`TestSyncHerdFencesUsesGraphBounds`).
//
// `TestPlaceChildrenOrder` and `TestPlaceChildrenOrderRejectsInvalidInput` test
// `placement.PlaceChildrenOrder` and are ported in placement/node-placement.spec.ts.
// `TestPlaceChildrenOrderPreservesCancellation` is not ported: the port has no cancellation.
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { InvariantError } from '../invariant/errors.ts';
import { ROW } from '../layoutgraph/cluster.ts';
import type { Cluster, EdgeAbduction } from '../layoutgraph/cluster.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import {
  newHerdAssignment,
  oppositeSidePairCount,
  pairOppositeSide,
  sameSidePairCount,
} from '../layoutgraph/herding.ts';
import type { HerdAssignment, Node } from '../layoutgraph/node.ts';
import { newNode } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import {
  applyVirally,
  assignHerds,
  canUseBothSides,
  groupSheep,
  syncHerdFences,
} from './herding.ts';

const ctx = () => newRunContext('herding test');

/** Go's `&layoutgraph.EdgeAbduction{...}` literal: fields left out are nil. */
function abduction(fields: Partial<EdgeAbduction>): EdgeAbduction {
  return {
    edge: undefined as unknown as Edge,
    originallyFrom: undefined,
    originallyTo: undefined,
    currentFrom: undefined,
    currentTo: undefined,
    ...fields,
  };
}

/** Go's `{OriginallyFrom: from, OriginallyTo: to, CurrentTo: current}`. */
const toCousin = (from: Node, to: Node, current: Node): EdgeAbduction =>
  abduction({ originallyFrom: from, originallyTo: to, currentTo: current });

/** Go's `g.Containers = …` followed by `SetContainer(true)` on every key. */
function setContainers(graph: Graph, containers: [Node, Node[]][]): void {
  graph.containers = new Map(containers);
  for (const [container] of containers) container.isContainer = true;
}

/** A cousin inside a new uncle, both with Go's id 6. */
function cousinIn(uncleWidth = 10, uncleHeight = 10): { cousin: Node; uncle: Node } {
  const cousin = newNode(6, 5, 5);
  const uncle = newNode(6, uncleWidth, uncleHeight);
  cousin.container = uncle;
  return { cousin, uncle };
}

function herd(orientation: Orientation): HerdAssignment {
  const assignment = newHerdAssignment();
  assignment.orientation = orientation;
  return assignment;
}

/** Every node has a herd assignment with the first one's orientation. */
function expectSameOrientation(nodes: Node[]): void {
  const want = nodes[0]?.herdAssignment?.orientation;
  expect(want).toBeDefined();
  for (const node of nodes) expect(node.herdAssignment?.orientation).toBe(want);
}

describe('groupSheep', () => {
  it('groups children by uncle (TestGroupSheep)', () => {
    const g = newGraph();
    const container = newNode(0, 1000, 1000);
    const [a, b, c, d, e] = [1, 2, 3, 4, 5].map((id) => newNode(id, 5, 5)) as [
      Node,
      Node,
      Node,
      Node,
      Node,
    ];
    a.topLeft = newPoint(10, 10);
    b.topLeft = newPoint(20, 10);
    c.topLeft = newPoint(30, 10);
    d.topLeft = newPoint(30, 20);
    e.topLeft = newPoint(20, 20);
    for (const node of [container, a, b, c, d, e]) addNode(g, node);
    const ab = cousinIn();
    const bOnly = cousinIn();
    const cd = cousinIn();
    // Uncle with no children have no grouping
    const eUncle = newNode(6, 5, 5);
    const abductions = [
      toCousin(a, ab.cousin, ab.uncle),
      toCousin(b, ab.cousin, ab.uncle),
      toCousin(b, bOnly.cousin, bOnly.uncle),
      toCousin(c, cd.cousin, cd.uncle),
      toCousin(d, cd.cousin, cd.uncle),
      toCousin(e, eUncle, eUncle),
    ];
    setContainers(g, [
      [container, [a, b, c, d, e]],
      [ab.uncle, [ab.cousin]],
      [bOnly.uncle, [bOnly.cousin]],
      [cd.uncle, [cd.cousin]],
    ]);
    const { grouped } = groupSheep(ctx(), g, container, abductions);
    expect(grouped.get(ab.uncle)).toEqual([a, b]);
    expect(grouped.get(bOnly.uncle)).toEqual([b]);
    expect(grouped.get(cd.uncle)).toEqual([c, d]);
    expect(grouped.get(eUncle) ?? []).toHaveLength(0);
  });

  it('groups a nested child by its direct ancestor (TestGroupNestedSheep)', () => {
    const g = newGraph();
    const container = newNode(0, 1000, 1000);
    const child = newNode(1, 100, 100);
    const grandChild = newNode(2, 5, 5);
    child.topLeft = newPoint(10, 10);
    grandChild.topLeft = newPoint(20, 10);
    grandChild.container = child;
    child.container = container;
    for (const node of [container, child, grandChild]) addNode(g, node);
    const { cousin, uncle } = cousinIn();
    setContainers(g, [
      [container, [child]],
      [child, [grandChild]],
      [uncle, [cousin]],
    ]);
    const { grouped } = groupSheep(ctx(), g, container, [toCousin(grandChild, cousin, uncle)]);
    expect(grouped.get(uncle)).toEqual([child]);
  });

  it('groups a cluster member by its vessel (TestGroupClusterSheep)', () => {
    const g = newGraph();
    const container = newNode(0, 1000, 1000);
    const normalChild = newNode(1, 5, 5);
    const clusterNodeA = newNode(1, 5, 5);
    const clusterNodeB = newNode(1, 5, 5);
    const vessel = newNode(1, 5, 5);
    // What Go's `grouping.AddCluster` does with a fresh vessel and members outside the graph.
    const cluster = { vessel, nodes: [clusterNodeA, clusterNodeB], arrangement: ROW } as Cluster;
    addNewNodeToContainer(g, undefined, vessel);
    for (const node of cluster.nodes) node.cluster = cluster;
    g.containers.set(undefined, []);
    g.clusters.set(vessel, cluster);
    normalChild.topLeft = newPoint(10, 10);
    vessel.topLeft = newPoint(20, 10);
    normalChild.container = container;
    vessel.container = container;
    for (const node of [container, normalChild, vessel]) addNode(g, node);
    const { cousin, uncle } = cousinIn();
    setContainers(g, [
      [container, [normalChild, vessel]],
      [uncle, [cousin]],
    ]);
    const { grouped } = groupSheep(ctx(), g, container, [
      toCousin(clusterNodeA, cousin, uncle),
      toCousin(normalChild, cousin, uncle),
    ]);
    const got = grouped.get(uncle) ?? [];
    expect(got).toHaveLength(2);
    expect(got).toContain(vessel);
    expect(got).toContain(normalChild);
  });
});

describe('assignHerds', () => {
  it('spreads placed sides to unplaced groups (TestAssignHerdVirality)', () => {
    const g = newGraph();
    const container = newNode(0, 1000, 1000);
    // x and y have initial assignments; a, b and c inherit them.
    const [x, y, a, b, c] = [1, 1, 1, 1, 1].map((id) => newNode(id, 5, 5)) as [
      Node,
      Node,
      Node,
      Node,
      Node,
    ];
    for (const node of [x, y, a, b, c]) node.container = container;
    for (const node of [container, x, y, a, b, c]) addNode(g, node);
    const placed = cousinIn();
    placed.cousin.topLeft = newPoint(8, 8);
    placed.cousin.herdAssignment = herd(Orientation.Right);
    const unplaced = cousinIn();
    const abductions = [
      toCousin(x, placed.cousin, placed.uncle),
      toCousin(y, placed.cousin, placed.uncle),
      ...[x, y, a, b, c].map((n) => toCousin(n, unplaced.cousin, unplaced.uncle)),
    ];
    setContainers(g, [
      [container, [x, y, a, b, c]],
      [placed.uncle, [placed.cousin]],
      [unplaced.uncle, [unplaced.cousin]],
    ]);
    assignHerds(ctx(), g, container, abductions);
    expectSameOrientation([x, y, a, b, c]);
  });

  it('pairs on the other side when one side is taken (TestUseBothSides)', () => {
    const g = newGraph();
    const container = newNode(0, 1000, 1000);
    const x = newNode(1, 5, 5);
    const y = newNode(1, 5, 5);
    x.container = container;
    y.container = container;
    for (const node of [container, x, y]) addNode(g, node);
    // Tall, so both sides usable
    const { cousin, uncle } = cousinIn(10, 30);
    cousin.topLeft = newPoint(8, 8);
    expect(canUseBothSides(uncle, Orientation.Right)).toBe(true);
    cousin.herdAssignment = herd(Orientation.Right);
    pairOppositeSide(cousin.herdAssignment, newNode(1, 1, 1));
    const abductions = [toCousin(x, cousin, uncle), toCousin(y, cousin, uncle)];
    setContainers(g, [
      [container, [x, y]],
      [uncle, [cousin]],
    ]);
    assignHerds(ctx(), g, container, abductions);
    expect(sameSidePairCount(cousin.herdAssignment)).toBe(1);

    // Reset with no pairings, we should get opposite side paired
    cousin.herdAssignment = herd(Orientation.Right);
    assignHerds(ctx(), g, container, abductions);
    expect(oppositeSidePairCount(cousin.herdAssignment)).toBe(1);
    expect(sameSidePairCount(cousin.herdAssignment)).toBe(0);
  });

  it('gives every pair one side through a common uncle (TestRandomHerdVirality)', () => {
    const g = newGraph();
    const container = newNode(0, 1000, 1000);
    const sheep = [1, 1, 1, 1, 1, 1].map((id) => newNode(id, 5, 5));
    for (const node of sheep) node.container = container;
    for (const node of [container, ...sheep]) addNode(g, node);
    const [aGroup, bGroup, cGroup, common] = [cousinIn(), cousinIn(), cousinIn(), cousinIn()] as [
      ReturnType<typeof cousinIn>,
      ReturnType<typeof cousinIn>,
      ReturnType<typeof cousinIn>,
      ReturnType<typeof cousinIn>,
    ];
    const abductions = [
      ...sheep.map((n, i) => {
        const group = [aGroup, bGroup, cGroup][Math.floor(i / 2)] as ReturnType<typeof cousinIn>;
        return toCousin(n, group.cousin, group.uncle);
      }),
      ...sheep.map((n) => toCousin(n, common.cousin, common.uncle)),
    ];
    setContainers(g, [
      [container, sheep],
      ...[aGroup, bGroup, cGroup, common].map((u): [Node, Node[]] => [u.uncle, [u.cousin]]),
    ]);
    assignHerds(ctx(), g, container, abductions);
    expectSameOrientation(sheep);

    for (const n of g.nodes) n.herdAssignment = undefined;
    // Reorder
    aGroup.uncle.id = -2;
    bGroup.uncle.id = -3;
    common.uncle.id = -1;
    assignHerds(ctx(), g, container, abductions);
    expectSameOrientation(sheep);
  });

  it('rejects an uncle without indexed children (TestAssignHerdsRejectsUnindexedUncleChildren)', () => {
    const g = newGraph();
    const root = newNode(1, 100, 100);
    const a = newNode(2, 10, 10);
    const b = newNode(3, 10, 10);
    const uncle = newNode(4, 100, 100);
    uncle.isContainer = true;
    const cousinA = newNode(5, 10, 10);
    const cousinB = newNode(6, 10, 10);
    cousinA.container = uncle;
    cousinB.container = uncle;
    g.containers.set(root, [a, b]);
    expect(() =>
      assignHerds(ctx(), g, root, [toCousin(a, cousinA, uncle), toCousin(b, cousinB, uncle)])
    ).toThrow(InvariantError);
  });
});

describe('applyVirally', () => {
  it('rejects conflicting orientations (TestApplyVirallyRejectsConflictingOrientations)', () => {
    const uncle = newNode(1, 10, 10);
    const left = newNode(2, 10, 10);
    const right = newNode(3, 10, 10);
    left.herdAssignment = herd(Orientation.Left);
    right.herdAssignment = herd(Orientation.Right);
    expect(() => applyVirally(ctx(), [uncle], new Map([[uncle, [left, right]]]))).toThrow(
      InvariantError
    );
  });
});

describe('syncHerdFences', () => {
  it('uses the graph bounds (TestSyncHerdFencesUsesGraphBounds)', () => {
    const graph = newGraph();
    const top = newNode(1, 10, 10);
    const right = newNode(2, 10, 10);
    top.topLeft = newPoint(20, 30);
    right.topLeft = newPoint(100, 80);
    top.herdAssignment = herd(Orientation.Top);
    right.herdAssignment = herd(Orientation.Right);
    addNode(graph, top);
    addNode(graph, right);
    syncHerdFences(graph);
    expect(top.herdAssignment.val).toBe(30);
    expect(right.herdAssignment.val).toBe(110);
  });
});

describe('assignHerds with overlapping groups (TestAssignHerdsReconcilesOverlappingGroups)', () => {
  it.each([
    ['opposing preferences with a shared side', true, true, Orientation.Bottom, Orientation.Top],
    ['later constraint selects the shared side', true, false, Orientation.Bottom, Orientation.Top],
    [
      'later constraint overrides the first preference',
      true,
      false,
      Orientation.Top,
      Orientation.Bottom,
    ],
    [
      'incompatible sides leave the connected herd free',
      false,
      false,
      Orientation.Bottom,
      Orientation.NONE,
    ],
  ] as const)('%s', (_name, firstWide, lastWide, lastOrientation, want) => {
    const g = newGraph();
    const root = newNode(0, 100, 100);
    const children = [1, 2, 3].map((id) => newNode(id, 10, 10)) as [Node, Node, Node];
    const [a, b, c] = children;
    root.isContainer = true;
    g.containers.set(root, children);
    for (const node of children) node.container = root;
    const first = newNode(4, 100, 100);
    const last = newNode(5, 100, 100);
    if (firstWide) first.width = 300;
    if (lastWide) last.width = 300;
    first.isContainer = true;
    last.isContainer = true;
    const firstCousin = newNode(6, 10, 10);
    const lastCousin = newNode(7, 10, 10);
    firstCousin.container = first;
    lastCousin.container = last;
    g.containers.set(first, [firstCousin]);
    g.containers.set(last, [lastCousin]);
    for (const cousin of [firstCousin, lastCousin]) {
      cousin.topLeft = newPoint(0, 0);
      cousin.herdAssignment = newHerdAssignment();
      // Both flexible uncles prefer the same side as their cousin.
      pairOppositeSide(cousin.herdAssignment, newNode(8, 10, 10));
    }
    (firstCousin.herdAssignment as HerdAssignment).orientation = Orientation.Top;
    (lastCousin.herdAssignment as HerdAssignment).orientation = lastOrientation;

    // The shared child joins {a, b} and {b, c}. Previously b's side could change while
    // handling last, leaving it different from a.
    assignHerds(ctx(), g, root, [
      toCousin(a, firstCousin, first),
      toCousin(b, firstCousin, first),
      toCousin(b, lastCousin, last),
      toCousin(c, lastCousin, last),
    ]);
    for (const node of children) {
      if (want === Orientation.NONE) expect(node.herdAssignment).toBeUndefined();
      else expect(node.herdAssignment?.orientation).toBe(want);
    }
    // Provisional choices must not count as pairs when the complete herd cannot use them, or
    // bias unrelated herds placed later.
    const wantFirstSame = want === Orientation.Top ? 1 : 0;
    const wantLastSame = (want as Orientation) === lastOrientation ? 1 : 0;
    expect(sameSidePairCount(firstCousin.herdAssignment as HerdAssignment)).toBe(wantFirstSame);
    expect(sameSidePairCount(lastCousin.herdAssignment as HerdAssignment)).toBe(wantLastSame);
  });
});
