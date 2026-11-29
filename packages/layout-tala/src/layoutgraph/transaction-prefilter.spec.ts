// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/transaction_prefilter_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/transaction_prefilter_test.go
// (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/rand.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import { positionFromString } from '../label/position.ts';
import { syncClusterGeometry } from './cluster-geometry.ts';
import { ROW } from './cluster.ts';
import type { Cluster } from './cluster.ts';
import { INVALID_CANDIDATE } from './errors.ts';
import type { CandidateRejection } from './errors.ts';
import { addNewNodeToContainer, connect, newGraph } from './graph.ts';
import type { Graph } from './graph.ts';
import { moveNodeAbsWithChildren, translate } from './node-overlap.ts';
import { newNode } from './node.ts';
import type { Node } from './node.ts';
import { newRunContext } from './run-context.ts';
import { syncSequenceGeometry } from './sequence-geometry.ts';
import type { Sequence } from './sequence.ts';
import { placementRejected } from './transaction-prefilter.ts';
import {
  addOp,
  clearTransaction,
  commitTransaction,
  newTransaction,
  rollbackTransaction,
  updateTransactionState,
} from './transaction.ts';
import type { Transaction, TransactionOptions } from './transaction.ts';

const POSITIONS = [
  'INSIDE_TOP_CENTER',
  'OUTSIDE_TOP_CENTER',
  'INSIDE_MIDDLE_CENTER',
  'OUTSIDE_BOTTOM_CENTER',
  'OUTSIDE_LEFT_MIDDLE',
].map(positionFromString);

const at = (node: Node): Point => node.topLeft as Point;

function randomNode(
  r: GoRand,
  graph: Graph,
  i: number,
  nodes: Node[],
  depth: Map<Node, number>
): Node {
  const node = newNode(i + 1, 20 + 10 * r.intn(12), 20 + 10 * r.intn(12));
  let parent: Node | undefined;
  if (nodes.length > 0 && r.intn(3) === 0) {
    const candidate = nodes[r.intn(nodes.length)] as Node;
    if ((depth.get(candidate) ?? 0) < 3) parent = candidate;
  }
  if (parent !== undefined) depth.set(node, (depth.get(parent) ?? 0) + 1);
  addNewNodeToContainer(graph, parent, node);
  if (r.intn(5) === 0) {
    node.margin = { top: r.intn(40), bottom: r.intn(40), left: r.intn(40), right: r.intn(40) };
  }
  if (r.intn(8) === 0) {
    node.loopOffsets = new Map([
      [Orientation.Top, r.intn(30)],
      [Orientation.Left, r.intn(30)],
      [Orientation.Right, r.intn(30)],
      [Orientation.Bottom, r.intn(30)],
    ]);
  }
  if (r.intn(4) === 0) {
    const position = POSITIONS[r.intn(POSITIONS.length)] as number;
    node.label = {
      text: 'l',
      position,
      width: 10 + r.intn(100),
      height: 10 + r.intn(30),
      positionFixed: false,
    };
  }
  if (r.intn(12) === 0) node.fixedTopLeft = newPoint(10 * r.intn(5), 10 * r.intn(5));
  return node;
}

/** Leaves on a coarse grid; containers wrap their children, sometimes too tightly. */
function placeNodes(r: GoRand, graph: Graph, nodes: readonly Node[]): void {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i] as Node;
    const children = graph.containers.get(node) ?? [];
    if (children.length === 0) {
      node.topLeft = newPoint(40 * r.intn(30), 40 * r.intn(20));
      continue;
    }
    let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const child of children) {
      minX = Math.min(minX, at(child).x);
      minY = Math.min(minY, at(child).y);
      maxX = Math.max(maxX, at(child).x + child.width);
      maxY = Math.max(maxY, at(child).y + child.height);
    }
    let pad = 10 + 10 * r.intn(3);
    if (r.intn(6) === 0) pad = -5;
    node.topLeft = newPoint(minX - pad, minY - pad);
    node.width = maxX - minX + 2 * pad;
    node.height = maxY - minY + 2 * pad;
    // A container away from its children (a bad state to start from).
    if (r.intn(8) === 0) node.topLeft = newPoint(40 * r.intn(30), 40 * r.intn(20));
  }
}

