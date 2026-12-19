/**
 * Wall-segment tracking and distinct target-port assignment for YAML alias routing (#1626, D870):
 * ensures dashed alias edges never share a target port or collinear lane with differently-patterned
 * solid tree edges.
 */
import type { LayoutModel, LayoutModelNode, Point, Side } from '@mermaid-js/core/layout';

export const ROUTE_EPS = 1e-4;
export const LANE_CLEAR = 4;
const PORT_GAP = 8;
const PORT_MARGIN = 8;

export interface WallSeg {
  readonly flat: boolean;
  readonly a: number;
  readonly b0: number;
  readonly b1: number;
}

export interface WallSet {
  readonly solid: readonly WallSeg[];
  readonly alias: WallSeg[];
}

export interface PortSpec {
  readonly id: string;
  readonly target: string;
  readonly targetSide: Side;
  readonly targetOffset: number;
  readonly tNode: LayoutModelNode;
  readonly sourceCross: number;
}

interface SolidPort {
  readonly offset: number;
  readonly approachCross: number;
}

interface SlotParams {
  readonly base: number;
  readonly preferSign: 1 | -1;
  readonly margin: number;
  readonly maxOff: number;
  readonly step: number;
  readonly minGap: number;
}

function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Converts an orthogonal segment `[u, v]` into its axis-aligned `WallSeg` span. */
export function segmentSpan(u: Point, v: Point): WallSeg {
  const flat = Math.abs(u.y - v.y) < ROUTE_EPS;
  return {
    flat,
    a: flat ? u.y : u.x,
    b0: flat ? Math.min(u.x, v.x) : Math.min(u.y, v.y),
    b1: flat ? Math.max(u.x, v.x) : Math.max(u.y, v.y),
  };
}

/** Appends orthogonal segments of `pts` as wall segments. */
export function addWalls(pts: readonly Point[], walls: WallSeg[]): void {
  for (let i = 0; i + 1 < pts.length; i++) {
    const u = pts[i]!;
    const v = pts[i + 1]!;
    if (Math.abs(u.y - v.y) < ROUTE_EPS || Math.abs(u.x - v.x) < ROUTE_EPS) {
      walls.push(segmentSpan(u, v));
    }
  }
}

/** Whether segment `seg` runs parallel within `clear` px of wall `w` with overlapping span. */
export function wallOverlaps(seg: WallSeg, w: WallSeg, clear = LANE_CLEAR): boolean {
  if (w.flat !== seg.flat || Math.abs(seg.a - w.a) >= clear) return false;
  return Math.min(seg.b1, w.b1) - Math.max(seg.b0, w.b0) > ROUTE_EPS;
}

/** Whether any non-zero segment of `pts` has a collinear overlap with a wall in `walls`. */
export function hasWallOverlap(pts: readonly Point[], walls: readonly WallSeg[]): boolean {
  for (let i = 0; i + 1 < pts.length; i++) {
    const seg = segmentSpan(pts[i]!, pts[i + 1]!);
    if (seg.b1 - seg.b0 >= ROUTE_EPS && walls.some((w) => wallOverlaps(seg, w))) return true;
  }
  return false;
}

function sideAxis(node: LayoutModelNode, side: Side, end: Point) {
  if (side === 'top' || side === 'bottom') {
    const border = side === 'top' ? node.y - node.height / 2 : node.y + node.height / 2;
    return { border, along: end.x, perp: end.y, start: node.x - node.width / 2, len: node.width };
  }
  const border = side === 'left' ? node.x - node.width / 2 : node.x + node.width / 2;
  return { border, along: end.y, perp: end.x, start: node.y - node.height / 2, len: node.height };
}

function solidPortOffset(node: LayoutModelNode, side: Side, end: Point): number | undefined {
  const s = sideAxis(node, side, end);
  if (Math.abs(s.perp - s.border) > 0.5) return undefined;
  if (s.along < s.start - 0.5 || s.along > s.start + s.len + 0.5) return undefined;
  return s.along - s.start;
}

function collectSolidTargetPorts(
  model: LayoutModel,
  aliasIds: ReadonlySet<string>
): Map<string, SolidPort[]> {
  const ports = new Map<string, SolidPort[]>();
  for (const [id, e] of model.edges) {
    if (aliasIds.has(id) || e.points.length < 2) continue;
    const end = e.points.at(-1)!;
    const tSide = e.ports.target;
    const horiz = tSide === 'top' || tSide === 'bottom';
    const approachCross = horiz ? e.points[0]!.x : e.points[0]!.y;
    for (const [nodeId, n] of model.nodes) {
      const offset = solidPortOffset(n, tSide, end);
      if (offset === undefined) continue;
      const key = `${nodeId}:${tSide}`;
      const list = ports.get(key) ?? [];
      list.push({ offset, approachCross });
      ports.set(key, list);
      break;
    }
  }
  return ports;
}

