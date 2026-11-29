// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// What the specs of the selected-route refinements share (hierarchy-corridors.spec.ts,
// hierarchy-fan-clearance.spec.ts, ordinary-detours.spec.ts, ordinary-fan-lanes.spec.ts and
// adapter/selected-routes.spec.ts): Go's `shortcutTestPoints` (shortcut_routes_test.go,
// d2 411e9ce52), a placed node and a label. Only specs import this file.

import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { positionFromString } from '../label/position.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import type { Hierarchy } from '../layoutgraph/hierarchy.ts';
import type { Label } from '../layoutgraph/label.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';

/** Go's `shortcutTestPoints`: x, y pairs as points. */
export function testPoints(...xy: number[]): Point[] {
  const points: Point[] = [];
  for (let i = 0; i < xy.length; i += 2) {
    points.push(newPoint(xy[i] as number, xy[i + 1] as number));
  }
  return points;
}

/** `g.AddNode(layoutgraph.NewNode(id, w, h))` placed at x, y, in `hierarchy` when given. */
export function placeNode(
  g: Graph,
  id: number,
  box: { x: number; y: number; w: number; h: number },
  hierarchy?: Hierarchy
): Node {
  const n = addNode(g, newNode(id, box.w, box.h));
  n.topLeft = newPoint(box.x, box.y);
  n.hierarchy = hierarchy;
  return n;
}

/** `&layoutgraph.Label{Text: text, Position: position, Width: width, Height: height}`. */
export function testLabel(text: string, position: string, width: number, height: number): Label {
  return { text, position: positionFromString(position), width, height, positionFixed: false };
}

/** Whether two routes hold equal point values. */
export function samePoints(a: readonly Point[], b: readonly Point[]): boolean {
  return a.length === b.length && a.every((p, i) => p.x === b[i]?.x && p.y === b[i].y);
}