function addGroup(r: GoRand, graph: Graph, nodes: Node[]): void {
  const vessel = newNode(1000, 10, 10);
  addNewNodeToContainer(graph, undefined, vessel);
  vessel.topLeft = newPoint(40 * r.intn(30), 40 * r.intn(20));
  const members = [newNode(1001, 30, 30), newNode(1002, 40, 20)];
  for (const member of members) {
    member.topLeft = newPoint(at(vessel).x, at(vessel).y);
    member.graph = graph;
  }
  if (r.intn(2) === 0) {
    vessel.isClusterVessel = true;
    const cluster: Cluster = {
      vessel,
      nodes: members,
      graph,
      padding: 10,
      arrangement: ROW,
      desiredArrangement: ROW,
      edgeAbductions: [],
      fixedSize: false,
      container: undefined,
    };
    for (const member of members) member.cluster = cluster;
    graph.clusters.set(vessel, cluster);
    syncClusterGeometry(cluster);
  } else {
    const sequence: Sequence = {
      vessel,
      nodes: members,
      graph,
      edgeAbductions: [],
      container: undefined,
    };
    for (const member of members) member.sequence = sequence;
    graph.sequences.set(vessel, sequence);
    syncSequenceGeometry(sequence);
  }
  nodes.push(vessel);
}

/**
 * Go's `prefilterGraph`: a random nested graph with edges (some with minimum sizes), margins,
 * loop offsets, labels, pinned nodes, overlaps, and sometimes a shared top-left point, a NaN
 * coordinate, a cluster or a sequence.
 */
function prefilterGraph(r: GoRand): Graph {
  const graph = newGraph();
  const count = 4 + r.intn(22);
  const nodes: Node[] = [];
  const depth = new Map<Node, number>();
  for (let i = 0; i < count; i++) nodes.push(randomNode(r, graph, i, nodes, depth));
  placeNodes(r, graph, nodes);
  for (let e = r.intn(2 * count); e > 0; e--) {
    const a = nodes[r.intn(nodes.length)] as Node;
    const b = nodes[r.intn(nodes.length)] as Node;
    if (a === b) continue;
    const edge = connect(graph, a, b);
    if (r.intn(3) === 0) {
      edge.minWidth = 20 + r.intn(100);
      edge.minHeight = 20 + r.intn(100);
    }
  }
  const leaf = (node: Node): boolean => (graph.containers.get(node)?.length ?? 0) === 0;
  if (r.intn(10) === 0) {
    // Two leaves share one top-left point.
    const a = nodes[r.intn(nodes.length)] as Node;
    const b = nodes[r.intn(nodes.length)] as Node;
    if (a !== b && leaf(a) && leaf(b)) b.topLeft = a.topLeft;
  }
  if (r.intn(20) === 0) {
    const victim = nodes[r.intn(nodes.length)] as Node;
    if (leaf(victim)) victim.topLeft = newPoint(Number.NaN, at(victim).y);
  }
  if (r.intn(10) === 0) addGroup(r, graph, nodes);
  return graph;
}

function randomOptions(r: GoRand): TransactionOptions {
  switch (r.intn(4)) {
    case 0:
      return { ignoreContainerEscape: true };
    case 1:
      return { ignoreContainerEscape: true, affectEdgeRoutes: true };
    case 2:
      return { affectContainers: true };
    default:
      return { affectContainers: true, stableStructure: true };
  }
}

/** An outcome of a call that Go ignores the error of. */
function tryIt(fn: () => void): void {
  try {
    fn();
  } catch {
    // Go discards the error (`_ = txn.UpdateState()`).
  }
}

