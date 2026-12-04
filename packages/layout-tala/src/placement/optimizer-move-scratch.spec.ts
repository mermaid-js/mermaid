// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_search3_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_search3_test.go (d2
// 411e9ce52): `TestMoveScratchMatchesAllocatingHelpers`. The scratch's walk, capture, candidate
// movement, move and swap run against `optimizerDescendants`, `captureOptimizerNodePositions`,
// Go's test helpers `captureOptimizerCandidateMovement` and `withOptimizerPositionsSwapped`
// (test_helpers_test.go, ported below) and `optimizerMoveNodeAbs`, on identical graphs.
//
// Go's graphs sometimes hold a nil container child. The random graphs here have none (a TS
// record cannot hold one): the draw is made and ignored, and the nil child has a test of its own
// below.
// cspell:ignore Intn
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { ROW } from '../layoutgraph/cluster.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import { addNewNodeToContainer, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { OptimizationWorkGuard } from '../limits/optimization.ts';
import { OptimizerCandidateMovement } from './candidate-movement.ts';
import {
  captureOptimizerNodePositions,
  optimizerDescendants,
  optimizerLeaf,
  optimizerMoveNodeAbs,
  withOptimizerLeavesSwapped,
} from './optimization-guard.ts';
import { OptimizerMoveScratch } from './optimizer-move-scratch.ts';
import { restoreNodePositions } from './types.ts';
import type { NodePositionSnapshot } from './types.ts';

/** Go's `grouping.CreateVessel` and `grouping.AddCluster` for a top-level row of members. */
function addRowCluster(g: Graph, members: Node[], id: number): Node {
  const vessel = newNode(id, 0, 0);
  vessel.isClusterVessel = true;
  members.sort((a, b) => (a.topLeft?.x ?? 0) - (b.topLeft?.x ?? 0));
  const cluster: Cluster = {
    vessel,
    nodes: members,
    arrangement: ROW,
    desiredArrangement: ROW,
    graph: g,
    edgeAbductions: [],
    padding: 0,
    fixedSize: false,
    container: undefined,
  };
  addNewNodeToContainer(g, undefined, vessel);
  g.clusters.set(vessel, cluster);
  for (const member of members) member.cluster = cluster;
  const top = g.containers.get(undefined) ?? [];
  g.containers.set(
    undefined,
    top.filter((child) => child.cluster !== cluster)
  );
  g.nodes = g.nodes.filter((node) => !members.includes(node));
  for (const member of members) member.container = undefined;
  vessel.topLeft = newPoint(0, 0);
  return vessel;
}

/**
 * Go's `nestedMoveGraph` without nil children: nested containers, maybe a cluster vessel and a
 * sequence vessel, every node placed unless `unplaced` unplaces one.
 */
function nestedMoveGraph(random: GoRand, unplaced: boolean): Node[] {
  const g = newGraph();
  let id = 1;
  const all: Node[] = [];
  const add = (container: Node | undefined): Node => {
    const node = newNode(id, 10 + random.intn(60), 10 + random.intn(40));
    id++;
    node.topLeft = newPoint(random.intn(40) * 10 - 200 + random.intn(3) / 4, 0);
    node.topLeft.y = random.intn(40) * 10 - 200;
    addNewNodeToContainer(g, container, node);
    all.push(node);
    return node;
  };
  for (let i = 0, tops = 2 + random.intn(4); i < tops; i++) {
    const top = add(undefined);
    for (let k = 0, children = random.intn(4); k < children; k++) {
      const child = add(top);
      for (let j = 0, grand = random.intn(3); j < grand; j++) add(child);
    }
  }
  if (random.intn(2) === 0) {
    const vessel = addRowCluster(g, [add(undefined), add(undefined)], id);
    id++;
    all.push(vessel);
  }
  if (random.intn(3) === 0) {
    const vessel = add(undefined);
    const nodes = [add(undefined), add(undefined), add(undefined)];
    g.sequences.set(vessel, { vessel, nodes, graph: g, edgeAbductions: [], container: undefined });
  }
  if (unplaced) (all[random.intn(all.length)] as Node).topLeft = undefined;
  return all;
}

/** Go's test helper `captureOptimizerCandidateMovement`. */
function captureCandidateMovement(
  node: Node,
  guard: OptimizationWorkGuard
): OptimizerCandidateMovement {
  const before = guard.used;
  const positions = captureOptimizerNodePositions([node], guard);
  return new OptimizerCandidateMovement(positions, guard.used - before - positions.length);
}

