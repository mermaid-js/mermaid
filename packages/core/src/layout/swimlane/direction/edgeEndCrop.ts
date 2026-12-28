// Cuts an edge end where it meets the box it points at, so the box does not paint over the
// arrowhead. Ported from the crop of v12 pull request mermaid-js/mermaid#8695.
import type { Point } from '../../types.ts';
import type { Edge, Node } from '../layoutData.ts';
import { CORNER_CLEARANCE } from './endpointClip.ts';
import type { RectBounds } from './geometry.ts';
import {
  collectNodeRectEntries,
  rectOfNodeBounds,
  samePoint,
  sameX,
  sameY,
  segmentBoundsOverlapRect,
} from './geometry.ts';
import { EPS } from './terminalGeometry.ts';

/**
 * The shapes whose outline is their box, each under every name the shape registry gives it: a
 * rectangle with square corners, framed or lined, but never rounded. A fork or join bar is
 * drawn inside a box grown by the state padding, so it is not one. A node with no shape is its
 * box too.
 */
const BOX_SHAPES = new Set<string>([
  'rect',
  'squareRect',
  'proc',
  'process',
  'rectangle',
  'fr-rect',
  'subroutine',
  'subprocess',
  'subproc',
  'framed-rectangle',
  'lin-rect',
  'lined-rectangle',
  'lined-process',
  'lin-proc',
  'shaded-process',
  'tag-rect',
  'tagged-rectangle',
  'tag-proc',
  'tagged-process',
  'div-rect',
  'div-proc',
  'divided-rectangle',
  'divided-process',
  'win-pane',
  'window-pane',
  'internal-storage',
  'note',
  'square',
  'datastore',
  'data-store',
]);

/** Whether a route cut where it meets the node's box ends on what the node draws. */
export const drawsItsBox = (node: Node): boolean =>
  node.shape === undefined || BOX_SHAPES.has(node.shape);

/** Below this a segment counts as running along a row or column. */
const SQUARE_EPS = 1e-6;
/** A segment that runs less than this far inside a box only touches it. */
const MIN_CONTACT_LENGTH = 1;

/**
 * Narrows the parameter range of a segment to where one coordinate lies within [low, high].
 * A segment that keeps that coordinate fixed lies within only when it is strictly between the
 * two, so one running along a face of the box does not count.
 */
function clipAxis(
  start: number,
  delta: number,
  [low, high]: [number, number],
  [from, to]: [number, number]
): [number, number] | undefined {
  if (Math.abs(delta) <= SQUARE_EPS) {
    return start > low && start < high ? [from, to] : undefined;
  }
  const a = (low - start) / delta;
  const b = (high - start) / delta;
  const t0 = Math.max(from, Math.min(a, b));
  const t1 = Math.min(to, Math.max(a, b));
  return t0 <= t1 ? [t0, t1] : undefined;
}

/** Where the segment from `a` to `b` first enters `r`, when it runs on inside it. */
function firstContact(a: Point, b: Point, r: RectBounds): Point | undefined {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const alongX = clipAxis(a.x, dx, [r.left, r.right], [0, 1]);
  const inside = alongX && clipAxis(a.y, dy, [r.top, r.bottom], alongX);
  if (!inside || (inside[1] - inside[0]) * Math.hypot(dx, dy) < MIN_CONTACT_LENGTH) {
    return undefined;
  }
  return { x: a.x + inside[0] * dx, y: a.y + inside[0] * dy };
}

/** Walks toward the end being cropped and discards everything beyond its first contact. */
function cropAtBox(points: Point[], rect: RectBounds, atStart: boolean): Point[] {
  const step = atStart ? -1 : 1;
  for (let i = atStart ? points.length - 1 : 0; points[i + step]; i += step) {
    const from = points[i]!;
    const to = points[i + step]!;
    if (sameX(from, to, SQUARE_EPS) || sameY(from, to, SQUARE_EPS)) {
      const contact = firstContact(from, to, rect);
      if (contact) {
        return atStart ? [contact, ...points.slice(i)] : [...points.slice(0, i + 1), contact];
      }
    }
  }
  return points;
}

/** The nodes at the ends of an edge that is cropped; none for a self-loop or an edge to a group. */
function endsToCrop(edge: Edge, nodeByIdMap: Map<string, Node>) {
  const src = nodeByIdMap.get(edge.start);
  const dst = nodeByIdMap.get(edge.end);
  if (src === dst || src?.isGroup || dst?.isGroup) {
    return undefined;
  }
  return { src, dst };
}

