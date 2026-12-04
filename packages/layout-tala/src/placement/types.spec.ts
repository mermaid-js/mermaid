// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/sort_exact_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/sort_exact_test.go (d2 411e9ce52):
// TestSortSliceExactMatchesSortSlice and TestSnapshotNodePositionsDedup. Go's `sort.Slice` is
// `sortSlice` (go-sort), and `rand.New(rand.NewSource(seed))` is `new GoRand(seed)`, so the trials
// are Go's.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { sortSlice } from '../go-sort/sort.ts';
import { snapshotHolds } from './compaction.ts';
import { placementSortSliceExact, snapshotNodePositionsContext, snapshotPointer } from './types.ts';
import type { NodePositionSnapshot } from './types.ts';

interface Item {
  key: number;
  id: number;
}

function randomItems(random: GoRand): Item[] {
  const items: Item[] = [];
  const n = random.intn(80);
  for (let i = 0; i < n; i++) {
    const kind = random.intn(10);
    let key: number;
    if (kind === 0) key = NaN;
    else if (kind === 1) key = -0;
    else key = random.intn(12);
    items.push({ key, id: i });
  }
  return items;
}

/** `snapshotNodePositionsContext` before the list/set change, Go's reference. */
function referenceSnapshotNodePositions(
  nodes: readonly (Node | undefined)[]
): NodePositionSnapshot[] {
  const seen = new Set<Node>();
  const snapshots: NodePositionSnapshot[] = [];
  for (const node of nodes) {
    if (node === undefined || seen.has(node)) continue;
    seen.add(node);
    snapshots.push({ node, topLeft: snapshotPointer(node.topLeft) });
  }
  return snapshots;
}

function randomNodes(random: GoRand): { pool: Node[]; nodes: (Node | undefined)[] } {
  const pool: Node[] = [];
  const size = 1 + random.intn(90);
  for (let i = 0; i < size; i++) {
    const node = newNode(i + 1, 4, 4);
    if (random.intn(5) !== 0) node.topLeft = newPoint(random.intn(50), random.intn(50));
    pool.push(node);
  }
  const nodes: (Node | undefined)[] = [];
  const count = random.intn(150);
  for (let i = 0; i < count; i++) {
    if (random.intn(12) === 0) nodes.push(undefined);
    else nodes.push(pool[random.intn(pool.length)]);
  }
  return { pool, nodes };
}

describe('placementSortSliceExact', () => {
  it("leaves sort.Slice's order, NaN keys and ties included (TestSortSliceExactMatchesSortSlice)", () => {
    const random = new GoRand(5);
    for (let trial = 0; trial < 2000; trial++) {
      const items = randomItems(random);
      const lessKeyOnly = trial % 2 === 0;
      const less = (a: Item, b: Item): boolean => {
        if (!lessKeyOnly && a.key === b.key) return a.id < b.id;
        return a.key < b.key;
      };
      const want = [...items];
      sortSlice(want, less);
      const got = [...items];
      placementSortSliceExact(got, less);
      expect(got.map((item) => item.id)).toEqual(want.map((item) => item.id));
    }
  });
});

describe('snapshotNodePositionsContext', () => {
  it('records each node once, in first-seen order (TestSnapshotNodePositionsDedup)', () => {
    const random = new GoRand(9);
    for (let trial = 0; trial < 300; trial++) {
      const { pool, nodes } = randomNodes(random);
      const got = snapshotNodePositionsContext('Test', nodes);
      const want = referenceSnapshotNodePositions(nodes);
      expect(got.length).toBe(want.length);
      want.forEach((snapshot, i) => {
        const other = got[i] as NodePositionSnapshot;
        expect(other.node).toBe(snapshot.node);
        expect(other.topLeft.pointer).toBe(snapshot.topLeft.pointer);
        expect(other.topLeft.value).toEqual(snapshot.topLeft.value);
      });
      const holds = snapshotHolds(got);
      for (const node of pool) {
        expect(holds(node)).toBe(want.some((snapshot) => snapshot.node === node));
      }
    }
  });
});