/** Go's test helper `withOptimizerPositionsSwapped`. */
function withPositionsSwapped(
  nodeA: Node,
  nodeB: Node,
  guard: OptimizationWorkGuard,
  fn: () => void
): void {
  if (optimizerLeaf(nodeA) && optimizerLeaf(nodeB)) {
    withOptimizerLeavesSwapped(nodeA, nodeB, guard, fn);
    return;
  }
  const before = guard.used;
  const snapshots = captureOptimizerNodePositions([nodeA, nodeB], guard);
  const captureWork = guard.used - before;
  try {
    const a = nodeA.topLeft;
    const b = nodeB.topLeft;
    if (a === undefined || b === undefined) {
      throw new Error(`TALA ${guard.location} cannot swap unpositioned nodes`);
    }
    for (let i = 0; i < captureWork; i++) guard.step();
    const ax = a.x;
    const ay = a.y;
    optimizerMoveNodeAbs(nodeA, b.x, b.y, guard);
    optimizerMoveNodeAbs(nodeB, ax, ay, guard);
    fn();
  } finally {
    restoreNodePositions(snapshots);
  }
}

function bits(v: number): string {
  return Object.is(v, -0) ? '-0' : String(v);
}

/** Go's `allPositions`, as exact values. */
function allPositions(nodes: readonly Node[]): string {
  return nodes
    .map((n) => (n.topLeft === undefined ? 'nil' : `${bits(n.topLeft.x)},${bits(n.topLeft.y)}`))
    .join(';');
}

/** Go's `snapshotsString` with the pointers stripped. */
function snapshotsString(snapshots: readonly NodePositionSnapshot[]): string {
  return snapshots
    .map(
      (s) =>
        `${String(s.node.id)} ${s.topLeft.pointer === undefined ? 'nil' : 'ptr'} ${bits(s.topLeft.value.x)},${bits(s.topLeft.value.y)}`
    )
    .join(';');
}

function ids(nodes: readonly Node[]): string {
  return nodes.map((n) => String(n.id)).join(',');
}

/** The value of `fn` as text, or its error's message. */
function run(fn: () => string): string {
  try {
    return fn();
  } catch (error) {
    return (error as Error).message;
  }
}

/** One operation's parameters, drawn as Go draws them from `randomA`. */
interface Operation {
  kind: number;
  i: number;
  j: number;
  limit: number;
  dx: number;
  dy: number;
}

function drawOperation(random: GoRand, count: number): Operation {
  const kind = random.intn(5);
  const i = random.intn(count);
  const j = random.intn(count);
  let limit = Number.MAX_SAFE_INTEGER;
  if (random.intn(3) === 0) limit = random.intn(40);
  const dx = (random.intn(9) - 4) * 10;
  const dy = (random.intn(9) - 4) * 10;
  return { kind, i, j, limit, dx, dy };
}

/** Runs one operation on both graphs: the scratch's result and the helpers'. */
function compareOperation(
  scratch: OptimizerMoveScratch,
  random: GoRand,
  op: Operation,
  graphs: { a: Node[]; b: Node[] }
): [string, string] | undefined {
  const { a, b } = graphs;
  const [ai, aj, bi, bj] = [a[op.i], a[op.j], b[op.i], b[op.j]] as [Node, Node, Node, Node];
  const guardA = new OptimizationWorkGuard('LocalOptimize', op.limit);
  const guardB = new OptimizationWorkGuard('LocalOptimize', op.limit);
  let got: string;
  let want: string;
  switch (op.kind) {
    case 0:
      got = run(() => ids(scratch.descendantsInto(ai, guardA)));
      want = run(() => ids(optimizerDescendants(bi, guardB)));
      break;
    case 1: {
      const two = 1 + random.intn(2);
      got = run(() => snapshotsString(scratch.captureInto([ai, aj].slice(0, two), guardA)));
      want = run(() =>
        snapshotsString(captureOptimizerNodePositions([bi, bj].slice(0, two), guardB))
      );
      break;
    }
    case 2: {
      const movement = (m: OptimizerCandidateMovement): string =>
        `${snapshotsString(m.positions)} ${String(m.descendantWork)}`;
      got = run(() => movement(scratch.candidateMovement(ai, guardA)));
      want = run(() => movement(captureCandidateMovement(bi, guardB)));
      break;
    }
    case 3: {
      const at = ai.topLeft;
      const bt = bi.topLeft;
      if (at === undefined || bt === undefined) return undefined;
      got = run(() => {
        scratch.moveAbs(ai, at.x + op.dx, at.y + op.dy, guardA);
        return 'ok';
      });
      want = run(() => {
        optimizerMoveNodeAbs(bi, bt.x + op.dx, bt.y + op.dy, guardB);
        return 'ok';
      });
      break;
    }
    default: {
      const failCallback = random.intn(4) === 0;
      const swap = (
        nodes: Node[],
        fn: (x: Node, y: Node, g: OptimizationWorkGuard, cb: () => void) => void,
        x: Node,
        y: Node,
        guard: OptimizationWorkGuard
      ): string => {
        let inside = '';
        const error = run(() => {
          fn(x, y, guard, () => {
            inside = allPositions(nodes);
            if (failCallback) throw new Error('callback');
          });
          return '<nil>';
        });
        return `${inside} ${error}`;
      };
      got = swap(a, (x, y, g, cb) => scratch.withPositionsSwapped(x, y, g, cb), ai, aj, guardA);
      want = swap(b, withPositionsSwapped, bi, bj, guardB);
    }
  }
  got += ` units ${String(guardA.used)} positions ${allPositions(a)}`;
  want += ` units ${String(guardB.used)} positions ${allPositions(b)}`;
  return [got, want];
}

