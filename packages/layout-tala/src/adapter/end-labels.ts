// Mermaid's own code, under the MIT License: see the NOTICE file.

// The Mermaid adapter's end labels: each one clear of the nodes and of every other label. Not
// from TALA.
//
// TALA places an arrowhead label beside its route's last segment, and two routes that share a
// port (two self-loops on one class, with a multiplicity at each end) give two labels the same
// place. D2 draws them over each other; v13's layout invariants forbid it (D102). The out pass
// slides the later label along its segment, away from the node, until it is clear.

import type { LayoutGraph, LayoutModel, Point as ModelPoint, Size } from '@mermaid-js/core/layout';

interface Rect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** How much two boxes may overlap and still count as clear, as `validateLayout` holds it. */
const SLACK = 0.5;
/** The room kept between a label and what it was moved clear of. */
const GAP = 2;
/** How many label lengths the slide may take. */
const SLIDES = 6;

const rectOf = (at: ModelPoint, size: Size): Rect => ({
  x0: at.x - size.width / 2,
  y0: at.y - size.height / 2,
  x1: at.x + size.width / 2,
  y1: at.y + size.height / 2,
});

/** Whether the two boxes share more than the slack along both axes. */
const overlaps = (a: Rect, b: Rect): boolean =>
  Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > SLACK &&
  Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > SLACK;

/** The route's end segment, pointing away from the node: its unit direction and its length. */
interface EndSegment {
  readonly x: number;
  readonly y: number;
  readonly length: number;
}

function awayFrom(points: readonly ModelPoint[], atStart: boolean): EndSegment {
  const [from, to] = atStart
    ? [points[0] as ModelPoint, points[1] as ModelPoint]
    : [points.at(-1) as ModelPoint, points.at(-2) as ModelPoint];
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const [x, y] = length === 0 ? [0, 0] : [(to.x - from.x) / length, (to.y - from.y) / length];
  return { x, y, length };
}

/**
 * Moves each end label of `model` that overlaps a node or another edge's label along its route's
 * end segment, away from the node, to the first place that is clear. A label with no such place
 * stays where TALA put it.
 */
export function clearEndLabels(model: LayoutModel, source: LayoutGraph): void {
  const placed: Rect[] = [];
  const nodes = [...model.nodes.values()].map((n) => rectOf(n, n));
  const free = (r: Rect): boolean => ![...nodes, ...placed].some((o) => overlaps(r, o));
  for (const e of source.edges) {
    const m = model.edges.get(e.id);
    if (m?.label && e.label) placed.push(rectOf(m.label, e.label));
  }
  for (const e of source.edges) {
    const m = model.edges.get(e.id);
    if (m === undefined) continue;
    if (e.startLabel && m.startLabel) {
      m.startLabel = cleared(m.startLabel, e.startLabel, awayFrom(m.points, true), free);
      placed.push(rectOf(m.startLabel, e.startLabel));
    }
    if (e.endLabel && m.endLabel) {
      m.endLabel = cleared(m.endLabel, e.endLabel, awayFrom(m.points, false), free);
      placed.push(rectOf(m.endLabel, e.endLabel));
    }
  }
}

/** `at`, or the first place along the end segment `away` where a label of `size` is `free`. */
function cleared(
  at: ModelPoint,
  size: Size,
  away: EndSegment,
  free: (r: Rect) => boolean
): ModelPoint {
  if (free(rectOf(at, size))) return at;
  const step = Math.abs(away.x) * size.width + Math.abs(away.y) * size.height + GAP;
  // The label stays on its end segment: it slides no further than the segment is long.
  for (let k = 1; k <= SLIDES && step * k <= away.length; k++) {
    const moved = { x: at.x + away.x * step * k, y: at.y + away.y * step * k };
    if (free(rectOf(moved, size))) return moved;
  }
  return at;
}
