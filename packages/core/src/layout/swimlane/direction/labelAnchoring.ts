// Ported from v12 `swimlanes/direction/labelAnchoring.ts` at upstream `c9b12739f` (D532). Changed:
// types tightened for `noUncheckedIndexedAccess`; v12 `Edge`/`Node` are the engine's
// `layoutData.ts` types.
/* eslint-disable complexity, max-lines-per-function -- v12's file kept whole so upstream fixes port by hand (D532) */
// cspell:ignore Helmers Wybrow
import type { Point } from '../../types.ts';
import { EDGE_ROUTING } from '../config.ts';
import type { Edge, Node } from '../layoutData.ts';
import {
  dedupeConsecutivePoints,
  inflateRect,
  rectContainsRect,
  rectFromCenterSize,
  rectOfNodeBounds,
  rectsOverlap,
  segmentBoundsOverlapRect,
} from './geometry.ts';
import type { RectBounds } from './geometry.ts';
import { buildLaneModel } from '../lanes.ts';

const EPS = 1e-3;
const MARKER_CLEARANCE_LENGTH = 10;
const MARKER_CLEARANCE_HALF_WIDTH = 7;

function markerClearanceRectFor(
  pts: { x: number; y: number }[],
  atStart: boolean
): RectBounds | undefined {
  const terminalIndex = atStart ? 0 : pts.length - 1;
  const step = atStart ? 1 : -1;
  const tip = pts[terminalIndex];
  const inner = pts[terminalIndex + step];
  if (!tip || !inner) {
    return undefined;
  }

  const dx = inner.x - tip.x;
  const dy = inner.y - tip.y;
  const len = Math.abs(dx) + Math.abs(dy);
  if (len < EPS) {
    return undefined;
  }

  if (Math.abs(dy) <= EPS) {
    const x2 = tip.x + Math.sign(dx) * MARKER_CLEARANCE_LENGTH;
    return {
      left: Math.min(tip.x, x2),
      right: Math.max(tip.x, x2),
      top: tip.y - MARKER_CLEARANCE_HALF_WIDTH,
      bottom: tip.y + MARKER_CLEARANCE_HALF_WIDTH,
    };
  }

  if (Math.abs(dx) <= EPS) {
    const y2 = tip.y + Math.sign(dy) * MARKER_CLEARANCE_LENGTH;
    return {
      left: tip.x - MARKER_CLEARANCE_HALF_WIDTH,
      right: tip.x + MARKER_CLEARANCE_HALF_WIDTH,
      top: Math.min(tip.y, y2),
      bottom: Math.max(tip.y, y2),
    };
  }

  return {
    left: Math.min(tip.x, inner.x),
    right: Math.max(tip.x, inner.x),
    top: Math.min(tip.y, inner.y),
    bottom: Math.max(tip.y, inner.y),
  };
}

/** Whether `b` lies on a straight run from `a` to `c`: the line neither turns there nor doubles back. */
function isStraightJoin(a: Point, b: Point, c: Point): boolean {
  const first = { x: b.x - a.x, y: b.y - a.y };
  const second = { x: c.x - b.x, y: c.y - b.y };
  // The cross product over the chord is how far `b` lies off the line from `a` to `c`.
  const chord = Math.hypot(c.x - a.x, c.y - a.y);
  return (
    first.x * second.x + first.y * second.y > 0 &&
    Math.abs(first.x * second.y - first.y * second.x) < EPS * chord
  );
}

/** The route without consecutive duplicates or straight-through joins, so each segment ends at a bend. */
function withoutStraightJoins(route: Point[]): Point[] {
  const points = dedupeConsecutivePoints(route, EPS);
  return points.filter((point, i) => {
    const before = points[i - 1];
    const after = points[i + 1];
    return !before || !after || !isStraightJoin(before, point, after);
  });
}

function normalizeRect(rect: RectBounds): RectBounds {
  return {
    left: Math.min(rect.left, rect.right),
    right: Math.max(rect.left, rect.right),
    top: Math.min(rect.top, rect.bottom),
    bottom: Math.max(rect.top, rect.bottom),
  };
}

function labelOverlapsOwnMarker(rect: RectBounds, pts: { x: number; y: number }[]): boolean {
  const visiblePts = dedupeConsecutivePoints(pts);
  const startMarker = markerClearanceRectFor(visiblePts, true);
  const endMarker = markerClearanceRectFor(visiblePts, false);
  return [startMarker, endMarker].some(
    (marker) => marker && rectsOverlap(rect, normalizeRect(marker))
  );
}