describe('optimizer move scratch', () => {
  it('matches the allocating helpers (TestMoveScratchMatchesAllocatingHelpers)', () => {
    const scratch = new OptimizerMoveScratch();
    let failures = 0;
    let operations = 0;
    for (let trial = 0; trial < 400; trial++) {
      const seed = 1300 + trial;
      const build = (): { random: GoRand; all: Node[] } => {
        const random = new GoRand(seed);
        const unplaced = random.intn(6) === 0;
        random.intn(8); // Go's nil-child draw.
        return { random, all: nestedMoveGraph(random, unplaced) };
      };
      const { random, all: a } = build();
      const { all: b } = build();
      for (let op = 0; op < 12; op++) {
        const result = compareOperation(scratch, random, drawOperation(random, a.length), { a, b });
        if (result === undefined) continue;
        operations++;
        const [got, want] = result;
        expect(got, `trial ${trial} op ${op}`).toBe(want);
        if (got.includes('TALA')) failures++;
      }
    }
    expect(operations).toBeGreaterThan(0);
    expect(failures).toBeGreaterThan(0);
  });

  // Go's push reports a nil child ("found a nil descendant") after its step.
  it('reports a nil container child as the scratch does (TestMoveScratchMatchesAllocatingHelpers, nil child)', () => {
    const g = newGraph();
    const parent = newNode(1, 10, 10);
    parent.topLeft = newPoint(0, 0);
    addNewNodeToContainer(g, undefined, parent);
    const child = newNode(2, 10, 10);
    child.topLeft = newPoint(0, 0);
    addNewNodeToContainer(g, parent, child);
    expect(isContainerNode(parent)).toBe(true);
    g.containers.get(parent)?.push(undefined as unknown as Node);
    const unlimited = (): OptimizationWorkGuard =>
      new OptimizationWorkGuard('LocalOptimize', Number.MAX_SAFE_INTEGER);
    expect(() => new OptimizerMoveScratch().descendantsInto(parent, unlimited())).toThrow(
      'TALA LocalOptimize found a nil descendant'
    );
    expect(() => optimizerDescendants(parent, unlimited())).toThrow(
      'TALA LocalOptimize found a nil descendant'
    );
  });

  it('checks whether a node descendants stay outside a candidate list (descendantsOutside)', () => {
    const g = newGraph();
    const container = newNode(1, 20, 20);
    const child = newNode(2, 10, 10);
    const outsider = newNode(3, 10, 10);
    addNewNodeToContainer(g, undefined, container);
    addNewNodeToContainer(g, container, child);
    addNewNodeToContainer(g, undefined, outsider);
    const scratch = new OptimizerMoveScratch();
    expect(
      scratch.descendantsOutside(container, [
        { node: container },
        { node: outsider },
        { node: undefined },
      ])
    ).toBe(true);
    expect(scratch.descendantsOutside(container, [{ node: child }])).toBe(false);
    expect(scratch.descendantsOutside(newNode(4, 10, 10), [{ node: outsider }])).toBe(false);
  });
});