/** Whether a route has anything to draw: two of its points apart. */
const hasLength = (points: Point[]): boolean =>
  points.some((point, i) => {
    const before = points[i - 1];
    return before !== undefined && !samePoint(point, before, SQUARE_EPS);
  });

/**
 * Cuts each end of a route where it first meets the box of the node at that end. An end at a
 * shape that draws less than its box, such as a circle or a diamond, is not cut: where the
 * route meets the box can lie outside what the shape draws.
 */
function cropEnds(points: Point[], src?: Node, dst?: Node): Point[] {
  const dstRect = dst && drawsItsBox(dst) ? rectOfNodeBounds(dst) : undefined;
  const toEnd = dstRect ? cropAtBox(points, dstRect, false) : points;
  const srcRect = src && drawsItsBox(src) ? rectOfNodeBounds(src) : undefined;
  return srcRect ? cropAtBox(toEnd, srcRect, true) : toEnd;
}

/**
 * Ends every edge between two nodes where it first meets each node's box, so an arrowhead is
 * never drawn inside, and hidden by, the box. Self-loops, edges to groups, slanted segments and
 * ends at shapes that draw less than their box are left as they are, and so is a route that
 * cropping would leave with nothing to draw.
 *
 * @returns the original route of each edge that was cut, for rollback after endpoint preparation.
 */
export function cropEdgeEndsToShapes(
  edges: Edge[],
  nodeByIdMap: Map<string, Node>
): Map<Edge, Point[]> {
  const originals = new Map<Edge, Point[]>();
  for (const edge of edges) {
    if (edge.isLayoutOnly || !edge.points) continue;
    const ends = endsToCrop(edge, nodeByIdMap);
    if (!ends) continue;
    const points = cropEnds(edge.points, ends.src, ends.dst);
    if (points !== edge.points && hasLength(points)) {
      originals.set(edge, edge.points);
      edge.points = points;
    }
  }
  return originals;
}

/** Whether `p` lies within the corner clearance of a corner of `r`, in both directions. */
const againstCorner = (p: Point, r: RectBounds): boolean => {
  // Endpoint preparation leaves adjustments smaller than EPS in place.
  const clear = CORNER_CLEARANCE - EPS;
  return (
    Math.min(Math.abs(p.x - r.left), Math.abs(p.x - r.right)) < clear &&
    Math.min(Math.abs(p.y - r.top), Math.abs(p.y - r.bottom)) < clear
  );
};

export const runsThrough = (points: Point[], rect: RectBounds): boolean =>
  points.some((p, i) => i > 0 && segmentBoundsOverlapRect(points[i - 1]!, p, rect));

/** Whether either end of `points` lies against a corner of the box of the node it is at. */
function endsAgainstCorner(edge: Edge, points: Point[], nodeByIdMap: Map<string, Node>): boolean {
  const against = (id: string, point: Point | undefined): boolean => {
    const node = nodeByIdMap.get(id);
    const rect = node ? rectOfNodeBounds(node) : undefined;
    return rect !== undefined && point !== undefined && againstCorner(point, rect);
  };
  return against(edge.start, points[0]) || against(edge.end, points[points.length - 1]);
}

/**
 * Puts back the route an edge had before its ends were cut when the cut route, once its
 * endpoints are prepared, ends against a corner of an end box or runs through a node that the
 * earlier route kept clear of. Cutting only shortens a route to where it meets a box, so the
 * route it came from is the safe choice when the shorter one cannot be made so.
 */
export function revertUnsafeCrops(
  originals: ReadonlyMap<Edge, Point[]>,
  nodeByIdMap: Map<string, Node>
): void {
  const { realNodeRects, labelNodeRects } = collectNodeRectEntries(nodeByIdMap.values());
  const boxes = [...realNodeRects, ...labelNodeRects];
  for (const [edge, old] of originals) {
    const now = edge.points!;
    if (
      endsAgainstCorner(edge, now, nodeByIdMap) ||
      boxes.some(
        ({ id, rect }) =>
          id !== edge.labelNodeId && runsThrough(now, rect) && !runsThrough(old, rect)
      )
    ) {
      edge.points = old;
    }
  }
}

/** A bundled route may offer no free label position. Keep the detour that carried its label. */
export function restoreLabelledDetours(
  originals: ReadonlyMap<Edge, Point[]>,
  nodeByIdMap: Map<string, Node>
): void {
  for (const [edge, old] of originals) {
    const label = edge.labelNodeId && nodeByIdMap.get(edge.labelNodeId);
    const box = label && rectOfNodeBounds(label);
    if (box && !runsThrough(edge.points!, box) && runsThrough(old, box)) {
      edge.points = old;
    }
  }
}
