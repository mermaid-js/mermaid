/**
 * Line jumps ("hops") for edge crossings.
 *
 * Detects true segment crossings between edge polylines and rewrites the SVG
 * path of the later edge so the crossing renders as either a small arc
 * (`jumpStyle: 'arc'`) or a visible break (`jumpStyle: 'gap'`).
 *
 * The pure functions (`findEdgeIntersections`, `processEdgesWithJumps`) are
 * DOM-free. The DOM-side `applyLineJumpsToSvg` helper reads geometry from
 * layout data and leaves curved (non-`M`/`L`) rendered paths untouched.
 */

import type { D3Selection } from '../../types.js';
import { markerOffsets } from '../../utils/lineWithOffset.js';
import { resolveEdgeCornerRadius } from '../edgeCornerRadius.js';

/** Skip the jump if its clamped radius falls below this — avoids invisible
 * zero-length arcs on very crowded paths. */
const CORNER_EPSILON = 1e-5;

/**
 * Straight run kept between a hop and the bend next to it.
 *
 * Without it a hop may start exactly at the tangent point of a rounded corner,
 * so the path leaves the corner's quadratic and enters the arc with no straight
 * run between them. The two curves read as one malformed squiggle rather than
 * as a corner followed by a hop.
 */
const CORNER_JUMP_CLEARANCE = 2;

/**
 * Smallest share of the requested radius a hop may shrink to before it is
 * dropped instead of drawn.
 *
 * A hop close to a bend has little room, and the clamps below will happily fit
 * one into whatever is left. That is the wrong trade: an arc at half radius no
 * longer clears the stroke it is meant to hop, so the lines still touch and the
 * result looks like a rendering fault rather than a crossing. An undrawn hop is
 * just an ordinary crossing, which is what every diagram looked like before
 * hops existed — a much better failure than a broken-looking one.
 *
 * This happens for real: ELK routes subgraph-internal edges into lanes 10px
 * apart, and a 10px offset cannot hold a 7.07px corner cut plus a 6px hop, so
 * every crossing in such a lane was being drawn at 2.9px hard against the bend.
 */
const MIN_USEFUL_RADIUS_RATIO = 0.6;

export interface Point {
  x: number;
  y: number;
}

export interface EdgeGeom {
  id: string;
  points: Point[];
  /**
   * Optional curve hint matching `edge.curve` from the rendering layer.
   * When set, line jumps are only applied for orthogonal-friendly curves
   * (`'linear'`, `'rounded'`, `'step'`, `'stepBefore'`, `'stepAfter'`, or
   * undefined). Other curves (basis, monotoneX, …) are skipped to avoid
   * corrupting smoothed geometry.
   */
  curve?: string;
  /** Radius used by the original rounded path; rewrites must reproduce the same corner cuts. */
  cornerRadius?: number;
  /** Arrow type at the start (first point) — used to apply marker offset so
   * the rewritten path's endpoint matches the original rendered geometry and
   * the arrow marker orients correctly. */
  arrowTypeStart?: string;
  /** Arrow type at the end (last point). */
  arrowTypeEnd?: string;
  /** Keep bends/hops outside the straight marker lead-in (painted SVG units). */
  terminalClearanceStart?: number;
  terminalClearanceEnd?: number;
}

export interface LineJumpConfig {
  enabled: boolean;
  jumpRadius: number;
  jumpStyle: 'arc' | 'gap';
}

export function normalizeLineHops(value: unknown): false | 'arc' | 'gap' {
  if (value === false) {
    return false;
  }
  return value === 'gap' ? 'gap' : 'arc';
}

export interface Crossing {
  jumpEdgeId: string;
  otherEdgeId: string;
  /** Index of the segment within the jumping edge's polyline. */
  segIndex: number;
  /** Position of the crossing along the jumping edge's segment, 0..1. */
  t: number;
  point: Point;
  /** Segment and position on the other edge, used when the preferred edge has no room. */
  otherSegIndex: number;
  otherT: number;
}

const ENDPOINT_EPSILON = 1e-6;

interface Segment {
  a: Point;
  b: Point;
}

function buildSegmentList(points: Point[]): Segment[] {
  const segments: Segment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    segments.push({ a: points[i], b: points[i + 1] });
  }
  return segments;
}

