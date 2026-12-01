/**
 * Geometry the event modeling layouts share: the arrowhead at a route's end and the rectangles
 * of everything drawn. Its own file so that the swimlane prototype (#1426) and the type's own
 * layout both import it.
 */
import { EVENTMODELING_METRICS as M } from './metrics.ts';
import type {
  EventModelBoxLayout,
  EventModelLaneLayout,
  EventModelRelationLayout,
  Point,
  Rect,
} from './types.ts';

/**
 * The arrowhead with its tip at `tip`, pointing along the unit vector (`ux`, `uy`): base corner,
 * tip, base corner. The renderer takes the direction from the drawn path when a curve is set
 * (D760).
 */
export function headAt(tip: Point, ux: number, uy: number): [Point, Point, Point] {
  const bx = tip.x - ux * M.headLength;
  const by = tip.y - uy * M.headLength;
  const half = M.headWidth / 2;
  return [{ x: bx - uy * half, y: by + ux * half }, tip, { x: bx + uy * half, y: by - ux * half }];
}

/** Every drawn part as a rectangle: the bounds and the invariants' containment check read it. */
export function drawn(
  lanes: readonly EventModelLaneLayout[],
  boxes: readonly EventModelBoxLayout[],
  relations: readonly EventModelRelationLayout[]
): Rect[] {
  const out: Rect[] = [];
  for (const lane of lanes) out.push(lane, lane.label);
  for (const box of boxes) {
    out.push(box, box.name);
    if (box.data) out.push(box.data);
  }
  for (const r of relations)
    for (const p of [...r.points, ...r.head]) out.push({ x: p.x, y: p.y, width: 0, height: 0 });
  return out;
}
