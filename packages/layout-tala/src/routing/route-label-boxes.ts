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

/** Go's `routeLabelBoxes`. A hit list holds the indices of the boxes an edge crosses. */
export class RouteLabelBoxes {
  readonly nodes: Node[] = [];
  readonly boxes: Box[] = [];
  private readonly bounds: (Bounds | undefined)[] = [];
  private readonly edges: readonly OVGEdge[];
  private readonly spans: (readonly number[] | undefined)[];
  private readonly other = new Map<OVGEdge, readonly number[]>();

  /** Go's `newRouteLabelBoxes`: one box for each node with label text. */
  constructor(nodes: readonly Node[], edges: readonly OVGEdge[]) {
    this.edges = edges;
    this.spans = Array.from({ length: edges.length }, () => undefined);
    for (const n of nodes) {
      if (n.label === undefined || n.label.text === '') continue;
      const { position, width, height } = n.label;
      const box: Box = { topLeft: labelTopLeft(n, position, width, height), width, height };
      const t = box.topLeft;
      this.nodes.push(n);
      this.boxes.push(box);
      this.bounds.push(
        t === undefined
          ? undefined
          : {
              left: Math.min(t.x, t.x + width),
              right: Math.max(t.x, t.x + width),
              top: Math.min(t.y, t.y + height),
              bottom: Math.max(t.y, t.y + height),
            }
      );
    }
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
