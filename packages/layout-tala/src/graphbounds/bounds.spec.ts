// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/graphbounds/bounds_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/graphbounds/bounds_test.go (d2 411e9ce52). The
// "legacy" bounds the guarded ones must equal are layoutgraph's (`node-fit.ts`).
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { GoRand } from '../go-rand/rand.ts';
import { positionFromString } from '../label/position.ts';
import type { Label } from '../layoutgraph/label.ts';
import {
  fixedBounds,
  labelledBoundingBoxValues,
  labelledNodesBoundingBox,
  labelTopLeft,
} from '../layoutgraph/node-fit.ts';
import { newNode, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { WorkStepper } from '../layoutgraph/work.ts';
import { fixedBoundingBox, nodeBoundingBox, nodesBoundingBox } from './bounds.ts';

const OUTSIDE = [
  'OUTSIDE_TOP_LEFT',
  'OUTSIDE_TOP_CENTER',
  'OUTSIDE_TOP_RIGHT',
  'OUTSIDE_LEFT_TOP',
  'OUTSIDE_LEFT_MIDDLE',
  'OUTSIDE_LEFT_BOTTOM',
  'OUTSIDE_RIGHT_TOP',
  'OUTSIDE_RIGHT_MIDDLE',
  'OUTSIDE_RIGHT_BOTTOM',
  'OUTSIDE_BOTTOM_LEFT',
  'OUTSIDE_BOTTOM_CENTER',
  'OUTSIDE_BOTTOM_RIGHT',
].map(positionFromString);

const label = (position: number, width: number, height: number): Label => ({
  text: '',
  position,
  width,
  height,
  positionFixed: false,
});

function placed(id: number, w: number, h: number, x: number, y: number): Node {
  const node = newNode(id, w, h);
  node.topLeft = newPoint(x, y);
  return node;
}

const offsets = (top: number, bottom: number, left: number, right: number) =>
  new Map([
    [Orientation.Top, top],
    [Orientation.Bottom, bottom],
    [Orientation.Left, left],
    [Orientation.Right, right],
  ]);

/** Go's `countingGuard`: counts steps and fails after `limit` of them (0: never). */
class CountingGuard implements WorkStepper {
  used = 0;
  constructor(readonly limit = 0) {}
  step(): void {
    this.used++;
    if (this.limit > 0 && this.used > this.limit) throw new Error('injected work limit');
  }
}

/** Go's `assertGeometryParity`. */
function expectParity(nodes: Node[]): void {
  const guard = new CountingGuard();
  for (const node of nodes) {
    expect(nodeBoundingBox(node, nodes, guard)).toEqual(
      labelledBoundingBoxValues(node, nodes, true)
    );
  }
  expect(nodesBoundingBox(nodes, guard)).toEqual(labelledNodesBoundingBox(nodes, true));
  expect(fixedBoundingBox(nodes, guard)).toEqual(fixedBounds(nodes));
}

describe('graphbounds', () => {
  it('equals the legacy bounds with loops and modifiers (TestGuardedGeometryMatchesLegacyBranches)', () => {
    const n1 = placed(1, 31.75, 42.25, 17.5, -11.25);
    n1.loopOffsets = offsets(3.5, 4.25, 5.75, 6.5);
    n1.isMultiple = true;
    const n2 = placed(2, 52.5, 27.75, 89.25, 63.5);
    setShape(n2, 'Hexagon');
    n2.is3D = true;
    expectParity([n1, n2]);
  });

  it.each(OUTSIDE)('equals the legacy bounds with an outside label and icon at %i', (position) => {
    const target = placed(1, 40, 30, 100, 100);
    target.label = label(position, 83, 19);
    target.icon = { position, positionFixed: false };
    const moreExtreme = placed(2, 20, 20, 20, 20);
    expectParity([target, moreExtreme]);
    expectParity([target]);
  });

  it('equals the legacy bounds with a fixed origin', () => {
    const container = placed(10, 500, 400, 0, 0);
    const n1 = placed(1, 40, 30, 80, 30);
    n1.fixedTopLeft = newPoint(70, 20);
    n1.container = container;
    const n2 = placed(2, 35, 50, 150, 90);
    n2.container = container;
    expectParity([n1, n2]);
  });

  it('equals the legacy bounds of no nodes', () => {
    expectParity([]);
  });

  it('refuses an unplaced node', () => {
    const node = newNode(1, 20, 20);
    expect(labelledNodesBoundingBox([node], true)).toBeUndefined();
    expect(() => nodesBoundingBox([node], new CountingGuard())).toThrow(
      'BinPack bounding box contains an unplaced node'
    );
  });

  it('refuses a cycle in the container ancestry', () => {
    const a = placed(1, 20, 20, 0, 0);
    const b = placed(2, 20, 20, 30, 0);
    a.container = b;
    b.container = a;
    expect(() => fixedBoundingBox([a], new CountingGuard())).toThrow(
      'BinPack found a cycle in container ancestry'
    );
  });

  it('equals the legacy bounds on 300 random node sets (TestGuardedGeometryRandomizedLegacyParity)', () => {
    const rng = new GoRand(0xb1a5);
    const randomNode = (i: number, container: Node | undefined): Node => {
      const width = 5 + rng.float64() * 150;
      const height = 5 + rng.float64() * 150;
      const x = -300 + rng.float64() * 600;
      const y = -300 + rng.float64() * 600;
      const node = placed(i + 1, width, height, x, y);
      node.container = container;
      const top = rng.float64() * 30;
      const bottom = rng.float64() * 30;
      const left = rng.float64() * 30;
      const right = rng.float64() * 30;
      node.loopOffsets = offsets(top, bottom, left, right);
      const modifier = rng.intn(5);
      if (modifier === 0) node.is3D = true;
      if (modifier === 1) {
        setShape(node, 'Hexagon');
        node.is3D = true;
      }
      if (modifier === 2) node.isMultiple = true;
      if (rng.intn(3) === 0) {
        const position = OUTSIDE[rng.intn(OUTSIDE.length)] as number;
        const labelWidth = 1 + rng.float64() * 180;
        node.label = label(position, labelWidth, 1 + rng.float64() * 80);
      }
      if (rng.intn(4) === 0) {
        node.icon = { position: OUTSIDE[rng.intn(OUTSIDE.length)] as number, positionFixed: false };
      }
      if (rng.intn(7) === 0) {
        const fixedX = x - 50 + rng.float64() * 100;
        node.fixedTopLeft = newPoint(fixedX, y - 50 + rng.float64() * 100);
      }
      return node;
    };
    for (let iteration = 0; iteration < 300; iteration++) {
      const count = 1 + rng.intn(8);
      let container: Node | undefined;
      if (rng.intn(2) === 0) container = placed(10_000 + iteration, 1_000, 1_000, -100, -100);
      const nodes: Node[] = [];
      for (let i = 0; i < count; i++) nodes.push(randomNode(i, container));
      expectParity(nodes);
    }
  });

  it('charges the caller for every scan (TestFixedBoundsPreserveAggregateWorkAccounting)', () => {
    const nodes = [placed(1, 20, 10, 0, 0), placed(2, 30, 15, 40, 20)];
    const guard = new CountingGuard();
    fixedBoundingBox(nodes, guard);
    expect(guard.used).toBe(5);

    const labelNode = placed(3, 40, 30, 100, 100);
    labelNode.label = label(positionFromString('OUTSIDE_LEFT_MIDDLE'), 80, 10);
    const other = placed(4, 20, 20, 20, 100);
    const limited = new CountingGuard(2);
    expect(() => nodeBoundingBox(labelNode, [labelNode, other], limited)).toThrow(
      'injected work limit'
    );
    expect(limited.used).toBe(3);
  });

  it.each(['OUTSIDE_TOP_LEFT', 'OUTSIDE_LEFT_TOP'])(
    "includes the far edge of a %s label that overhangs the body's other side (TestOutsideLabelFarEdgeIncludedInBounds)",
    (name) => {
      const position = positionFromString(name);
      const n = placed(1, 80, 60, 100, 100);
      n.label = label(position, 180, 150);
      const { tl, br } = nodeBoundingBox(n, [n], new CountingGuard());
      const text = labelTopLeft(n, position, 180, 150);
      expect(text.x).toBeGreaterThanOrEqual(tl.x);
      expect(text.y).toBeGreaterThanOrEqual(tl.y);
      expect(text.x + 180).toBeLessThanOrEqual(br.x);
      expect(text.y + 150).toBeLessThanOrEqual(br.y);
      expectParity([n]);
    }
  );

  it('scans the peers once for all decorated nodes (TestDecoratedBoundsShareOneExtremaScan)', () => {
    const count = 384;
    const sides = [
      'OUTSIDE_BOTTOM_CENTER',
      'OUTSIDE_LEFT_MIDDLE',
      'OUTSIDE_TOP_CENTER',
      'OUTSIDE_RIGHT_MIDDLE',
    ].map(positionFromString);
    const nodes: Node[] = [];
    for (let i = 0; i < count; i++) {
      const node = placed(i + 1, 64, 45, (i % 24) * 100.5, Math.floor(i / 24) * 77.5);
      node.label = label(sides[i % sides.length] as number, 100, 55);
      nodes.push(node);
    }
    const guard = new CountingGuard(2 * count);
    expect(nodesBoundingBox(nodes, guard)).toEqual(labelledNodesBoundingBox(nodes, true));
  });
});