interface SegmentIntersection {
  point: Point;
  tA: number;
  tB: number;
}

/**
 * Parametric segment-segment intersection. Returns null if the segments are
 * parallel, do not intersect, or only meet at one of their endpoints (within
 * `ENDPOINT_EPSILON`). Endpoint rejection prevents normal joins, T-junctions,
 * and shared-start edges from being treated as crossings.
 */
function segmentIntersection(
  a1: Point,
  a2: Point,
  b1: Point,
  b2: Point
): SegmentIntersection | null {
  const dxA = a2.x - a1.x;
  const dyA = a2.y - a1.y;
  const dxB = b2.x - b1.x;
  const dyB = b2.y - b1.y;

  const denom = dxA * dyB - dyA * dxB;
  if (denom === 0) {
    return null;
  }

  const dx = b1.x - a1.x;
  const dy = b1.y - a1.y;

  const tA = (dx * dyB - dy * dxB) / denom;
  const tB = (dx * dyA - dy * dxA) / denom;

  if (
    tA <= ENDPOINT_EPSILON ||
    tA >= 1 - ENDPOINT_EPSILON ||
    tB <= ENDPOINT_EPSILON ||
    tB >= 1 - ENDPOINT_EPSILON
  ) {
    return null;
  }

  return {
    point: { x: a1.x + tA * dxA, y: a1.y + tA * dyA },
    tA,
    tB,
  };
}

/** True if the segment is horizontally dominant (abs(dx) is at least abs(dy)).
 * Ties go to horizontal to keep pure-diagonal edges grouped with the
 * horizontal bucket — they don't occur in orthogonal layouts anyway. */
function isHorizontalSeg(seg: Segment): boolean {
  return Math.abs(seg.b.x - seg.a.x) >= Math.abs(seg.b.y - seg.a.y);
}

/**
 * True if a crossing on `edge`'s segment `segIndex` at parameter `t` falls
 * inside the stretch where the drawn stroke has left the polyline to round a
 * bend.
 *
 * Crossings are found on polylines, but a `rounded` edge is not drawn as its
 * polyline: `generateRoundedPath` replaces each bend with a quadratic that
 * departs the line up to `cutLen` before the vertex and rejoins it `cutLen`
 * after. Inside that stretch the polyline says the stroke is somewhere it is
 * not, so a "crossing" computed there is at best mislocated and at worst
 * fictional — and a hop drawn for it arches over blank paper while the two
 * strokes still touch alongside it.
 *
 * Only `rounded` edges lie this way; every other supported curve is drawn as
 * the polyline it describes.
 */
function crossingSitsInRoundedCorner(edge: EdgeGeom, segIndex: number, t: number): boolean {
  if (edge.curve !== 'rounded') {
    return false;
  }
  const pts = edge.points;
  const a = pts[segIndex];
  const b = pts[segIndex + 1];
  if (!a || !b) {
    return false;
  }
  const segLen = Math.hypot(b.x - a.x, b.y - a.y);
  const d = t * segLen;
  const cornerRadius = resolveEdgeCornerRadius(edge.cornerRadius);

  const entering =
    segIndex > 0 ? computeRoundedCorner(pts[segIndex - 1], a, b, cornerRadius) : null;
  if (entering && d < entering.cutLen) {
    return true;
  }

  const leaving =
    segIndex + 2 < pts.length ? computeRoundedCorner(a, b, pts[segIndex + 2], cornerRadius) : null;
  return leaving !== null && segLen - d < leaving.cutLen;
}

/**
 * Finds all interior segment-pair crossings across `edges`, skipping any
 * intersection that falls inside a rounded bend and assigning the preferred
 * jump to the horizontally dominant segment when the pair is orthogonal.
 */
