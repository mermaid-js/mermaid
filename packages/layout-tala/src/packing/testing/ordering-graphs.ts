// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/candidate_order_test.go),
// Copyright 2022 Terrastruct Inc.

// cspell:ignore intn
// Ported from d2 d2layouts/d2talalayout/internal/packing/candidate_order_test.go (d2 411e9ce52):
// `orderingGraph` and `orderingFingerprint`, with Go's `math/rand` stream (`go-rand/`), so the
// graphs are Go's. `candidate-order.spec.ts` and `ordering-graphs.spec.ts` use them.

import { GoRand } from '../../go-rand/index.ts';
import { newPoint } from '../../geo/point.ts';
import { positionFromString } from '../../label/position.ts';
import { addNewNodeToContainer, connect, newGraph } from '../../layoutgraph/graph.ts';
import type { Graph } from '../../layoutgraph/graph.ts';
import { center } from '../../layoutgraph/node-geometry.ts';
import { updateSpacing } from '../../layoutgraph/node-spacing.ts';
import { newNode } from '../../layoutgraph/node.ts';
import type { Node } from '../../layoutgraph/node.ts';

const POSITIONS = [
  'OUTSIDE_TOP_CENTER',
  'OUTSIDE_LEFT_MIDDLE',
  'OUTSIDE_BOTTOM_RIGHT',
  'INSIDE_TOP_CENTER',
  'OUTSIDE_RIGHT_TOP',
].map(positionFromString);

export interface OrderingGraph {
  g: Graph;
  nodes: Node[];
  root: Node | undefined;
}

/** Go's `orderingGraph`: random disconnected parts, some in containers, some pinned or routed. */
export function orderingGraph(seed: number): OrderingGraph {
  const r = new GoRand(seed);
  const g = newGraph();
  const nodes: Node[] = [];
  let id = 0;
  const addNode = (parent: Node | undefined, x: number, y: number): Node => {
    id++;
    const width = 20 + 10 * r.intn(10);
    const height = 20 + 10 * r.intn(10);
    const n = newNode(id, width, height);
    n.topLeft = newPoint(x, y);
    addNewNodeToContainer(g, parent, n);
    nodes.push(n);
    if (r.intn(4) === 0) {
      const position = POSITIONS[r.intn(POSITIONS.length)] as number;
      const labelWidth = 10 + r.intn(90);
      const labelHeight = 10 + r.intn(20);
      n.label = {
        text: 'l',
        position,
        width: labelWidth,
        height: labelHeight,
        positionFixed: false,
      };
      updateSpacing(n);
    }
    if (r.intn(8) === 0) {
      n.icon = { position: positionFromString('OUTSIDE_TOP_LEFT'), positionFixed: false };
    }
    return n;
  };
  const containers: Node[] = [];
  for (let c = r.intn(3); c > 0; c--) containers.push(addNode(undefined, 0, 0));
  const components = 2 + r.intn(9);
  const routedGraph = r.intn(3) === 0;
  for (let c = 0; c < components; c++) {
    let parent: Node | undefined;
    if (containers.length > 0 && r.intn(3) !== 0) parent = containers[r.intn(containers.length)];
    const bx = 40 * r.intn(40);
    const by = 40 * r.intn(30);
    const size = 1 + r.intn(5);
    const comp: Node[] = [];
    for (let i = 0; i < size; i++) {
      const x = bx + 40 * r.intn(6);
      const y = by + 40 * r.intn(4);
      comp.push(addNode(parent, x, y));
    }
    for (let i = 1; i < comp.length; i++) {
      const from = comp[i - 1] as Node;
      const to = comp[i] as Node;
      const e = connect(g, from, to);
      if (r.intn(4) === 0) {
        e.minWidth = 20 + r.intn(60);
        e.minHeight = 20 + r.intn(60);
      }
      if (routedGraph) {
        const a = center(from);
        const b = center(to);
        e.points = [newPoint(a.x, a.y), newPoint(b.x, a.y), newPoint(b.x, b.y)];
      }
    }
    if (r.intn(12) === 0) {
      const first = comp[0] as Node;
      const topLeft = first.topLeft as { x: number; y: number };
      first.fixedTopLeft = newPoint(topLeft.x, topLeft.y);
    }
  }
  for (const container of containers) {
    const children = g.containers.get(container) ?? [];
    if (children.length === 0) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const c of children) {
      const topLeft = c.topLeft as { x: number; y: number };
      minX = Math.min(minX, topLeft.x);
      minY = Math.min(minY, topLeft.y);
      maxX = Math.max(maxX, topLeft.x + c.width);
      maxY = Math.max(maxY, topLeft.y + c.height);
    }
    container.topLeft = newPoint(minX - 40, minY - 40);
    container.width = maxX - minX + 80;
    container.height = maxY - minY + 80;
  }
  let root: Node | undefined;
  // Go's `&&` draws from the stream only when the first two hold.
  if (
    containers.length === 1 &&
    (g.containers.get(undefined)?.length ?? 0) === 1 &&
    r.intn(2) === 0
  ) {
    root = containers[0];
  }
  return { g, nodes, root };
}

/** Go's `orderingFingerprint`: every node's box and every route point. */
export function fingerprint({ g, nodes }: OrderingGraph): unknown[] {
  return [
    ...nodes.map((n) =>
      n.topLeft === undefined ? 'nil' : [n.topLeft.x, n.topLeft.y, n.width, n.height]
    ),
    ...g.edges.flatMap((e) => e.points.map((p) => [p.x, p.y])),
  ];
}

/** Go's `%x` of a float's bits: lowercase hex without leading zeros. */
function bits(value: number): string {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0).toString(16);
}

/** Go's `orderingFingerprint`, as the same text. */
export function goFingerprint({ g, nodes }: OrderingGraph): string {
  let out = '';
  for (const n of nodes) {
    if (n.topLeft === undefined) {
      out += 'nil;';
      continue;
    }
    out += `${bits(n.topLeft.x)},${bits(n.topLeft.y)},${bits(n.width)},${bits(n.height)};`;
  }
  for (const e of g.edges) for (const p of e.points) out += `e${bits(p.x)},${bits(p.y)};`;
  return out;
}
