// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_crossing_index_shared_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_crossing_index_shared_test.go
// (d2 411e9ce52): `TestRouteLabelBoxesHitsMatchScan`.
import { describe, expect, it } from 'vitest';
import type { Box } from '../geo/box.ts';
import { newPoint } from '../geo/point.ts';
import { segmentIntersectsBox } from './geometry.ts';
import { newOVGEdge } from './ovg-edge.ts';
import { connectOVG, newOVG } from './ovg.ts';
import { newOVGNode } from './ovg-node.ts';
import { RouteLabelBoxes } from './route-label-boxes.ts';

describe('route label boxes', () => {
  it('report the hits a scan of every box finds, cached or not (TestRouteLabelBoxesHitsMatchScan)', () => {
    const ovg = newOVG([]);
    const node = (x: number, y: number) => newOVGNode(newPoint(x, y));
    for (let i = 0; i < 10; i++) {
      const axis = i * 10;
      connectOVG(ovg, node(-5, axis), node(105, axis));
      connectOVG(ovg, node(axis, -5), node(axis, 105));
    }
    const extra = newOVGEdge(node(0, 0), node(100, 100));
    const boxes: Box[] = Array.from({ length: 7 }, (_, i) => ({
      topLeft: newPoint(i * 13, i * 9),
      width: 12,
      height: 7,
    }));
    const index = new RouteLabelBoxes(
      boxes.map(() => undefined),
      boxes,
      ovg.edges
    );
    for (let round = 0; round < 2; round++) {
      for (const edge of [...ovg.edges, extra]) {
        const want = boxes.flatMap((box, i) =>
          segmentIntersectsBox(edge.from.point, edge.to.point, box) ? [i] : []
        );
        expect(index.hitsFor(edge), `round ${round}`).toStrictEqual(want);
      }
    }
  });
});
