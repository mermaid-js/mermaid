// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/gapreduction_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/gapreduction_test.go (d2 411e9ce52):
// every test. Go's `withTestLogger` context is a plain run context here.
// cspell:ignore gapreduction
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { nodeCovers } from '../layoutgraph/labeling-access.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { newRequestTransaction } from '../layoutgraph/transaction.ts';
import type { Transaction } from '../layoutgraph/transaction.ts';
import { IDEAL_GAP_SIZE } from '../placementcost/index.ts';
import {
  FORWARD_DIRECTION,
  HORIZONTAL_AXIS,
  INVALID_AXIS,
  INVALID_DIRECTION,
  VERTICAL_AXIS,
} from './axis.ts';
import type { LayoutAxis, TraversalDirection } from './axis.ts';
import { placementGapNormalization } from './gapreduction.ts';
import { normalizeGaps } from './stages.ts';

function placed(graph: Graph, id: number, width: number, height: number, x: number, y: number) {
  const node = newNode(id, width, height);
  node.topLeft = newPoint(x, y);
  addNode(graph, node);
  return node;
}

/** Go's `mustNewTransaction`: a request transaction made with its own context. */
function mustNewTransaction(graph: Graph): Transaction {
  return newRequestTransaction(graph, newRunContext('Transaction'), { affectContainers: true });
}

function normalize(
  ctx: RunContext,
  graph: Graph,
  axis: LayoutAxis,
  direction: TraversalDirection = FORWARD_DIRECTION
): void {
  const txn = mustNewTransaction(graph);
  try {
    placementGapNormalization(ctx, graph.nodes, txn, graph, {
      axis,
      direction,
      costTxn: undefined,
    });
  } catch {
    // Go ignores the error: `_, _ = gapNormalization(...)`.
  }
}

const tl = (node: Node) => node.topLeft as { x: number; y: number };

describe('gapNormalization', () => {
  it('pulls a connected node to the ideal gap (TestGapNormalizationBasic)', () => {
    const graph = newGraph();
    const a = placed(graph, 1, 10, 10, 0, 0);
    const b = placed(graph, 2, 10, 10, 1000, 0);
    connect(graph, a, b);

    normalize(newRunContext('GapNormalization'), graph, HORIZONTAL_AXIS);

    expect(tl(b).x).toBe(tl(a).x + a.width + IDEAL_GAP_SIZE);
  });

  it.each([
    ['missing axis', INVALID_AXIS, FORWARD_DIRECTION],
    ['missing direction', HORIZONTAL_AXIS, INVALID_DIRECTION],
  ] as const)(
    'rejects incomplete options: %s (TestGapNormalizationRejectsIncompleteOptions)',
    (_name, axis, direction) => {
      const graph = newGraph();
      const ctx = newRunContext('GapNormalization');
      const txn = mustNewTransaction(graph);
      expect(() =>
        placementGapNormalization(ctx, [], txn, graph, { axis, direction, costTxn: undefined })
      ).toThrow(/GapNormalization requires a/);
    }
  );

  it('normalizes one axis after the other (TestGapNormalizationBothDirections)', () => {
    const graph = newGraph();
    const a = placed(graph, 1, 10, 10, 0, 0);
    const b = placed(graph, 2, 10, 10, 1000, 0);
    const c = placed(graph, 3, 10, 10, 1000, 1000);
    connect(graph, a, b);
    const ctx = newRunContext('GapNormalization');

    normalize(ctx, graph, HORIZONTAL_AXIS);
    normalize(ctx, graph, VERTICAL_AXIS);

    expect(tl(b).x).toBe(tl(a).x + a.width + IDEAL_GAP_SIZE);
    expect(tl(b).y).toBe(0);
    expect(tl(c).x).toBe(1000);
    expect(tl(c).y).toBe(1000);
  });

  it('moves a connected subgraph together (TestGapNormalizationMovesConnectedSubgraphTogether)', () => {
    const graph = newGraph();
    const a = placed(graph, 1, 10, 100, 0, 0);
    const b = placed(graph, 2, 10, 10, 1000, 0);
    const c = placed(graph, 3, 10, 10, 2000, 0);
    connect(graph, a, b);
    connect(graph, a, c);
    connect(graph, b, c);
    const originalBCGap = tl(c).x - tl(b).x;

    normalize(newRunContext('GapNormalization'), graph, HORIZONTAL_AXIS);

    expect(tl(b).x).toBe(tl(a).x + a.width + IDEAL_GAP_SIZE);
    expect(originalBCGap).toBe(1000);
    expect(tl(c).x - tl(b).x).toBe(originalBCGap);
  });
});

describe('NormalizeGaps with containers', () => {
  it('keeps the children inside their container (TestGapNormalizationWithContainer)', () => {
    const graph = newGraph();
    const a = placed(graph, 1, 10, 100, 100, 100);
    const b = placed(graph, 2, 10, 10, 1000, 100);
    const c = placed(graph, 3, 2000, 3000, 0, 0);
    connect(graph, a, b);
    graph.containers = new Map<Node | undefined, Node[]>([
      [undefined, [c]],
      [c, [a, b]],
    ]);

    normalizeGaps(newRunContext('GapNormalization'), graph);

    expect(tl(a).x).toBe(100);
    expect(tl(a).y).toBe(100);
    expect(tl(b).x).toBe(tl(a).x + a.width + IDEAL_GAP_SIZE);
    expect(tl(c).x).toBe(0);
    expect(tl(c).y).toBe(0);
    expect(c.width).toBe(2000);
    expect(c.height).toBe(3000);
    expect(nodeCovers(c, a)).toBe(true);
    expect(nodeCovers(c, b)).toBe(true);
  });

  it('pushes a node out of an expanded container (TestGapContainerExpansionPushing)', () => {
    const graph = newGraph();
    const a = placed(graph, 1, 10, 10, 100, 100);
    const b = placed(graph, 2, 30, 30, 90, 90);
    const c = placed(graph, 3, 10, 10, 130, 90);
    graph.containers = new Map<Node | undefined, Node[]>([
      [undefined, [b, c]],
      [b, [a]],
    ]);

    normalizeGaps(newRunContext('GapNormalization'), graph);

    const overlaps = tl(c).x >= tl(b).x && tl(c).x <= tl(b).x + b.width;
    expect(overlaps).toBe(false);
  });
});
