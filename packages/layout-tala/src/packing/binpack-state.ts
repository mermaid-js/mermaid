// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/binpack.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/binpack.go (d2 411e9ce52): the locals
// that `packGuarded` keeps for one container level, gathered in one record so that its steps
// can be functions of their own (binpack.ts, binpack-place.ts, binpack-finish.ts), and Go's
// maps keyed by a `geo.Point` value.

import type { Point } from '../geo/point.ts';
import type { Segment } from '../geo/segment.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import type { WorkGuard } from '../limits/work.ts';
import type { CandidateOrdering } from './candidate-order.ts';
import type { PackingFrame, PackingScore } from './score.ts';
import type { PackingPointerSnapshot } from './snapshot.ts';

/** What every level of one `Pack` shares. */
export interface PackRun {
  /** The context whose transaction guard is the stage's (Go's swapped context). */
  ctx: RunContext;
  g: Graph;
  guard: WorkGuard;
  /** Go's `candidateOrdering` scratch; Go keeps one per `packGuarded` call, the port per run. */
  ordering: CandidateOrdering;
}

/** The sides a container may move, as the routes at the root allow. */
export interface MoveSides {
  left: boolean;
  right: boolean;
  top: boolean;
  bottom: boolean;
}

/** Go's `packGuarded` locals for one level. */
export interface PackLevel {
  run: PackRun;
  root: Node | undefined;
  edgesPlaced: boolean;
  graphIncidentEdges: Edge[];
  packed: Node[][];
  toPack: Node[][];
  rootTL: Point;
  frame: PackingFrame;
  originalScore: PackingScore;
  originalPos: Map<Node, PackingPointerSnapshot<Point>>;
  originalPosOrder: Node[];
  originalRoute: Map<Edge, Point[]>;
  originalRouteOrder: Edge[];
  packedRootChildren: Node[];
  packedSegments: Segment[];
  occupied: PointSet;
  canMove: MoveSides;
  failed: boolean;
}

/**
 * A Go `map[geo.Point]struct{}`: points by value. Go's `==` makes `-0` equal to `0` and a NaN
 * equal to nothing, so a point with a NaN is never found.
 */
export class PointSet {
  private readonly keys = new Set<string>();

  private static key(p: Point): string | undefined {
    if (Number.isNaN(p.x) || Number.isNaN(p.y)) return undefined;
    // `String` writes -0 as "0" and every other double distinctly.
    return `${String(p.x)},${String(p.y)}`;
  }

  has(p: Point): boolean {
    const key = PointSet.key(p);
    return key !== undefined && this.keys.has(key);
  }

  add(p: Point): void {
    const key = PointSet.key(p);
    if (key !== undefined) this.keys.add(key);
  }
}

/** The node's saved top-left (Go's `originalPos[n].value`; the zero point when unsaved). */
export function originalTopLeft(level: PackLevel, n: Node): Point {
  const value = level.originalPos.get(n)?.value;
  return value === undefined ? { x: 0, y: 0 } : { x: value.x, y: value.y };
}