export function findEdgeIntersections(edges: EdgeGeom[]): Crossing[] {
  const crossings: Crossing[] = [];

  for (let i = 0; i < edges.length; i++) {
    const edgeA = edges[i];
    const segmentsA = buildSegmentList(edgeA.points);
    for (let j = i + 1; j < edges.length; j++) {
      const edgeB = edges[j];
      const segmentsB = buildSegmentList(edgeB.points);

      for (const [si, segA] of segmentsA.entries()) {
        for (const [sj, segB] of segmentsB.entries()) {
          const hit = segmentIntersection(segA.a, segA.b, segB.a, segB.b);
          if (!hit) {
            continue;
          }

          // Either edge rounding a bend here means the polyline is not where
          // the stroke is, so there is nothing trustworthy to hop over.
          if (
            crossingSitsInRoundedCorner(edgeA, si, hit.tA) ||
            crossingSitsInRoundedCorner(edgeB, sj, hit.tB)
          ) {
            continue;
          }

          // Orthogonal-orientation rule: when one segment is horizontal-
          // dominant and the other vertical-dominant, the HORIZONTAL one
          // gets the jump (classic line-hop convention — arcs arch upward
          // over the vertical line beneath). Falls back to later-index-wins
          // when both segments share an orientation.
          const aHoriz = isHorizontalSeg(segA);
          const bHoriz = isHorizontalSeg(segB);
          const orthogonalPair = aHoriz !== bHoriz;
          const jumpOnA = orthogonalPair ? aHoriz : false;

          if (jumpOnA) {
            crossings.push({
              jumpEdgeId: edgeA.id,
              otherEdgeId: edgeB.id,
              segIndex: si,
              t: hit.tA,
              otherSegIndex: sj,
              otherT: hit.tB,
              point: hit.point,
            });
          } else {
            crossings.push({
              jumpEdgeId: edgeB.id,
              otherEdgeId: edgeA.id,
              segIndex: sj,
              t: hit.tB,
              otherSegIndex: si,
              otherT: hit.tA,
              point: hit.point,
            });
          }
        }
      }
    }
  }

  return crossings;
}

/** Formats a coordinate to at most 3 decimal places without trailing zeros. */
function fmt(n: number): string {
  // Strip trailing zeros so "5.00" → "5"; keep up to 3 decimals otherwise.
  const rounded = Math.round(n * 1000) / 1000;
  return Number.isInteger(rounded) ? `${rounded}` : `${rounded}`;
}

/** Formats a 2D point as an `"x,y"` SVG coordinate pair. */
function pointToString(p: Point): string {
  return `${fmt(p.x)},${fmt(p.y)}`;
}

/**
 * Determines the SVG arc sweep flag so the jump bumps in the conventional
 * direction: horizontal segments bump up (smaller y in SVG), vertical segments
 * bump right (larger x).
 */
function getArcSweepFlag(seg: Segment): 0 | 1 {
  const dx = seg.b.x - seg.a.x;
  const dy = seg.b.y - seg.a.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    // Horizontal-dominant: bump up (smaller y in SVG's y-down frame).
    // Going +x → sweep=1 sweeps through increasing angle 180°→270°→0°,
    //   which passes through (mid, y-r) = up.
    // Going -x → sweep=0 (reverse direction) also lands the bump above.
    return dx >= 0 ? 1 : 0;
  }
  // Vertical-dominant: bump right (positive x).
  // Going +y → sweep=1; going -y → sweep=0.
  return dy >= 0 ? 1 : 0;
}

interface JumpOnSegment {
  t: number;
  point: Point;
  /** Distance from segment start along the segment direction. */
  d: number;
  /** Effective radius after boundary + adjacency clamping. */
  r: number;
  crossing: Crossing;
}

/**
 * Shifts the first/last point inward along the edge direction by the amount
 * required for their arrow markers, matching `applyMarkerOffsetsToPoints` in
 * edges.js so the rewritten path ends exactly where the original did.
 */
function applyMarkerOffsets(points: Point[], edge: EdgeGeom): Point[] {
  if (points.length < 2) {
    return points.map((p) => ({ ...p }));
  }
  const out = points.map((p) => ({ ...p }));
  const startOff =
    edge.arrowTypeStart && markerOffsets[edge.arrowTypeStart as keyof typeof markerOffsets];
  if (startOff) {
    const a = points[0];
    const b = points[1];
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    out[0].x = a.x + startOff * Math.cos(ang);
    out[0].y = a.y + startOff * Math.sin(ang);
  }
  const endOff =
    edge.arrowTypeEnd && markerOffsets[edge.arrowTypeEnd as keyof typeof markerOffsets];
  if (endOff) {
    const n = points.length;
    const a = points[n - 2];
    const b = points[n - 1];
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    out[n - 1].x = b.x - endOff * Math.cos(ang);
    out[n - 1].y = b.y - endOff * Math.sin(ang);
  }
  return out;
}

