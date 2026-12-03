/** Bounding box over a list of points, kept in its own chunk out of `@mermaid-js/shared/layout`. */
import { RectUnion, type Rect } from './bounds.ts';

/** The smallest rectangle holding every point in `points`. */
export function pointsBox(points: readonly { readonly x: number; readonly y: number }[]): Rect {
  const box = new RectUnion();
  for (const p of points) box.add({ x: p.x, y: p.y, width: 0, height: 0 });
  return box.rect();
}
