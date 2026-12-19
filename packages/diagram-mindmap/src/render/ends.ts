// Edge ends on a grown cloud or bang (#1483, D785, D789): TALA ends a line on the box it gave a
// node, with whole-number points, and the cloud or bang Mermaid draws in that box bulges in from
// it, so the line stopped up to 3 px short. Each end on such a node runs on, along its last
// segment, to the outline that is drawn. A layout that does not grow the box (`layered`, `tree`)
// ends its lines where it always did.
import type { LayoutModelEdge, LayoutModelNode, RoutePoint } from '@mermaid-js/core/layout';
import { outlinePoints, type Outline, type Point } from '@mermaid-js/shared/shapes/outline';
import type { MindmapNodeView } from '../layout/prepare.ts';

/** How many pieces each arc of the outline is cut into. */
const STEPS = 48;

/**
 * Where the ray from `from` (in the outline's frame, centre at 0) along the unit direction `d`
 * first meets the outline, or undefined when it misses it. Each arc of the outline is cut
 * into {@link STEPS} pieces. For a layout that ends a line on the box round a cloud and not on the
 * cloud: the end runs on, along its line, to the outline that is drawn.
 */
function rayHit(o: Outline, from: Point, d: Point): Point | undefined {
  const c = outlinePoints(o, STEPS);
  let best = Infinity;
  for (let i = 0, j = c.length - 2; i < c.length; j = i, i += 2) {
    const [ex, ey] = [c[i]! - c[j]!, c[i + 1]! - c[j + 1]!];
    const [ax, ay] = [c[j]! - from.x, c[j + 1]! - from.y];
    const den = d.x * ey - d.y * ex;
    if (den === 0) continue;
    const k = (ax * ey - ay * ex) / den;
    const u = (ax * d.y - ay * d.x) / den;
    if (k >= 0 && u >= 0 && u <= 1 && k < best) best = k;
  }
  return best === Infinity ? undefined : { x: from.x + best * d.x, y: from.y + best * d.y };
}

/** `p`, the end of a segment that comes from `next`, run on along it to the node's outline. */
function onOutline(p: RoutePoint, next: RoutePoint, view: MindmapNodeView, at: LayoutModelNode) {
  const length = Math.hypot(next.x - p.x, next.y - p.y);
  if (length === 0 || !view.outline) return p;
  // From the route into the node.
  const d = { x: (p.x - next.x) / length, y: (p.y - next.y) / length };
  const centre = { x: at.x + view.frame.dx, y: at.y + view.frame.dy };
  const hit = rayHit(view.outline, { x: p.x - centre.x, y: p.y - centre.y }, d);
  return hit ? { ...p, x: hit.x + centre.x, y: hit.y + centre.y } : p;
}

/**
 * The route with each end on a grown cloud or bang taken to its outline. `view` and `box` are
 * the node as drawn (scaled to its box) and as placed.
 */
export function endsOnOutlines(
  route: LayoutModelEdge,
  source: { view: MindmapNodeView; box: LayoutModelNode } | undefined,
  target: { view: MindmapNodeView; box: LayoutModelNode } | undefined
): LayoutModelEdge {
  const points = [...route.points];
  const last = points.length - 1;
  if (source) points[0] = onOutline(points[0]!, points[1]!, source.view, source.box);
  if (target) points[last] = onOutline(points[last]!, points[last - 1]!, target.view, target.box);
  return { ...route, points };
}