/**
 * Emits the arc or gap command for a crossing, in the segment's direction.
 * Returns the part strings; caller inserts them in order.
 */
function emitJump(
  jump: JumpOnSegment,
  ux: number,
  uy: number,
  sweep: 0 | 1,
  style: 'arc' | 'gap'
): string[] {
  const cx = jump.point.x;
  const cy = jump.point.y;
  const pre = { x: cx - ux * jump.r, y: cy - uy * jump.r };
  const post = { x: cx + ux * jump.r, y: cy + uy * jump.r };
  const out = [`L${pointToString(pre)}`];
  if (style === 'arc') {
    out.push(`A${fmt(jump.r)},${fmt(jump.r)} 0 0 ${sweep} ${pointToString(post)}`);
  } else {
    out.push(`M${pointToString(post)}`);
  }
  return out;
}

/**
 * Mirrors the corner-rounding logic of `generateRoundedPath` in edges.js:
 * given a bend at `curr` between segments `prev→curr` and `curr→next`,
 * computes (startX, startY) just before curr on the incoming segment and
 * (endX, endY) just after curr on the outgoing segment, plus the Q control
 * point (which is curr itself). Returns `null` if the angle is degenerate
 * and the caller should just emit a straight `L curr`.
 */
interface RoundedCorner {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  ctrlX: number;
  ctrlY: number;
  /** How much the start of the rounded corner eats into the incoming segment. */
  cutLen: number;
}
function computeRoundedCorner(
  prev: Point,
  curr: Point,
  next: Point,
  radius: number
): RoundedCorner | null {
  const dx1 = curr.x - prev.x;
  const dy1 = curr.y - prev.y;
  const dx2 = next.x - curr.x;
  const dy2 = next.y - curr.y;
  const len1 = Math.hypot(dx1, dy1);
  const len2 = Math.hypot(dx2, dy2);
  if (len1 < CORNER_EPSILON || len2 < CORNER_EPSILON) {
    return null;
  }
  const nx1 = dx1 / len1;
  const ny1 = dy1 / len1;
  const nx2 = dx2 / len2;
  const ny2 = dy2 / len2;
  const dot = nx1 * nx2 + ny1 * ny2;
  const clamped = Math.max(-1, Math.min(1, dot));
  const angle = Math.acos(clamped);
  if (angle < CORNER_EPSILON || Math.abs(Math.PI - angle) < CORNER_EPSILON) {
    return null;
  }
  const cutLen = Math.min(radius / Math.sin(angle / 2), len1 / 2, len2 / 2);
  return {
    startX: curr.x - nx1 * cutLen,
    startY: curr.y - ny1 * cutLen,
    endX: curr.x + nx2 * cutLen,
    endY: curr.y + ny2 * cutLen,
    ctrlX: curr.x,
    ctrlY: curr.y,
    cutLen,
  };
}