function largestGapMidpoint(taken: readonly number[], margin: number, maxOff: number): number {
  const stops = [margin, ...[...taken].sort((a, b) => a - b), maxOff];
  let best = (margin + maxOff) / 2;
  let bestGap = -1;
  for (let i = 0; i + 1 < stops.length; i++) {
    const gap = stops[i + 1]! - stops[i]!;
    if (gap > bestGap) {
      bestGap = gap;
      best = (stops[i]! + stops[i + 1]!) / 2;
    }
  }
  return best;
}

function pickFreeOffset(taken: readonly number[], p: SlotParams): number {
  const clear = (c: number): boolean =>
    c >= p.margin - ROUTE_EPS &&
    c <= p.maxOff + ROUTE_EPS &&
    taken.every((t) => Math.abs(t - c) >= p.minGap);
  for (const sign of [p.preferSign, -p.preferSign] as const) {
    for (let k = 1; ; k++) {
      const c = p.base + sign * k * p.step;
      if (c < p.margin - ROUTE_EPS || c > p.maxOff + ROUTE_EPS) break;
      if (clear(c)) return c;
    }
  }
  return largestGapMidpoint(taken, p.margin, p.maxOff);
}

function assignGroupTargetOffsets(
  group: readonly PortSpec[],
  solidPorts: readonly SolidPort[],
  out: Map<string, number>
): void {
  const first = group[0]!;
  if (solidPorts.length === 0 && group.length === 1) {
    out.set(first.id, first.targetOffset);
    return;
  }
  const { tNode, targetSide } = first;
  const horiz = targetSide === 'top' || targetSide === 'bottom';
  const sideLen = horiz ? tNode.width : tNode.height;
  const total = solidPorts.length + group.length;
  const margin = Math.min(PORT_MARGIN, Math.max(2, sideLen / (2 * total + 2)));
  const avail = Math.max(1, sideLen - 2 * margin);
  const step = Math.min(PORT_GAP, avail / Math.max(1, total - 1));
  if (solidPorts.length === 0) {
    const sorted = [...group].sort(
      (a, b) => a.sourceCross - b.sourceCross || byCodeUnit(a.id, b.id)
    );
    const span = (sorted.length - 1) * step;
    const start = Math.max(
      margin,
      Math.min(sideLen - margin - span, first.targetOffset - span / 2)
    );
    sorted.forEach((p, idx) => void out.set(p.id, start + idx * step));
    return;
  }
  const taken = solidPorts.map((s) => s.offset);
  const base = solidPorts[0]!.offset;
  const pivotCross = solidPorts[0]!.approachCross;
  const minGap = Math.max(3.05, step * 0.85);
  const maxOff = sideLen - margin;
  const minus = group
    .filter((p) => p.sourceCross < pivotCross)
    .sort((a, b) => b.sourceCross - a.sourceCross || byCodeUnit(a.id, b.id));
  const plus = group
    .filter((p) => p.sourceCross >= pivotCross)
    .sort((a, b) => a.sourceCross - b.sourceCross || byCodeUnit(a.id, b.id));
  for (const p of minus) {
    const off = pickFreeOffset(taken, { base, preferSign: -1, margin, maxOff, step, minGap });
    taken.push(off);
    out.set(p.id, off);
  }
  for (const p of plus) {
    const off = pickFreeOffset(taken, { base, preferSign: 1, margin, maxOff, step, minGap });
    taken.push(off);
    out.set(p.id, off);
  }
}

/** Assigns distinct target-side port offsets for every alias edge targeting a shared side. */
export function assignTargetOffsets(
  prepared: readonly PortSpec[],
  model: LayoutModel,
  aliasIds: ReadonlySet<string>
): Map<string, number> {
  const solidPorts = collectSolidTargetPorts(model, aliasIds);
  const byTarget = new Map<string, PortSpec[]>();
  for (const p of prepared) {
    const key = `${p.target}:${p.targetSide}`;
    const list = byTarget.get(key) ?? [];
    list.push(p);
    byTarget.set(key, list);
  }
  const offsets = new Map<string, number>();
  for (const [key, group] of byTarget) {
    assignGroupTargetOffsets(group, solidPorts.get(key) ?? [], offsets);
  }
  return offsets;
}
