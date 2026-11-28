// Ported from d2 lib/geo/point.go (d2 411e9ce52): the point record and the helpers the port
// uses so far. Later tickets add the functions their stages call, each from this Go file.

/**
 * Go's `*geo.Point`. A point is a mutable object and Go shares pointers to it, so the port
 * shares the object where Go shares the pointer and copies where Go calls `Copy`.
 */
export interface Point {
  x: number;
  y: number;
}

/** Go's `geo.NewPoint`. */
export function newPoint(x: number, y: number): Point {
  return { x, y };
}

/** Go's `(*Point).Copy`. */
export function copyPoint(point: Point): Point {
  return { x: point.x, y: point.y };
}