function rewriteEdgePath(
  edge: EdgeGeom,
  jumps: Crossing[],
  config: LineJumpConfig,
  emitted?: Crossing[]
): string {
  const rawPoints = edge.points;
  if (rawPoints.length < 2) {
    return '';
  }

  // Match edges.js: shift the first/last point inward so arrow markers line up.
  const points = applyMarkerOffsets(rawPoints, edge);
  const rounded = edge.curve === 'rounded';
  // A hop replaces the rendered path, so it must use the renderer's exact corner contract.
  const cornerRadius = resolveEdgeCornerRadius(edge.cornerRadius);

  // Segment indices survive marker offsets, but t does not: project the
  // crossing onto the shortened segment so terminal clearance stays correct.
  const segments = buildSegmentList(points);
  const bySeg = new Map<number, JumpOnSegment[]>();
  for (const j of jumps) {
    const seg = segments[j.segIndex];
    if (!seg) {
      continue;
    }
    const list = bySeg.get(j.segIndex) ?? [];
    list.push({
      t: j.t,
      point: j.point,
      d: crossingDistance(seg, j.point),
      r: config.jumpRadius,
      crossing: j,
    });
    bySeg.set(j.segIndex, list);
  }

  const parts: string[] = [`M${pointToString(points[0])}`];
  // Running cursor along the current segment measured from seg.a.
  // Consumed at the front by the previous corner's cutLen (for rounded) and
  // after that by mid-segment jumps.
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const segLen = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y);
    const ux = segLen === 0 ? 0 : (seg.b.x - seg.a.x) / segLen;
    const uy = segLen === 0 ? 0 : (seg.b.y - seg.a.y) / segLen;
    const sweep = getArcSweepFlag(seg);

    // How much of the front of this segment was consumed by the previous
    // corner's Q end-point (endX,endY). Default 0.
    let segStartConsumed = 0;
    if (rounded && i > 0) {
      const corner = computeRoundedCorner(
        points[i - 1],
        points[i],
        points[i + 1] ?? points[i],
        cornerRadius
      );
      if (corner) {
        segStartConsumed = corner.cutLen;
      }
    }

    // Rounded: if there's a next corner ahead, we stop short of it by cutLen.
    let segEndStop = segLen;
    let upcomingCorner: RoundedCorner | null = null;
    if (rounded && i < segments.length - 1) {
      upcomingCorner = computeRoundedCorner(
        points[i],
        points[i + 1],
        points[i + 2] ?? points[i + 1],
        cornerRadius
      );
      if (upcomingCorner) {
        segEndStop = segLen - upcomingCorner.cutLen;
      }
    }

    if (i === 0) {
      segStartConsumed = Math.max(segStartConsumed, edge.terminalClearanceStart || 0);
    }
    if (i === segments.length - 1) {
      segEndStop = Math.min(segEndStop, segLen - (edge.terminalClearanceEnd || 0));
    }

    // Clamp each jump to the room between the bends at either end of the
    // segment, then drop the ones with too little room to be worth drawing.
    // Dropping happens BEFORE the adjacency pass below so that a hop being
    // squeezed out by a corner does not also shrink its neighbours.
    const minUsefulRadius = config.jumpRadius * MIN_USEFUL_RADIUS_RATIO;
    const segJumps = [...(bySeg.get(i) ?? [])]
      .sort((a, b) => a.t - b.t)
      .filter((j) => {
        const room = Math.min(j.d - segStartConsumed, segEndStop - j.d) - CORNER_JUMP_CLEARANCE;
        j.r = Math.min(j.r, room);
        return j.r >= minUsefulRadius;
      });
    for (let k = 0; k < segJumps.length - 1; k++) {
      const gap = segJumps[k + 1].d - segJumps[k].d;
      if (segJumps[k].r + segJumps[k + 1].r > gap) {
        const half = gap / 2;
        segJumps[k].r = Math.min(segJumps[k].r, half);
        segJumps[k + 1].r = Math.min(segJumps[k + 1].r, half);
      }
    }

    for (const j of segJumps) {
      // Checked AGAIN after the adjacency pass, not only before it. That pass
      // can halve a radius to keep two hops off each other, and a hop shrunk
      // that way is just as unreadable as one squeezed by a bend — same rule,
      // both times. Two crossings too close to carry a hop each carry none.
      if (j.r < minUsefulRadius) {
        continue;
      }
      parts.push(...emitJump(j, ux, uy, sweep, config.jumpStyle));
      emitted?.push(j.crossing);
    }

    // End of segment: either a straight L to seg.b (last segment or linear),
    // or a Q-corner into seg.b's neighborhood (rounded, middle).
    if (rounded && upcomingCorner) {
      parts.push(`L${fmt(upcomingCorner.startX)},${fmt(upcomingCorner.startY)}`);
      parts.push(
        `Q${fmt(upcomingCorner.ctrlX)},${fmt(upcomingCorner.ctrlY)} ${fmt(upcomingCorner.endX)},${fmt(upcomingCorner.endY)}`
      );
    } else {
      parts.push(`L${pointToString(seg.b)}`);
    }
  }

  return parts.join(' ');
}

/** Builds a straight `M ... L ...` SVG path string from an ordered point list. */
function plainPath(points: Point[]): string {
  if (points.length === 0) {
    return '';
  }
  const parts = [`M${pointToString(points[0])}`];
  for (let i = 1; i < points.length; i++) {
    parts.push(`L${pointToString(points[i])}`);
  }
  return parts.join(' ');
}

