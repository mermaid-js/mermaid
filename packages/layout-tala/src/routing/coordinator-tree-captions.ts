// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/coordinator.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/coordinator.go (d2 411e9ce52): the
// checks on a tree's arrowhead captions when the router tries other ports for its branches
// (`obscuresOpposingTreeCaptions`, `treeCaptionsClearNodes`). Go's `work.bind(ctx)` only polls
// a context, which the port does not have.

import { boxesOverlap } from '../geo/box.ts';
import type { Point } from '../geo/point.ts';
import { positionArrowheadLabel } from '../labeling/arrowhead.ts';
import type { PositionedArrowheadLabel } from '../labeling/arrowhead.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { createSegmentEndpoints } from './route.ts';
import type { Route } from './route.ts';
import type { RouteSearchWorkGuard } from './route-search-guard.ts';

/** What the coordinator knows of the tree edges whose caption sits at their parent. */
export interface TreeAnnotations {
  /** Go's `parentByAnnotation`: the parent of each tree edge with a caption at its parent. */
  parents: Map<Edge, Node>;
  /** Go's `annotationCount`: how many such captions each parent has. */
  counts: Map<Node, number>;
  nodes: readonly Node[];
  nearby: readonly Node[];
}

/** Every caption is at the parent's end only, on an edge without a label; one edge reversed. */
function oneReversedCaption(parents: ReadonlyMap<Edge, Node>): boolean {
  let reversed = 0;
  for (const [e, parent] of parents) {
    if (
      parent.edges.length < 3 ||
      e.label !== undefined ||
      (e.from === parent && e.targetArrowheadLabel !== undefined) ||
      (e.to === parent && e.sourceArrowheadLabel !== undefined)
    ) {
      return false;
    }
    if (e.reversedForLayout) reversed++;
  }
  return reversed === 1;
}

const straddles = (a: number, b: number, mid: number): boolean =>
  Math.min(a, b) < mid - 1 && Math.max(a, b) > mid + 1;

/** Both ports on one face of the parent, on either side of its middle. */
function onSameFace(port: Point, firstPort: Point, parent: Node): boolean {
  const c = center(parent);
  return (
    (port.x === firstPort.x && straddles(port.y, firstPort.y, c.y)) ||
    (port.y === firstPort.y && straddles(port.x, firstPort.x, c.x))
  );
}

interface Caption {
  readonly caption: PositionedArrowheadLabel;
  readonly port: Point;
  readonly parent: Node;
}

/**
 * The first two captions of `routes`, as Go's loop meets them. `undefined` where Go's loop
 * returns false: a selected route that is not a one-bend exit, or an edge without a caption box.
 */
function firstTwoCaptions(
  routes: readonly Route[],
  parents: ReadonlyMap<Edge, Node>,
  oneBendOnly: boolean,
  work: RouteSearchWorkGuard
): [Caption, Caption] | 'none' | undefined {
  let first: Caption | undefined;
  for (const r of routes) {
    work.step();
    const e = r.gEdge;
    const parent = parents.get(e);
    if (parent === undefined) continue;
    work.add(r.ovgNodes.length);
    const points = createSegmentEndpoints(r);
    // Straightening and segment balancing can still move doglegs and centered ports. Only two
    // off-center, one-bend exits are compared.
    if (oneBendOnly && points.length !== 3) return undefined;
    const target = e.to === parent;
    const caption = positionArrowheadLabel(e, target, points);
    if (caption === undefined || caption.width <= 0 || caption.height <= 0) return undefined;
    const port = (target ? points[points.length - 1] : points[0]) as Point;
    if (first === undefined) first = { caption, port, parent };
    else return [first, { caption, port, parent }];
  }
  return 'none';
}

/**
 * Go's `obscuresOpposingTreeCaptions`: a shared port can show two captions on opposite sides
 * of its trunk when one edge was authored in reverse. True when separating the branches
 * (`selected`) would make the two captions overlap while the shared routes (`ready`) keep them
 * apart and clear of every node.
 */
export function obscuresOpposingTreeCaptions(
  ready: readonly Route[],
  selected: readonly Route[],
  annotations: TreeAnnotations,
  work: RouteSearchWorkGuard
): boolean {
  const { parents } = annotations;
  if (!oneReversedCaption(parents)) return false;
  const separated = firstTwoCaptions(selected, parents, true, work);
  if (separated === undefined) return false;
  if (separated !== 'none') {
    const [first, second] = separated;
    const overlap = boxesOverlap(first.caption, second.caption);
    if (!onSameFace(second.port, first.port, second.parent) || !overlap) return false;
  }
  const shared = firstTwoCaptions(ready, parents, false, work);
  if (shared === undefined || shared === 'none') return false;
  const [first, second] = shared;
  const samePort = second.port.x === first.port.x && second.port.y === first.port.y;
  if (boxesOverlap(first.caption, second.caption) || !samePort) return false;
  return treeCaptionsClearNodes(ready, annotations, work);
}

function overlapsABody(
  boxes: readonly (PositionedArrowheadLabel | undefined)[],
  annotations: TreeAnnotations,
  work: RouteSearchWorkGuard
): boolean {
  for (const group of [annotations.nodes, annotations.nearby]) {
    for (const n of group) {
      work.step();
      if (n.isContainer) continue;
      if (boxes.some((box) => box !== undefined && boxesOverlap(box, n))) return true;
    }
  }
  return false;
}

/**
 * Go's `treeCaptionsClearNodes`: a long caption can follow the path past its first bend and
 * land on another body, so the whole path is measured: no caption of a tree edge whose parent
 * has several lies over a node that is not a container.
 */
export function treeCaptionsClearNodes(
  routes: readonly Route[],
  annotations: TreeAnnotations,
  work: RouteSearchWorkGuard
): boolean {
  for (const route of routes) {
    work.step();
    const e = route.gEdge;
    const parent = annotations.parents.get(e);
    const count = parent === undefined ? 0 : (annotations.counts.get(parent) ?? 0);
    if (count <= 1) continue;
    work.add(route.ovgNodes.length);
    const points = createSegmentEndpoints(route);
    const src = positionArrowheadLabel(e, false, points);
    const dst = positionArrowheadLabel(e, true, points);
    if (overlapsABody([src, dst], annotations, work)) return false;
  }
  return true;
}