/** The steps before a trial: update, reorder or roll back. */
function perturb(r: GoRand, txn: Transaction, graph: Graph, options: TransactionOptions): void {
  switch (r.intn(10)) {
    case 0:
      tryIt(() => updateTransactionState(txn));
      break;
    case 1:
      if (options.stableStructure !== true && graph.nodes.length > 1) {
        const i = r.intn(graph.nodes.length);
        const j = r.intn(graph.nodes.length);
        [graph.nodes[i], graph.nodes[j]] = [graph.nodes[j] as Node, graph.nodes[i] as Node];
        if (r.intn(2) === 0) tryIt(() => updateTransactionState(txn));
      }
      break;
    case 2:
      rollbackTransaction(txn);
      break;
    default:
  }
}

interface Trial {
  moving: Node[];
  topLefts: Point[];
  op: () => void;
}

/** BinPack's operation: translate a random set of nodes. */
function translateTrial(r: GoRand, graph: Graph): Trial {
  const moving = graph.nodes.filter((node) => node.topLeft !== undefined && r.intn(3) === 0);
  let dx = 40 * (r.intn(21) - 10);
  const dy = 40 * (r.intn(21) - 10);
  if (r.intn(5) === 0) dx += 0.25;
  const topLefts = moving.map((node) => ({ x: at(node).x + dx, y: at(node).y + dy }));
  return { moving, topLefts, op: () => moving.forEach((node) => translate(node, dx, dy)) };
}

/** Transpose's operation: leaves to absolute positions. */
function moveTrial(r: GoRand, graph: Graph): Trial {
  const targets: { node: Node; x: number; y: number }[] = [];
  const topLefts: Point[] = [];
  for (const node of graph.nodes) {
    const leaf = (graph.containers.get(node)?.length ?? 0) === 0;
    if (node.topLeft === undefined || !leaf || node.isClusterVessel || r.intn(4) !== 0) continue;
    const x = 40 * r.intn(30);
    const y = 40 * r.intn(20);
    targets.push({ node, x, y });
    // moveNodeAbsWithChildren's arithmetic.
    let { x: nx, y: ny } = node.topLeft;
    if (!(nx === x && ny === y)) {
      const ddx = x - nx;
      const ddy = y - ny;
      if (!(ddx === 0 && ddy === 0)) {
        nx += ddx;
        ny += ddy;
      }
    }
    topLefts.push({ x: nx, y: ny });
  }
  return {
    moving: targets.map((target) => target.node),
    topLefts,
    op: () => targets.forEach((t) => moveNodeAbsWithChildren(t.node, t.x, t.y)),
  };
}

function commitOutcome(txn: Transaction): CandidateRejection | 'error' | undefined {
  try {
    return commitTransaction(txn);
  } catch {
    return 'error';
  }
}

const counts = { trials: 0, rejections: 0, predictions: 0, units: 0 };

function runSeed(seed: number): void {
  const r = new GoRand(seed);
  const graph = prefilterGraph(r);
  const options = randomOptions(r);
  const ctx = newRunContext('Transaction');
  let txn: Transaction;
  try {
    txn = newTransaction(ctx, graph, options);
  } catch {
    counts.units += ctx.transactionWork.used;
    return;
  }
  // The units after the constructor, then after each trial's commit, as Go's dump reads them.
  let units = ctx.transactionWork.used;
  for (let step = 0; step < 12; step++) {
    perturb(r, txn, graph, options);
    const trial = r.intn(2) === 0 ? translateTrial(r, graph) : moveTrial(r, graph);
    if (trial.moving.length === 0) continue;
    counts.trials++;
    const predicted = placementRejected(txn, trial.moving, trial.topLefts);
    clearTransaction(txn);
    addOp(txn, trial.op);
    const result = commitOutcome(txn);
    units = ctx.transactionWork.used;
    if (predicted) {
      counts.predictions++;
      expect(
        result,
        `seed ${seed} step ${step}: predicted a rejection (${JSON.stringify(options)})`
      ).toBe(INVALID_CANDIDATE);
    }
    if (result === INVALID_CANDIDATE) counts.rejections++;
    if (result === undefined) {
      const after = r.intn(3);
      if (after === 0) rollbackTransaction(txn);
      if (after === 1) tryIt(() => updateTransactionState(txn));
    }
  }
  counts.units += units;
}

