// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ordinary_detours_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ordinary_detours_test.go (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { addNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import { crossOnStraightRuns, refineOrdinaryDetours } from './ordinary-detours.ts';
import { placeNode, testPoints } from './refinement-spec-helpers.ts';

describe('refineOrdinaryDetours', () => {
  it('keeps a blocked exterior bypass (TestOrdinaryDetourKeepsBlockedExteriorBypass)', () => {
    const g = newGraph();
    const add = (x: number, y: number, w: number, h: number) =>
      placeNode(g, g.nodes.length + 1, { x, y, w, h });
    const parent = add(0, 0, 200, 500);
    const from = add(65, 400, 72, 66);
    const to = add(65, 65, 72, 66);
    const barrier = add(0, 200, 200, 66);
    for (const n of [from, to, barrier]) addNodeToContainer(g, parent, n);
    const e = connect(g, from, to);
    e.points = testPoints(65, 433, -40, 433, -40, 98, 65, 98);
    const original = [...e.points];
    refineOrdinaryDetours(g);
    // Not moved through the blocking child.
    expect(e.points).toHaveLength(original.length);
    e.points.forEach((p, i) => expect(p).toBe(original[i]));
  });
});

describe('crossOnStraightRuns (TestOrdinaryDetourNeedsCrossingsOnPaintedStraightRuns)', () => {
  const bent = testPoints(0, 0, 60, 0, 60, 60);
  it('does not count a crossing inside two rounded elbows', () => {
    // The centrelines meet at (58, 0) and (60, 2), inside the two rounded elbows. Both
    // painted paths round away from those corners.
    expect(crossOnStraightRuns(bent, testPoints(58, -50, 58, 2, 120, 2))).toBe(false);
  });
  it('finds a crossing on straight portions of both paths', () => {
    expect(crossOnStraightRuns(bent, testPoints(30, -40, 30, 40))).toBe(true);
  });
});