/** Distance along a segment, measured in the geometry actually painted. */
function crossingDistance(seg: Segment, point: Point): number {
  const dx = seg.b.x - seg.a.x;
  const dy = seg.b.y - seg.a.y;
  const length = Math.hypot(dx, dy);
  return length === 0 ? 0 : ((point.x - seg.a.x) * dx + (point.y - seg.a.y) * dy) / length;
}

/** Groups crossings by the ID of the edge scheduled to carry the jump. */
function groupCrossings(crossings: Crossing[]): Map<string, Crossing[]> {
  const grouped = new Map<string, Crossing[]>();
  for (const crossing of crossings) {
    const list = grouped.get(crossing.jumpEdgeId) ?? [];
    list.push(crossing);
    grouped.set(crossing.jumpEdgeId, list);
  }
  return grouped;
}

/** Mirrors the boundary and adjacency clamps in rewriteEdgePath. */
function availableJumpRadius(
  edge: EdgeGeom,
  crossing: Crossing,
  neighbours: Crossing[],
  radius: number
): number {
  if (!curveSupportsLineHops(edge.curve)) {
    return 0;
  }
  const points = applyMarkerOffsets(edge.points, edge);
  const i = crossing.segIndex;
  const a = points[i];
  const b = points[i + 1];
  if (!a || !b) {
    return 0;
  }
  const segment = { a, b };
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const d = crossingDistance(segment, crossing.point);
  const cornerRadius = resolveEdgeCornerRadius(edge.cornerRadius);
  const entering =
    edge.curve === 'rounded' && i > 0
      ? computeRoundedCorner(points[i - 1], a, b, cornerRadius)
      : null;
  const leaving =
    edge.curve === 'rounded' && i + 2 < points.length
      ? computeRoundedCorner(a, b, points[i + 2], cornerRadius)
      : null;
  let available = Math.min(
    radius,
    d -
      Math.max(entering?.cutLen ?? 0, i === 0 ? edge.terminalClearanceStart || 0 : 0) -
      CORNER_JUMP_CLEARANCE,
    length -
      Math.max(leaving?.cutLen ?? 0, i === points.length - 2 ? edge.terminalClearanceEnd || 0 : 0) -
      d -
      CORNER_JUMP_CLEARANCE
  );
  for (const neighbour of neighbours) {
    if (neighbour === crossing || neighbour.segIndex !== i) {
      continue;
    }
    const otherD = crossingDistance(segment, neighbour.point);
    available = Math.min(available, Math.abs(otherD - d) / 2);
  }
  return available;
}

/**
 * Keep the horizontal-over-vertical convention whenever it fits. A crossing
 * squeezed out by a bend or another hop can instead go on the other edge.
 * Decide which preferred hops are crowded BEFORE moving any of them, so an
 * earlier fallback cannot make a later crossing change its preferred choice.
 */
function planLineJumps(edges: EdgeGeom[], config: LineJumpConfig): Map<string, Crossing[]> {
  const crossings = findEdgeIntersections(edges);
  const original = groupCrossings(crossings);
  const planned = groupCrossings(crossings);
  const edgeById = new Map(edges.map((edge) => [edge.id, edge]));
  const minimum = config.jumpRadius * MIN_USEFUL_RADIUS_RATIO;
  for (const crossing of crossings) {
    const preferred = edgeById.get(crossing.jumpEdgeId)!;
    if (
      availableJumpRadius(
        preferred,
        crossing,
        original.get(preferred.id) ?? [],
        config.jumpRadius
      ) >= minimum
    ) {
      continue;
    }
    const other = edgeById.get(crossing.otherEdgeId)!;
    // Do not infer a crossing from the control polyline of a smoothing curve.
    if (!curveSupportsLineHops(preferred.curve) || !curveSupportsLineHops(other.curve)) {
      continue;
    }
    const alternative: Crossing = {
      jumpEdgeId: crossing.otherEdgeId,
      otherEdgeId: crossing.jumpEdgeId,
      segIndex: crossing.otherSegIndex,
      t: crossing.otherT,
      otherSegIndex: crossing.segIndex,
      otherT: crossing.t,
      point: crossing.point,
    };
    const neighbours = planned.get(other.id) ?? [];
    // Leave enough room for the full requested radius on the fallback edge.
    // Otherwise moving a crossing could shrink an existing, readable hop.
    if (
      availableJumpRadius(other, alternative, neighbours, config.jumpRadius) < config.jumpRadius
    ) {
      continue;
    }
    planned.set(
      preferred.id,
      planned.get(preferred.id)!.filter((item) => item !== crossing)
    );
    planned.set(other.id, [...neighbours, alternative]);
  }
  return planned;
}