describe('PlacementRejected', () => {
  // Whenever it answers true, the trial's Commit rejects. Trials translate random node sets
  // (BinPack's operation) or move random leaves to absolute positions (transpose's), from
  // rollback points, after accepted commits, after UpdateState and after the list reorders.
  it('implies that the commit rejects', { timeout: 120_000 }, () => {
    for (let seed = 1; seed <= 3000; seed++) runSeed(seed);
    expect(counts.predictions, JSON.stringify(counts)).toBeGreaterThanOrEqual(
      Math.trunc(counts.trials / 10)
    );
    // Go's test logs these counts at d2 411e9ce52; equal counts mean every commit decided as
    // Go's did, from the same random graphs (Go's math/rand stream).
    // The units: for each seed, the guard's count after its last commit (after the constructor
    // for the 122 seeds whose constructor fails, in Go and here). Go's run of this loop with one
    // guard per seed, dumped trial by trial at d2 411e9ce52, sums to 3,149,204.
    expect(counts).toEqual({
      trials: 32476,
      rejections: 27720,
      predictions: 15098,
      units: 3149204,
    });
  });

  // A child moved onto its own container (which did not contain or come near it at the
  // rollback point) is not an overlap: the container is its ancestor.
  it('skips ancestors', () => {
    const graph = newGraph();
    const P = newNode(1, 100, 100);
    const p1 = newNode(2, 50, 50);
    addNewNodeToContainer(graph, undefined, P);
    addNewNodeToContainer(graph, P, p1);
    P.topLeft = newPoint(500, 500);
    p1.topLeft = newPoint(0, 0);
    const txn = newTransaction(newRunContext('Transaction'), graph, {
      ignoreContainerEscape: true,
    });
    expect(placementRejected(txn, [p1], [{ x: 520, y: 520 }])).toBe(false);
    addOp(txn, () => translate(p1, 520, 520));
    expect(commitTransaction(txn)).toBeUndefined();
  });

  // After the node list is reordered and the state updated, a sparse Commit reuses the
  // exception index built from the old order. Here the stale entries at both nodes' new
  // positions name the other node's ancestors, so Commit accepts p1 overlapping q1;
  // PlacementRejected must not predict a rejection.
  it('follows the stale exception index', () => {
    const graph = newGraph();
    const Q = newNode(1, 50, 50);
    const P = newNode(2, 50, 50);
    const p1 = newNode(3, 50, 50);
    const q1 = newNode(4, 50, 50);
    addNewNodeToContainer(graph, undefined, Q);
    addNewNodeToContainer(graph, undefined, P);
    addNewNodeToContainer(graph, P, p1);
    addNewNodeToContainer(graph, Q, q1);
    Q.topLeft = newPoint(5000, 5000);
    P.topLeft = newPoint(3000, 3000);
    p1.topLeft = newPoint(0, 0);
    q1.topLeft = newPoint(1000, 0);
    const txn = newTransaction(newRunContext('Transaction'), graph, {
      ignoreContainerEscape: true,
    });
    addOp(txn, () => undefined);
    expect(commitTransaction(txn)).toBeUndefined();
    expect(graph.nodes).toEqual([Q, P, p1, q1]);
    graph.nodes.splice(0, 4, p1, q1, Q, P);
    updateTransactionState(txn);
    const predicted = placementRejected(txn, [p1], [{ x: 1000, y: 0 }]);
    clearTransaction(txn);
    addOp(txn, () => translate(p1, 1000, 0));
    expect(
      commitTransaction(txn),
      'the stale index excepts both directions, so it accepts'
    ).toBeUndefined();
    expect(predicted).toBe(false);
  });
});
