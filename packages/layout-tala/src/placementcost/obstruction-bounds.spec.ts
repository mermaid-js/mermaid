// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/obstruction_bounds_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/obstruction_bounds_test.go and
// TestObstructionBoundsExcludesGeometryMatchesExcludes of edge_length_session_test.go
// (d2 411e9ce52). Go draws its random cases from `math/rand/v2` PCG; these use the port's
// `GoRand`, so the cases differ and the properties are the same.

import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/index.ts';
import { newPoint } from '../geo/point.ts';
import { passesThrough } from '../layoutgraph/node-geometry.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import {
  excludesGeometry,
  excludesNode,
  includingBounds,
  scoringNodeBounds,
} from './obstruction-bounds.ts';
import type { ObstructionBounds } from './obstruction-bounds.ts';

function boxNode(x: number, y: number, width: number, height: number): Node {
  const node = newNode(0, width, height);
  node.topLeft = newPoint(x, y);
  return node;
}

describe('obstruction bounds', () => {
  it('rejects strictly separated obstacles only', () => {
    const bounds = scoringNodeBounds(boxNode(30, 40, -20, -20));
    const cases: [string, Node | undefined, boolean][] = [
      ['left', boxNode(0, 25, 9, 5), true],
      ['right', boxNode(31, 25, 9, 5), true],
      ['above', boxNode(15, 10, 5, 9), true],
      ['below', boxNode(15, 41, 5, 9), true],
      ['negative_width_left', boxNode(9, 25, -5, 5), true],
      ['negative_height_above', boxNode(15, 19, 5, -5), true],
      ['touch_left', boxNode(0, 25, 10, 5), false],
      ['touch_right', boxNode(30, 25, 9, 5), false],
      ['touch_top', boxNode(15, 10, 5, 10), false],
      ['touch_bottom', boxNode(15, 40, 5, 10), false],
      ['enclosing', boxNode(0, 0, 100, 100), false],
      ['inside', boxNode(15, 25, 5, 5), false],
      ['point_inside', boxNode(20, 30, 0, 0), false],
      ['point_outside', boxNode(31, 30, 0, 0), true],
      ['nil', undefined, false],
      ['unpositioned', newNode(0, 0, 0), false],
    ];
    for (const [name, obstacle, excluded] of cases) {
      expect(excludesNode(bounds, obstacle), name).toBe(excluded);
    }
  });

  it('falls back for non-finite and overflow-prone geometry', () => {
    const ordinary = boxNode(10, 20, 30, 40);
    const fallbacks: (Node | undefined)[] = [
      undefined,
      newNode(0, 0, 0),
      boxNode(NaN, 0, 1, 1),
      boxNode(0, NaN, 1, 1),
      boxNode(0, 0, NaN, 1),
      boxNode(0, 0, 1, NaN),
      boxNode(Infinity, 0, 1, 1),
      boxNode(0, -Infinity, 1, 1),
      boxNode(0, 0, Infinity, 1),
      boxNode(0, 0, 1, -Infinity),
      boxNode(Number.MAX_VALUE, 0, Number.MAX_VALUE, 1),
      boxNode(Number.MAX_VALUE / 4, 0, 1, 1),
    ];
    fallbacks.forEach((node, i) => {
      const bounds = scoringNodeBounds(node);
      expect(bounds.usable, `fallback ${i}`).toBe(false);
      expect(excludesNode(bounds, ordinary)).toBe(false);
      expect(excludesNode(includingBounds(bounds, scoringNodeBounds(ordinary)), ordinary)).toBe(
        false
      );
      // Finite but very large obstacles can still be rejected by a small, usable envelope;
      // the fallback is required for non-finite obstacles.
      if (i < fallbacks.length - 1) {
        expect(excludesNode(scoringNodeBounds(ordinary), node), `obstacle ${i}`).toBe(false);
      }
    });
    const zero = scoringNodeBounds(boxNode(5, 5, 0, 0));
    expect(zero.usable).toBe(true);
    expect(excludesNode(zero, boxNode(5, 5, 0, 0))).toBe(false);
    expect(excludesNode(zero, boxNode(6, 5, 0, 0))).toBe(true);
  });

  it('never rejects an obstacle that blocks a generated route', () => {
    const rng = new GoRand(275);
    for (let trial = 0; trial < 1000; trial++) {
      const makeNode = (): Node =>
        boxNode(
          (rng.intn(1600) - 800) / 4,
          (rng.intn(1600) - 800) / 4,
          (rng.intn(800) - 400) / 4,
          (rng.intn(800) - 400) / 4
        );
      const a = makeNode();
      const b = makeNode();
      const center = makeNode();
      const bounds = includingBounds(
        includingBounds(scoringNodeBounds(a), scoringNodeBounds(b)),
        scoringNodeBounds(center)
      );
      // Placement's direct/L routes combine endpoint centers and boundaries. Its alternate
      // routes also use midpoints between the two left/top or right/bottom boundaries. Cover
      // every combination of those coordinates, including negative dimensions and
      // degenerate boxes.
      const axisCoordinates = (
        startA: number,
        sizeA: number,
        startB: number,
        sizeB: number,
        startCenter: number,
        sizeCenter: number
      ): number[] => {
        const endA = startA + sizeA;
        const endB = startB + sizeB;
        const lower = Math.min(startA, startB);
        const upper = Math.max(endA, endB);
        return [
          startA,
          endA,
          startA + sizeA / 2,
          startB,
          endB,
          startB + sizeB / 2,
          startCenter,
          startCenter + sizeCenter,
          startCenter + sizeCenter / 2,
          lower + Math.abs(Math.max(startA, startB) - lower) / 2,
          upper - Math.abs(Math.min(endA, endB) - upper) / 2,
        ];
      };
      const [at, bt, ct] = [a.topLeft, b.topLeft, center.topLeft] as [
        { x: number; y: number },
        { x: number; y: number },
        { x: number; y: number },
      ];
      const xs = axisCoordinates(at.x, a.width, bt.x, b.width, ct.x, center.width);
      const ys = axisCoordinates(at.y, a.height, bt.y, b.height, ct.y, center.height);
      for (const x of xs) {
        for (const y of ys) {
          const inside = !(
            x < bounds.left ||
            x > bounds.right ||
            y < bounds.top ||
            y > bounds.bottom
          );
          expect(inside, `trial ${trial} point (${x},${y})`).toBe(true);
        }
      }
      const obstacles = [
        boxNode(bounds.left - 10, bounds.top, 9, bounds.bottom - bounds.top),
        boxNode(bounds.right + 10, bounds.top, -9, bounds.bottom - bounds.top),
        boxNode(bounds.left, bounds.top - 10, bounds.right - bounds.left, 9),
        boxNode(bounds.left, bounds.bottom + 10, bounds.right - bounds.left, -9),
      ];
      for (const obstacle of obstacles) {
        expect(excludesNode(bounds, obstacle), `trial ${trial} disjoint obstacle`).toBe(true);
        for (let k = 0; k < 32; k++) {
          const first = newPoint(
            xs[rng.intn(xs.length)] as number,
            ys[rng.intn(ys.length)] as number
          );
          const second = newPoint(
            xs[rng.intn(xs.length)] as number,
            ys[rng.intn(ys.length)] as number
          );
          expect(passesThrough(obstacle, first, second), `trial ${trial}`).toBe(false);
        }
      }
    }
  });

  /** Go's `referenceExcludes`: the original finiteness test of `excludes`. */
  function referenceExcludes(bounds: ObstructionBounds, node: Node | undefined): boolean {
    if (!bounds.usable || node?.topLeft === undefined) return false;
    const { x, y } = node.topLeft;
    const right = x + node.width;
    const bottom = y + node.height;
    if (![x, y, right, bottom].every((v) => Number.isFinite(v))) return false;
    return (
      (x < bounds.left && right < bounds.left) ||
      (x > bounds.right && right > bounds.right) ||
      (y < bounds.top && bottom < bounds.top) ||
      (y > bounds.bottom && bottom > bounds.bottom)
    );
  }

  it('excludes like the original finiteness test', () => {
    const values = [
      0,
      -0,
      1,
      -1,
      5,
      10,
      25,
      40,
      -30,
      1e300,
      -1e300,
      Number.MAX_VALUE,
      -Number.MAX_VALUE,
      Number.MIN_VALUE,
      Infinity,
      -Infinity,
      NaN,
    ];
    const random = new GoRand(3);
    const pick = (): number => values[random.intn(values.length)] as number;
    for (let i = 0; i < 200_000; i++) {
      let bounds = scoringNodeBounds(boxNode(pick(), pick(), pick(), pick()));
      if (random.intn(2) === 0) bounds = scoringNodeBounds(boxNode(10, 20, 30, 40));
      const node = boxNode(pick(), pick(), pick(), pick());
      expect(excludesNode(bounds, node)).toBe(referenceExcludes(bounds, node));
    }
  });

  it('excludesGeometry answers like excludesNode', () => {
    const random = new GoRand(7);
    const values = [
      0,
      -0,
      1,
      -1,
      10,
      100,
      -100,
      1e300,
      -1e300,
      Infinity,
      -Infinity,
      NaN,
      Number.MAX_VALUE,
    ];
    const pick = (): number =>
      random.intn(3) === 0
        ? (values[random.intn(values.length)] as number)
        : random.intn(400) - 200;
    for (let i = 0; i < 20000; i++) {
      let bounds = scoringNodeBounds(boxNode(pick(), pick(), pick(), pick()));
      bounds = includingBounds(bounds, scoringNodeBounds(boxNode(pick(), pick(), pick(), pick())));
      const node = newNode(0, pick(), pick());
      if (random.intn(10) !== 0) node.topLeft = newPoint(pick(), pick());
      const x = node.topLeft?.x ?? 0;
      const y = node.topLeft?.y ?? 0;
      expect(
        excludesGeometry(bounds, node.topLeft !== undefined, x, y, node.width, node.height)
      ).toBe(excludesNode(bounds, node));
    }
  });
});