/**
 * Rewrites each edge's polyline into an SVG path string with arc or gap hops
 * at planned crossings, or plain straight segments when `config.enabled` is false.
 */
export function processEdgesWithJumps(
  edges: EdgeGeom[],
  config: LineJumpConfig
): Map<string, string> {
  const result = new Map<string, string>();

  if (!config.enabled) {
    for (const edge of edges) {
      result.set(edge.id, plainPath(edge.points));
    }
    return result;
  }

  const jumpsByEdge = planLineJumps(edges, config);

  for (const edge of edges) {
    const jumps = jumpsByEdge.get(edge.id);
    if (!jumps || jumps.length === 0) {
      result.set(edge.id, plainPath(edge.points));
    } else {
      result.set(edge.id, rewriteEdgePath(edge, jumps, config));
    }
  }

  return result;
}

/**
 * Returns true iff the SVG path `d` is a straight-line path — only `M`/`L`/`m`/`l`
 * move/line commands plus their numeric coordinates (digits, sign, decimal point,
 * scientific-notation `e`, and `,`/space separators). Curved paths are skipped by
 * the caller.
 */
export function isStraightPath(d: string): boolean {
  return /^[\d\s+,.LMelm-]*$/.test(d);
}

/**
 * Returns true iff the named curve produces orthogonal-friendly segments that
 * can be safely re-emitted with line jumps. Includes `'rounded'` even though
 * its rendered `d` contains `Q` corner-rounding commands — when an edge with
 * a jump is rewritten the corner rounding is dropped in exchange for visible
 * arc hops at crossings, which is the desired trade-off.
 */
export function curveSupportsLineHops(curve: string | undefined): boolean {
  if (!curve) {
    return true;
  }
  return (
    curve === 'linear' ||
    curve === 'rounded' ||
    curve === 'step' ||
    curve === 'stepBefore' ||
    curve === 'stepAfter'
  );
}

/**
 * Decodes the `data-points` attribute set by edges.js at render time. This
 * gives us the exact point list edges.js used to emit the rendered path —
 * i.e. after node-boundary `intersect()` clipping and any orthogonalization,
 * but BEFORE `applyMarkerOffsetsToPoints`. Using these points guarantees the
 * rewrite's endpoints match the original rendered endpoints.
 */
function decodeDataPoints(raw: string | null): Point[] | null {
  if (!raw) {
    return null;
  }
  try {
    const json = typeof atob === 'function' ? atob(raw) : Buffer.from(raw, 'base64').toString();
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) {
      return null;
    }
    const pts: Point[] = [];
    for (const p of parsed) {
      if (p && typeof p.x === 'number' && typeof p.y === 'number') {
        pts.push({ x: p.x, y: p.y });
      }
    }
    return pts.length >= 2 ? pts : null;
  } catch {
    return null;
  }
}

/**
 * Patches the rendered SVG paths in `edgePathsGroup` for any edges that
 * cross. The true geometry is read from each path's `data-points` attribute
 * (written by edges.js at render time) so the rewrite's endpoints match
 * exactly what was originally rendered. Edges whose curve is a true
 * smoothing curve (`basis`, `monotoneX`, …) are skipped.
 */
