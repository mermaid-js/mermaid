// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/layout_invariants_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/layout_invariants_test.go (d2
// 411e9ce52): TestValidatePlacedNodes. Its TestValidateGridAlignment is in
// node-placement-orthogonal.spec.ts. From proximity/herding_test.go: TestPlaceChildrenOrder and
// TestPlaceChildrenOrderRejectsInvalidInput. Not ported: TestPlaceChildrenOrderPreservesCancellation
// (the port has no cancellation).
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { InvariantError } from '../invariant/errors.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { placeChildrenOrder, validatePlacedNodes } from './node-placement.ts';

/** An abduction that only sets Go's `CurrentFrom` and `CurrentTo`. */
function abduction(from: Node, to: Node): EdgeAbduction {
  return {
    edge: newEdge(from, to),
    originallyFrom: undefined,
    originallyTo: undefined,
    currentFrom: from,
    currentTo: to,
  };
}

describe('validatePlacedNodes', () => {
  it('rejects an unplaced node as a bad state (TestValidatePlacedNodes)', () => {
    const root = newNode(1, 100, 100);
    const placed = newNode(2, 10, 10);
    placed.topLeft = newPoint(0, 0);
    const unplaced = newNode(3, 10, 10);
    expect(() => validatePlacedNodes(root, [placed])).not.toThrow();
    expect(() => validatePlacedNodes(root, [placed, unplaced])).toThrow(InvariantError);
  });
});

describe('placeChildrenOrder', () => {
  it('keeps the children in order when abductions chain them (TestPlaceChildrenOrder)', () => {
    const a = newNode(1, 10, 10);
    const b = newNode(2, 10, 10);
    const c = newNode(3, 10, 10);
    const d = newNode(4, 10, 10);
    const external = newNode(5, 10, 10);
    const got = placeChildrenOrder(
      newRunContext('PlaceChildrenOrder'),
      [a, b, c, d],
      [abduction(b, c), abduction(c, d), abduction(d, external)]
    );
    const want = [a, b, c, d];
    expect(got).toHaveLength(want.length);
    got.forEach((node, index) => expect(node).toBe(want[index]));
  });

  interface Input {
    nodes: (Node | undefined)[];
    edgeAbductions?: (EdgeAbduction | undefined)[];
  }
  const cases: { name: string; input: (node: Node) => Input }[] = [
    { name: 'nil child', input: () => ({ nodes: [undefined] }) },
    { name: 'duplicate child', input: (node) => ({ nodes: [node, node] }) },
    {
      name: 'nil edge abduction',
      input: (node) => ({ nodes: [node], edgeAbductions: [undefined] }),
    },
  ];
  it.each(cases)(
    'rejects a $name as a bad state (TestPlaceChildrenOrderRejectsInvalidInput)',
    ({ input }) => {
      const { nodes, edgeAbductions } = input(newNode(1, 10, 10));
      expect(() =>
        placeChildrenOrder(newRunContext('PlaceChildrenOrder'), nodes, edgeAbductions)
      ).toThrow(InvariantError);
    }
  );
});
