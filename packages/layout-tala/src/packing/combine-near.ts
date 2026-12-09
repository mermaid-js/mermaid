// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/combine.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/combine.go (d2 411e9ce52):
// `componentNearCandidates`.

import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { appendDescendantNodesGuarded } from '../layoutgraph/graph-walk.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import { deltaToCounted } from '../layoutgraph/node-overlap.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { WorkGuard } from '../limits/work.ts';
import { binPackOrderedNears } from './guard.ts';

/** The four sides `addSides` tries, in Go's order. */
const SIDES: readonly Readonly<Point>[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

/** Go's `componentNearCandidates` result: the candidates and the mean ideal translation. */
export interface NearCandidates {
  candidates: Point[];
  center: Point;
}

/** What Go's `addSides` and `addHints` closures share. */
class NearHints {
  readonly candidates: Point[] = [];
  readonly ideal = { x: 0, y: 0 };
  count = 0;

  constructor(
    private readonly packed: Graph,
    private readonly graphTL: Point,
    private readonly guard: WorkGuard
  ) {}

  /**
   * Go's `addSides`: keeps the endpoints aligned along the common side. Their enclosing boxes
   * may need more room than the endpoints themselves.
   */
  addSides(node: Node, near: Node, dx: number, dy: number): void {
    const nearCenter = center(near);
    const topLeft = node.topLeft as Point;
    for (const side of SIDES) {
      const point = { x: topLeft.x + dx, y: topLeft.y + dy };
      if (side.x !== 0) {
        point.x = nearCenter.x - node.width / 2 + (side.x * (node.width + near.width)) / 2;
      } else {
        point.y = nearCenter.y - node.height / 2 + (side.y * (node.height + near.height)) / 2;
      }
      const { delta: gap, units } = deltaToCounted(node, near, point);
      this.guard.add(units + 1);
      this.candidates.push(
        newPoint(
          this.graphTL.x + point.x - topLeft.x + side.x * gap,
          this.graphTL.y + point.y - topLeft.y + side.y * gap
        )
      );
    }
  }

  /** Go's `addHints`: the hints of `node`'s packed nears, for the component of `root`. */
  addHints(node: Node, root: Node): void {
    if (node.nears.size === 0) return;
    const guard = this.guard;
    for (const near of binPackOrderedNears(node, guard)) {
      guard.step();
      if (near.graph !== this.packed) continue;
      const a = center(node);
      const b = center(near);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      this.ideal.x += this.graphTL.x + dx;
      this.ideal.y += this.graphTL.y + dy;
      this.count++;
      this.addSides(node, near, dx, dy);
      let outer = near;
      for (
        let parent = owningContainer(outer);
        parent !== undefined && parent.graph === this.packed;
        parent = owningContainer(outer)
      ) {
        guard.step();
        outer = parent;
      }
      if (root !== node || outer !== near) this.addSides(root, outer, dx, dy);
    }
  }
}

/**
 * Go's `componentNearCandidates`: puts each moving endpoint beside its packed near. The mean
 * ideal translation minimises the sum of squared centre distances of all such hints, so
 * scoring a candidate is O(1). `undefined` when there is no hint (Go's two nils).
 */
export function componentNearCandidates(
  master: Graph,
  moving: Graph,
  packed: Graph,
  graphTL: Point,
  guard: WorkGuard
): NearCandidates | undefined {
  const hints = new NearHints(packed, graphTL, guard);
  for (const n of moving.nodes) {
    guard.step();
    hints.addHints(n, n);
    const children = appendDescendantNodesGuarded(master, [], n, true, guard);
    for (const child of children) {
      guard.step();
      hints.addHints(child, n);
    }
  }
  if (hints.count === 0) return undefined;
  return {
    candidates: hints.candidates,
    center: { x: hints.ideal.x / hints.count, y: hints.ideal.y / hints.count },
  };
}