export function applyLineJumpsToSvg(
  edgePathsGroup: D3Selection<SVGGElement>,
  edges: EdgeGeom[],
  config: LineJumpConfig
): void {
  if (!config.enabled) {
    return;
  }

  const groupNode = edgePathsGroup.node();
  if (!groupNode) {
    return;
  }

  // Build a metadata lookup so per-edge properties (curve, arrow types)
  // survive the DOM round-trip.
  const edgeMeta = new Map<string, EdgeGeom>();
  for (const e of edges) {
    edgeMeta.set(e.id, e);
  }

  // Collect geometry from each path's data-points, preferring that over the
  // incoming `edges[].points` which came from pre-render layout state.
  // Index the paths by their own `data-id` instead of building one selector per
  // edge. An id is author-controlled, so interpolating it into a selector needs
  // `CSS.escape`, which is not guaranteed outside a browser — and the fallback
  // of using the id raw turns a trailing backslash into a `SyntaxError` that
  // aborts the whole render. Reading the attribute avoids the selector entirely.
  const pathByDataId = new Map<string, Element>();
  for (const el of groupNode.querySelectorAll('path[data-id]')) {
    const id = el.getAttribute('data-id');
    if (id !== null && !pathByDataId.has(id)) {
      pathByDataId.set(id, el);
    }
  }

  const renderedEdges: EdgeGeom[] = [];
  for (const e of edges) {
    const pathEl = pathByDataId.get(e.id);
    if (!pathEl) {
      continue;
    }
    const decoded = decodeDataPoints(pathEl.getAttribute('data-points'));
    const points = decoded ?? e.points;
    renderedEdges.push({ ...e, points });
  }

  const jumpsByEdge = planLineJumps(renderedEdges, config);

  for (const renderedEdge of renderedEdges) {
    const jumps = jumpsByEdge.get(renderedEdge.id);
    if (!jumps || jumps.length === 0) {
      continue;
    }
    const meta = edgeMeta.get(renderedEdge.id);
    const curveHint = meta?.curve;
    if (curveHint !== undefined && !curveSupportsLineHops(curveHint)) {
      continue;
    }

    const pathEl = pathByDataId.get(renderedEdge.id);
    if (!pathEl) {
      continue;
    }

    if (curveHint === undefined) {
      const currentD = pathEl.getAttribute('d') ?? '';
      if (!isStraightPath(currentD)) {
        continue;
      }
    }

    const emitted: Crossing[] = [];
    replaceEdgePath(pathEl, rewriteEdgePath(renderedEdge, jumps, config, emitted));
  }
}

/** Replace painted geometry without losing renderer-owned marker clearance. */
export function replaceEdgePath(pathEl: Element, newD: string): void {
  // Read the ORIGINAL stroke-dasharray before rewriting so we can
  // recompute it against the new total length. The `neo` look emits:
  //   stroke-dasharray: 0 <oValueS> <len - oValueS - oValueE> <oValueE>;
  // which hides the first oValueS and last oValueE pixels of the stroke
  // — this is what actually prevents the stroke from poking into the arrow
  // marker body. Our rewritten path has a different length, so without
  // updating the "on" portion the hidden tail ends up in the wrong place.
  const originalStyle = pathEl.getAttribute('style') ?? '';
  // Only the renderer-owned solid clearance array may be recalculated.
  // Dashed, dotted, animated and user-authored arrays must remain intact.
  const dasharrayMatch =
    pathEl.getAttribute('data-line-hop-dasharray') === 'true'
      ? /^stroke-dasharray\s*:\s*0\s+([\d.]+)\s+[\d.]+\s+([\d.]+)\s*(?:;|$)/.exec(originalStyle)
      : null;
  const preservedOValueS = dasharrayMatch ? Number.parseFloat(dasharrayMatch[1]) : null;
  const preservedOValueE = dasharrayMatch ? Number.parseFloat(dasharrayMatch[2]) : null;

  pathEl.setAttribute('d', newD);

  if (
    preservedOValueS !== null &&
    preservedOValueE !== null &&
    typeof (pathEl as SVGPathElement).getTotalLength === 'function'
  ) {
    const newLen = (pathEl as SVGPathElement).getTotalLength();
    const onLen = Math.max(0, newLen - preservedOValueS - preservedOValueE);
    const newDasharray = `0 ${preservedOValueS} ${onLen} ${preservedOValueE}`;
    const cleaned = originalStyle
      .replace(/^stroke-dasharray\s*:[^;]*;?/, `stroke-dasharray: ${newDasharray};`)
      .replace(/;\s*;+/g, ';');
    pathEl.setAttribute('style', cleaned);
  }
}
