// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/route_label_boxes.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/route_label_boxes.go (d2 411e9ce52):
// the node label boxes a router avoids when labels are placed before it routes, with each OVG
// edge's hits computed once.

import type { Box } from '../geo/box.ts';
import type { Node } from '../layoutgraph/node.ts';
import { labelTopLeft } from '../layoutgraph/node-fit.ts';
import { segmentIntersectsBox } from './geometry.ts';
import type { OVGEdge } from './ovg-edge.ts';

/** Go's `routeLabelBoxBounds`: a box's extents as `segmentIntersectsBox` computes them. */
interface Bounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** Go's `routeLabelBoxBounds` of a box: invalid (`undefined`) without a top-left point. */
function boundsOf(box: Box): Bounds | undefined {
  const t = box.topLeft;
  if (t === undefined) return undefined;
  return {
    left: Math.min(t.x, t.x + box.width),
    right: Math.max(t.x, t.x + box.width),
    top: Math.min(t.y, t.y + box.height),
    bottom: Math.max(t.y, t.y + box.height),
  };
}

/**
 * Go's `routeLabelBoxes`: one box for each labelled node, and each OVG edge's hits (the
 * indices of the boxes it crosses, in node order), computed once.
 */
export class RouteLabelBoxes {
  readonly nodes: readonly (Node | undefined)[];
  readonly boxes: readonly Box[];
  private readonly bounds: (Bounds | undefined)[];
  private readonly edges: readonly OVGEdge[];
  private readonly spans: (readonly number[] | undefined)[];
  private readonly other = new Map<OVGEdge, readonly number[]>();

  /** The boxes of `nodes` (Go's tests make one from boxes directly). */
  constructor(
    nodes: readonly (Node | undefined)[],
    boxes: readonly Box[],
    edges: readonly OVGEdge[]
  ) {
    this.nodes = nodes;
    this.boxes = boxes;
    this.bounds = boxes.map(boundsOf);
    this.edges = edges;
    this.spans = Array.from({ length: edges.length }, () => undefined);
  }

  /** Go's `hitsFor`: the boxes `e` crosses, in node order. */
  hitsFor(e: OVGEdge): readonly number[] {
    const i = e.index;
    if (i < this.edges.length && this.edges[i] === e) {
      let hits = this.spans[i];
      if (hits === undefined) {
        hits = this.appendHits(e);
        this.spans[i] = hits;
      }
      return hits;
    }
    let hits = this.other.get(e);
    if (hits === undefined) {
      hits = this.appendHits(e);
      this.other.set(e, hits);
    }
    return hits;
  }

  /** Go's `appendHits`: the broad phase on the cached extents, then `segmentIntersectsBox`. */
  private appendHits(e: OVGEdge): number[] {
    const first = e.from.point;
    const second = e.to.point;
    const minX = Math.min(first.x, second.x);
    const maxX = Math.max(first.x, second.x);
    const minY = Math.min(first.y, second.y);
    const maxY = Math.max(first.y, second.y);
    const hits: number[] = [];
    this.boxes.forEach((box, i) => {
      const b = this.bounds[i];
      if (b === undefined) return;
      if (maxX < b.left || b.right < minX || maxY < b.top || b.bottom < minY) return;
      if (segmentIntersectsBox(first, second, box)) hits.push(i);
    });
    return hits;
  }
}

/** Go's `newRouteLabelBoxes`: a box for each node with label text, where the label sits. */
export function newRouteLabelBoxes(
  nodes: readonly Node[],
  edges: readonly OVGEdge[]
): RouteLabelBoxes {
  const labelled: Node[] = [];
  const boxes: Box[] = [];
  for (const n of nodes) {
    if (n.label === undefined || n.label.text === '') continue;
    const { position, width, height } = n.label;
    labelled.push(n);
    boxes.push({ topLeft: labelTopLeft(n, position, width, height), width, height });
  }
  return new RouteLabelBoxes(labelled, boxes, edges);
}
