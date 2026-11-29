// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/transaction_marks_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/transaction_marks_test.go
// (d2 411e9ce52). Go's `beginContainerPass` and its hint overwrites have no counterpart (the
// port keeps no slot hints); the second snapshot is still taken, so the random stream is Go's.
import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/rand.ts';
import { newPoint } from '../geo/point.ts';
import { MAX_TRANSACTION_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { addNewNodeToContainer, addNodeToContainer, connect, newGraph } from './graph.ts';
import type { Graph } from './graph.ts';
import { hasBadOverlapState } from './graph-validation.ts';
import { newNode } from './node.ts';
import type { Node } from './node.ts';
import { newRunContext } from './run-context.ts';
import { containerOverlapBad } from './transaction-marks.ts';
import { newGraphStateSnapshot, updateGraphState } from './transaction-state.ts';
import { newTransaction } from './transaction.ts';

/**
 * Go's `randomContainerGraph`: nested containers with overlapping and separate children, some
 * nodes outside the node list, and some edges.
 */
function randomContainerGraph(rng: GoRand): Graph {
  const graph = newGraph();
  const all: Node[] = [];
  const containers: Node[] = [];
  let id = 1;
  const count = 4 + rng.intn(40);
  for (let i = 0; i < count; i++) {
    const node = newNode(id++, 20 + rng.intn(200), 20 + rng.intn(200));
    node.topLeft = newPoint(rng.intn(1500), rng.intn(1500));
    let parent: Node | undefined;
    if (containers.length > 0 && rng.intn(3) !== 0)
      parent = containers[rng.intn(containers.length)];
    if (rng.intn(6) !== 0) {
      addNewNodeToContainer(graph, parent, node);
    } else {
      // Reachable only through the container map.
      addNodeToContainer(graph, parent, node);
      node.graph = graph;
    }
    all.push(node);
    if (rng.intn(3) === 0) {
      containers.push(node);
      node.isContainer = true;
    }
  }
  for (let i = 0; i < count; i++) {
    const from = all[rng.intn(all.length)] as Node;
    const to = all[rng.intn(all.length)] as Node;
    if (from === to) continue;
    const edge = connect(graph, from, to);
    edge.minWidth = rng.intn(120);
    edge.minHeight = rng.intn(120);
  }
  for (const node of all) {
    if (rng.intn(5) === 0)
      node.margin = { top: rng.intn(40), left: rng.intn(40), bottom: 0, right: 0 };
  }
  return graph;
}

type Outcome = { value: boolean } | { error: string };

function outcome(check: () => boolean): Outcome {
  try {
    return { value: check() };
  } catch (error) {
    return { error: String(error) };
  }
}

describe('the container overlap check', () => {
  // The transaction's set-based check against the graph's: verdict, error and units, for every
  // container of random nested layouts.
  it('matches the graph check', () => {
    let checks = 0;
    let bad = 0;
    for (let seed = 0; seed < 300; seed++) {
      const rng = new GoRand(seed);
      const graph = randomContainerGraph(rng);
      const guard = new WorkGuard('ContainerCheckTest', MAX_TRANSACTION_WORK_UNITS);
      const txn = newTransaction(
        newRunContext('ContainerCheckTest'),
        graph,
        { affectContainers: true },
        guard
      );
      if (rng.intn(2) === 0) updateGraphState(newGraphStateSnapshot(), graph, guard);
      for (const node of graph.nodes) {
        if (rng.intn(4) === 0) (node.topLeft as { x: number }).x += rng.intn(200) - 100;
      }
      for (const container of graph.containers.keys()) {
        if (container?.topLeft === undefined) continue;
        const runGuard = new WorkGuard('ContainerCheckRun', MAX_TRANSACTION_WORK_UNITS);
        txn.guard = runGuard;
        const got = outcome(() => containerOverlapBad(txn, container));
        const legacyGuard = new WorkGuard('ContainerCheckRun', MAX_TRANSACTION_WORK_UNITS);
        const want = outcome(() =>
          hasBadOverlapState(graph, container, txn.priorGraphState, legacyGuard)
        );
        expect(got, `seed ${seed}`).toEqual(want);
        expect(runGuard.used, `seed ${seed}`).toBe(legacyGuard.used);
        checks++;
        if ('value' in want && want.value) bad++;
      }
    }
    expect(checks).toBeGreaterThan(0);
    expect(bad, 'the fixtures never produced an overlapping container').toBeGreaterThan(0);
  });
});
