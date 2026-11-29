// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_lines_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_lines_test.go (d2 411e9ce52), with
// the map grouping of ovg_stepped_test.go as the reference. Go's `TestReserveNodesKeepsLookups`
// tests a capacity reservation the port does not make.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { GoRand } from '../go-rand/rand.ts';
import { newOVGNode } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import { groupLines } from './ovg-lines.ts';
import { sortOrdered } from '../xsort/xsort.ts';

/**
 * Go's float-keyed map grouping (`groupLinesStepped`): a key matches with `==` (so -0 and +0
 * share a line, which keeps the last value assigned) and a NaN key is a new line that no
 * lookup finds (its line reads as empty). The lines are the sorted keys.
 */
function groupByMap(
  eligible: readonly OVGNode[],
  byY: boolean
): { positions: number[]; lines: OVGNode[][] } {
  const keys: { key: number; nodes: OVGNode[] }[] = [];
  for (const node of eligible) {
    const c = byY ? node.point.y : node.point.x;
    const found = keys.find((entry) => entry.key === c);
    if (found === undefined) keys.push({ key: c, nodes: [node] });
    else {
      found.key = c;
      found.nodes.push(node);
    }
  }
  const positions = keys.map((entry) => entry.key);
  sortOrdered(positions);
  const used = new Set<(typeof keys)[number]>();
  const lines = positions.map((p) => {
    if (Number.isNaN(p)) return [];
    const entry = keys.find((e) => !used.has(e) && Object.is(e.key, p)) as (typeof keys)[number];
    used.add(entry);
    return entry.nodes;
  });
  return { positions, lines };
}

describe('OVG lines', () => {
  it('group as connectNodes maps grouped them', () => {
    const random = new GoRand(23n);
    const coordinate = () => {
      switch (random.intn(12)) {
        case 0:
          return NaN;
        case 1:
          return -0;
        case 2:
          return 0;
        default:
          return random.intn(7) * 10;
      }
    };
    for (let trial = 0; trial < 500; trial++) {
      const eligible: OVGNode[] = [];
      const count = random.intn(60);
      for (let i = 0; i < count; i++) {
        eligible.push(newOVGNode(newPoint(coordinate(), coordinate())));
      }
      for (const byY of [true, false]) {
        const want = groupByMap(eligible, byY);
        const got = groupLines(eligible, byY);
        expect(
          got.positions.map((p) => (Number.isNaN(p) ? 'NaN' : Object.is(p, -0) ? '-0' : p))
        ).toEqual(
          want.positions.map((p) => (Number.isNaN(p) ? 'NaN' : Object.is(p, -0) ? '-0' : p))
        );
        got.lines.forEach((line, i) => {
          expect(line).toEqual(want.lines[i]);
          line.forEach((node, k) => expect(node).toBe(want.lines[i]?.[k]));
        });
      }
    }
  });
});