/** The midpoint of a segment, then the places at `ts` along it. */
function midpointThen<S extends { midX: number; midY: number }>(
  seg: S,
  ts: number[],
  anchorAtT: (seg: S, t: number) => { midX: number; midY: number }
): { midX: number; midY: number }[] {
  return [{ midX: seg.midX, midY: seg.midY }, ...ts.map((t) => anchorAtT(seg, t))];
}

export function anchorLabelsToPolyline(edges: Edge[], nodeByIdMap: Map<string, Node>): void {
  // Build a set of foreign polylines once for overlap checks. Labelled
  // originals that haven't been anchored yet are still included — their
  // polylines exist, even if their labels haven't moved.
  type RectLite = RectBounds;
  interface SegmentLite {
    edgeId: string;
    p1: { x: number; y: number };
    p2: { x: number; y: number };
  }
  const allEdgeSegments: SegmentLite[] = [];
  for (const other of edges) {
    if (other.isLayoutOnly) {
      continue;
    }
    const pts = other.points;
    if (!pts || pts.length < 2) {
      continue;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      allEdgeSegments.push({ edgeId: other.id, p1: pts[i]!, p2: pts[i + 1]! });
    }
  }

  const foreignNodeRects: { nodeId: string; rect: RectLite }[] = [];
  // Collect top-level lane groups so we can re-assign a label's parentId to
  // whichever lane geometrically contains its anchored position. Without
  // this, labels whose anchor crosses a lane boundary are reported as
  // node-overlap violations against sibling lane groups.
  const laneGroups: { id: string; rect: RectLite }[] = [];
  const laneModel = buildLaneModel([...nodeByIdMap.values()]);
  for (const n of nodeByIdMap.values()) {
    const isGroup = n.isGroup;
    if (laneModel.isLane(n.id)) {
      const rect = rectOfNodeBounds(n);
      if (rect) {
        laneGroups.push({
          id: n.id,
          rect,
        });
      }
      continue;
    }
    if (isGroup) {
      continue;
    }
    if (n.isEdgeLabel) {
      continue;
    }
    const rect = rectOfNodeBounds(n);
    if (!rect) {
      continue;
    }
    foreignNodeRects.push({
      nodeId: n.id,
      rect,
    });
  }

  // Inflation margin for foreign-edge / foreign-node proximity. The layout
  // validator's `edge-border-hugging` check fires when a polyline runs
  // within ~2u of a label's visual border (EPS_BORDER). Inflate the label
  // rect we test by a little more than that when rejecting candidates, so
  // no chosen placement will trigger the hug check. 3u preserves the buffer
  // used by the old pre-label detour pass.
  const LABEL_PLACEMENT_BUFFER = 3;
  const LABEL_LANE_MARGIN = 1;
  // Mermaid's point marker occupies roughly 10u at the edge endpoint; keep
  // labels a little farther away so the arrowhead remains visually readable.
  const LABEL_ENDPOINT_CLEARANCE = 12;
  // Bend clearance around a rounded corner: `drawRoute` uses a circular arc of
  // tangent length `CORNER_RADIUS` (5 px), and `CORNER_RADIUS * sqrt(2)` (~7.07 px)
  // is v12's bend-clearance margin kept for parity.
  const LABEL_BEND_CLEARANCE = EDGE_ROUTING.CORNER_RADIUS * Math.SQRT2;

  const labelOverlapsForeignNode = (labelId: string, rect: RectLite): boolean => {
    const buffered = inflateRect(rect, LABEL_PLACEMENT_BUFFER);
    for (const { nodeId, rect: nr } of foreignNodeRects) {
      if (nodeId === labelId) {
        continue;
      }
      if (rectsOverlap(buffered, nr)) {
        return true;
      }
    }
    return false;
  };

  const labelOverlapsForeignEdge = (edgeId: string, rect: RectLite): boolean => {
    const buffered = inflateRect(rect, LABEL_PLACEMENT_BUFFER);
    for (const s of allEdgeSegments) {
      if (s.edgeId === edgeId) {
        continue;
      }
      if (segmentBoundsOverlapRect(s.p1, s.p2, buffered)) {
        return true;
      }
    }
    return false;
  };

  const labelOverlapsAnything = (labelId: string, edgeId: string, rect: RectLite): boolean =>
    labelOverlapsForeignNode(labelId, rect) || labelOverlapsForeignEdge(edgeId, rect);

  const placedLabelRects: { labelId: string; rect: RectLite }[] = [];

  const findContainingLane = (rect: RectLite): string | undefined => {
    for (const { id, rect: laneRect } of laneGroups) {
      if (rectContainsRect(laneRect, rect)) {
        return id;
      }
    }
    return undefined;
  };

  const overlapsPlacedLabel = (labelId: string, rect: RectLite): boolean =>
    placedLabelRects.some(
      (placed) => placed.labelId !== labelId && rectsOverlap(rect, placed.rect)
    );

  interface SegmentCandidate {
    idx: number;
    length: number;
    orientation: 'horizontal' | 'vertical';
    midX: number;
    midY: number;
  }

  for (const edge of edges) {
    if (edge.isLayoutOnly) {
      continue;
    }
    const labelId = edge.labelNodeId;
    if (!labelId) {
      continue;
    }
    const labelNode = nodeByIdMap.get(labelId);
    if (!labelNode) {
      continue;
    }
    const pts = edge.points ? withoutStraightJoins(edge.points) : undefined;
    if (!pts || pts.length < 2) {
      continue;
    }
    const lw = labelNode.width ?? 0;
    const lh = labelNode.height ?? 0;
    if (lw <= 0 || lh <= 0) {
      continue;
    }

    // Collect every non-zero segment with orientation.
    const segments: SegmentCandidate[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const dx = Math.abs(a.x - b.x);
      const dy = Math.abs(a.y - b.y);
      if (dx < EPS && dy < EPS) {
        continue;
      }
      if (dx >= EPS && dy >= EPS) {
        continue; // non-orthogonal — should not happen post-orthogonalize
      }
      segments.push({
        idx: i,
        length: dx + dy,
        orientation: dx >= EPS ? 'horizontal' : 'vertical',
        midX: (a.x + b.x) / 2,
        midY: (a.y + b.y) / 2,
      });
    }

    if (segments.length === 0) {
      continue;
    }

    // §118: middle segments only (exclude first and last). Fall back to
    // any segment if the polyline has fewer than 3 segments (the paper is
    // silent on degenerate cases — Mermaid calibration).
    const middleSegments = segments.length >= 3 ? segments.slice(1, -1) : segments;
    const poolBase = middleSegments.length > 0 ? middleSegments : segments;

    // Label long axis: horizontal if wider than tall, else vertical. The
    // label is drawn horizontally inside its bbox regardless, so the long
    // axis only drives preference, not hard filtering.
    const labelLongAxis: 'horizontal' | 'vertical' = lw >= lh ? 'horizontal' : 'vertical';

    // Candidate ranking: (a) length >= labelExtent + 2, (b) orientation
    // matching label long axis preferred, (c) longest tie-break.
    const rankSegments = (pool: SegmentCandidate[]): SegmentCandidate[] => {
      return [...pool].sort((a, b) => {
        const aLongAxis = a.orientation === labelLongAxis;
        const bLongAxis = b.orientation === labelLongAxis;
        if (aLongAxis !== bLongAxis) {
          return aLongAxis ? -1 : 1;
        }
        const aFits = a.length >= (a.orientation === 'horizontal' ? lw : lh) + 2;
        const bFits = b.length >= (b.orientation === 'horizontal' ? lw : lh) + 2;
        if (aFits !== bFits) {
          return aFits ? -1 : 1;
        }
        return b.length - a.length;
      });
    };

    // Try the middle-segment pool first (§118), then expand to include
    // every orthogonal segment if the middle-only pool yields no
    // lane-containing, overlap-free candidate. The "any segment" expansion
    // is a Mermaid-specific adaptation for cross-lane edges whose only
    // middle segment is the vertical lane-crossing leg (which by
    // construction straddles a lane boundary and cannot host the label).
    //
    // Per-segment, if the midpoint (t=0.5) collides with a foreign edge
    // or label, walk along the segment at additional parametric positions
    // t ∈ {0.25, 0.75, 0.15, 0.85, 0.1, 0.9} before moving on. Helmers diss.pdf
    // §118 requires "one of e's middle segments" but is silent on the
    // exact anchor position along that segment, so along-segment shift is
    // consistent with the paper (Mermaid adaptation). Paper-adjacent to
    // Wybrow-Marriott alley-midpoint centering (src `e8804c93`), which
    // picks the placement with widest clearance to foreign geometry.
    const firstVisibleSegment = segments[0];
    const lastVisibleSegment = segments[segments.length - 1];
    const ALONG_SEGMENT_TS = [0.5, 0.25, 0.75, 0.05, 0.95, 0.15, 0.85, 0.1, 0.9];
    const anchorAtT = (seg: SegmentCandidate, t: number): { midX: number; midY: number } => {
      const a = pts[seg.idx]!;
      const b = pts[seg.idx + 1]!;
      return {
        midX: a.x + (b.x - a.x) * t,
        midY: a.y + (b.y - a.y) * t,
      };
    };
    const clamp = (value: number, min: number, max: number): number =>
      Math.min(max, Math.max(min, value));
    const pointInsideRectInclusive = (
      point: { midX: number; midY: number },
      rect: RectLite
    ): boolean =>
      point.midX >= rect.left - EPS &&
      point.midX <= rect.right + EPS &&
      point.midY >= rect.top - EPS &&
      point.midY <= rect.bottom + EPS;
    const placementForAnchor = (anchor: {
      midX: number;
      midY: number;
    }): { laneId: string; anchor: { midX: number; midY: number }; rect: RectLite } | undefined => {
      const centeredRect = rectFromCenterSize(anchor.midX, anchor.midY, lw, lh);
      const centeredLane = findContainingLane(centeredRect);
      if (centeredLane) {
        return { laneId: centeredLane, anchor, rect: centeredRect };
      }

      // If the segment is close to a lane border, keep the label box inside
      // the lane while requiring the original segment point to remain inside
      // that box. The validator then sees the edge passing through the label.
      const containingLane = laneGroups.find(({ rect }) => pointInsideRectInclusive(anchor, rect));
      if (!containingLane) {
        return undefined;
      }

      const minX = containingLane.rect.left + lw / 2 + LABEL_LANE_MARGIN;
      const maxX = containingLane.rect.right - lw / 2 - LABEL_LANE_MARGIN;
      const minY = containingLane.rect.top + lh / 2 + LABEL_LANE_MARGIN;
      const maxY = containingLane.rect.bottom - lh / 2 - LABEL_LANE_MARGIN;
      if (minX > maxX || minY > maxY) {
        return undefined;
      }

      const clampedAnchor = {
        midX: clamp(anchor.midX, minX, maxX),
        midY: clamp(anchor.midY, minY, maxY),
      };
      const clampedRect = rectFromCenterSize(clampedAnchor.midX, clampedAnchor.midY, lw, lh);
      return pointInsideRectInclusive(anchor, clampedRect)
        ? { laneId: containingLane.id, anchor: clampedAnchor, rect: clampedRect }
        : undefined;
    };
    const distanceAlongSegment = (
      seg: SegmentCandidate,
      anchor: { midX: number; midY: number },
      endpoint: { x: number; y: number }
    ): number =>
      seg.orientation === 'horizontal'
        ? Math.abs(anchor.midX - endpoint.x)
        : Math.abs(anchor.midY - endpoint.y);
    const labelHalfExtentOf = (seg: SegmentCandidate): number =>
      seg.orientation === 'horizontal' ? lw / 2 : lh / 2;
    const labelClearsTerminalEndpoints = (
      seg: SegmentCandidate,
      anchor: { midX: number; midY: number }
    ): boolean => {
      const requiredDistance = labelHalfExtentOf(seg) + LABEL_ENDPOINT_CLEARANCE;
      if (seg === firstVisibleSegment) {
        const start = pts[seg.idx]!;
        if (distanceAlongSegment(seg, anchor, start) + EPS < requiredDistance) {
          return false;
        }
      }
      if (seg === lastVisibleSegment) {
        const end = pts[seg.idx + 1]!;
        if (distanceAlongSegment(seg, anchor, end) + EPS < requiredDistance) {
          return false;
        }
      }
      return clearsBends(seg, anchor);
    };
    // A label keeps its box off the bends at either end of its segment, where the line turns.
    const clearsBends = (
      seg: SegmentCandidate,
      anchor: { midX: number; midY: number }
    ): boolean => {
      const bends = [
        seg === firstVisibleSegment ? undefined : pts[seg.idx],
        seg === lastVisibleSegment ? undefined : pts[seg.idx + 1],
      ];
      return bends.every(
        (bend) =>
          !bend ||
          distanceAlongSegment(seg, anchor, bend) + EPS >=
            labelHalfExtentOf(seg) + LABEL_BEND_CLEARANCE
      );
    };
    // Where along a leg the label clears both ends: the fixed positions can all miss a narrow range,
    // so the range itself is sampled, middle first, then towards each end.
    // `endClearance` is what the box keeps from a route end; a bend always gets its own.
    const clearRangeTs = (
      seg: SegmentCandidate,
      endClearance = labelHalfExtentOf(seg) + LABEL_ENDPOINT_CLEARANCE,
      fractions = [0.5, 0.25, 0.75, 0.1, 0.9]
    ): number[] => {
      if (fractions.length === 0) {
        return [];
      }
      const bendClearance = labelHalfExtentOf(seg) + LABEL_BEND_CLEARANCE;
      const low = (seg === firstVisibleSegment ? endClearance : bendClearance) / seg.length;
      const high = 1 - (seg === lastVisibleSegment ? endClearance : bendClearance) / seg.length;
      if (low > high + EPS) {
        return [];
      }
      if (high - low <= EPS) {
        return [(low + high) / 2];
      }
      return fractions.map((f) => low + (high - low) * f);
    };
    const trySegmentTs = (
      seg: SegmentCandidate,
      ts: readonly number[]
    ): { laneId: string; anchor: { midX: number; midY: number } } | undefined => {
      for (const t of ts) {
        const placement = placementForAnchor(anchorAtT(seg, t));
        if (!placement || !labelClearsTerminalEndpoints(seg, placement.anchor)) {
          continue;
        }
        if (labelOverlapsOwnMarker(placement.rect, pts)) {
          continue;
        }
        if (overlapsPlacedLabel(labelId, placement.rect)) {
          continue;
        }
        if (!labelOverlapsAnything(labelId, edge.id, placement.rect)) {
          return { laneId: placement.laneId, anchor: placement.anchor };
        }
      }
      return undefined;
    };
    const tryPool = (
      pool: SegmentCandidate[]
    ): { laneId: string; anchor: { midX: number; midY: number } } | undefined => {
      const rankedPool = rankSegments(pool);
      for (const seg of rankedPool) {
        const match = trySegmentTs(seg, ALONG_SEGMENT_TS) ?? trySegmentTs(seg, clearRangeTs(seg));
        if (match) {
          return match;
        }
      }
      return undefined;
    };

    const findLaneContainingFallback = (
      pool: SegmentCandidate[],
      requireEndpointClearance: boolean,
      allowForeignEdgeOverlap = false,
      offMiddle: number[] = []
    ): { laneId: string; anchor: { midX: number; midY: number } } | undefined => {
      const rankedPool = rankSegments(pool);
      for (const seg of rankedPool) {
        const ts = offMiddle.length > 0 ? clearRangeTs(seg, 0, offMiddle) : [];
        for (const anchor of midpointThen(seg, ts, anchorAtT)) {
          const placement = placementForAnchor(anchor);
          const clears =
            placement &&
            (requireEndpointClearance
              ? labelClearsTerminalEndpoints(seg, placement.anchor)
              : clearsBends(seg, placement.anchor));
          if (
            placement &&
            clears &&
            !labelOverlapsOwnMarker(placement.rect, pts) &&
            !overlapsPlacedLabel(labelId, placement.rect) &&
            !labelOverlapsForeignNode(labelId, placement.rect) &&
            (allowForeignEdgeOverlap || !labelOverlapsForeignEdge(edge.id, placement.rect))
          ) {
            return { laneId: placement.laneId, anchor: placement.anchor };
          }
        }
      }
      return undefined;
    };

    const chosen =
      tryPool(poolBase) ??
      (poolBase.length < segments.length ? tryPool(segments) : undefined) ??
      findLaneContainingFallback(segments, true) ??
      findLaneContainingFallback(segments, false) ??
      findLaneContainingFallback(segments, false, true) ??
      // Last, so a label placed by the stages above stays there: the ends of what the bends leave.
      findLaneContainingFallback(segments, false, false, [0.5, 0, 1]);

    if (chosen) {
      labelNode.x = chosen.anchor.midX;
      labelNode.y = chosen.anchor.midY;
      labelNode.parentId = chosen.laneId;
    }
    // A label with no place keeps its box where it was, and later labels keep off it.
    rememberLabelBox(placedLabelRects, labelId, labelNode, lw, lh);
  }
}

/** Records where a label's box is now, in place of any earlier box of the same label. */
function rememberLabelBox(
  placed: { labelId: string; rect: RectBounds }[],
  labelId: string,
  labelNode: Node,
  width: number,
  height: number
): void {
  if (labelNode.x === undefined || labelNode.y === undefined) {
    return;
  }
  const entry = { labelId, rect: rectFromCenterSize(labelNode.x, labelNode.y, width, height) };
  const priorIdx = placed.findIndex((other) => other.labelId === labelId);
  if (priorIdx >= 0) {
    placed[priorIdx] = entry;
  } else {
    placed.push(entry);
  }
}
