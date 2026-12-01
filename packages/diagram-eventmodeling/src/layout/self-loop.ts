/**
 * Self-loop placement and cross-lane departure points (D659, D743, #1457).
 *
 * Relations leaving one side of a box leave from distinct points, ordered by where they meet
 * their targets. When a box has a self loop under its bottom edge, the loop hangs under the
 * bottom-right corner by default (D659) with bottom departures left of it. If any departure
 * would cross that loop, the loop moves to the bottom-left corner (mirrored, arrowhead on the
 * outer leg) — or to the centre of the bottom edge when an incoming upward relation crowds the
 * bottom-left corner and no `under` route uses the middle — while bottom departures leave from
 * v12's ⅔ rightward. Because every relation runs from an earlier box to a later one, both moved
 * positions stay strictly left of every downward departure and its target.
 */
import { clipSegment } from '@mermaid-js/shared/layout/segment-clip';
import type { EventModelRelation } from '../structure.ts';
import {
  departure,
  departureBeforeLoop,
  EVENTMODELING_METRICS as M,
  share,
  TARGET_ANCHOR,
} from './metrics.ts';
import type { EventModelBoxLayout, EventModelLaneLayout, Point, Rect } from './types.ts';

/** A self loop's `[fromX, toX]` legs on its box's bottom edge (`toX` carries the arrowhead). */
export type LoopLegs = readonly [number, number];

export interface DeparturePlan {
  /** By relation index, where each cross-lane relation leaves its source edge. */
  readonly departures: ReadonlyMap<number, number>;
  /** By box index, each self loop's `[fromX, toX]` legs on its box's bottom edge. */
  readonly loops: ReadonlyMap<number, LoopLegs>;
}

interface Outgoing {
  readonly k: number;
  readonly targetX: number;
  readonly targetY: number;
}

interface PlacedOutgoing extends Outgoing {
  readonly fromX: number;
}

interface Incoming {
  readonly fromX: number;
  readonly fromY: number;
}

type LoopSide = 'right' | 'left' | 'center';

/** The segment from `p` to `q` meets the closed box `r` (including its outline). */
export function segmentMeets(p: Point, q: Point, r: Rect): boolean {
  return (
    clipSegment(
      p,
      { x: q.x - p.x, y: q.y - p.y },
      { x0: r.x, y0: r.y, x1: r.x + r.width, y1: r.y + r.height }
    ) !== undefined
  );
}

/** Closed bounding box of a self loop's polyline points. */
export function loopBox(points: readonly Point[]): Rect {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Whether a relation between lanes runs up; `undefined` for one within a lane. */
export function upward(
  r: EventModelRelation,
  boxes: readonly EventModelBoxLayout[],
  lanes: readonly EventModelLaneLayout[]
): boolean | undefined {
  const s = boxes[r.source] as EventModelBoxLayout;
  const t = boxes[r.target] as EventModelBoxLayout;
  if (s.lane === t.lane) return undefined;
  return (lanes[s.lane]?.y ?? 0) > (lanes[t.lane]?.y ?? 0);
}

/**
 * Plans departure points for all cross-lane relations and `[fromX, toX]` legs for every self
 * loop, keeping bottom-side departures from crossing their box's loop (#1457).
 */
export function planDepartures(
  relations: readonly EventModelRelation[],
  boxes: readonly EventModelBoxLayout[],
  lanes: readonly EventModelLaneLayout[],
  underBoxes: ReadonlySet<number>
): DeparturePlan {
  const { tops, bottoms, looped } = collectSides(relations, boxes, lanes);
  const departures = freeDepartures(tops, bottoms, looped, boxes);
  const arrivals = collectArrivals(relations, boxes, lanes, looped, departures);
  const loops = new Map<number, LoopLegs>();
  for (const box of looped) {
    const s = boxes[box] as EventModelBoxLayout;
    const downs = sortOutgoing(bottoms.get(box) ?? []);
    const chosen = chooseLoop(s, downs, arrivals.get(box) ?? [], underBoxes.has(box));
    loops.set(box, chosen.legs);
    for (const d of chosen.placed) departures.set(d.k, d.fromX);
  }
  return { departures, loops };
}

const sortOutgoing = (list: readonly Outgoing[]): Outgoing[] =>
  [...list].sort((a, b) => a.targetX - b.targetX || a.k - b.k);

/** Groups cross-lane departures by source box and side, and records looped boxes. */
function collectSides(
  relations: readonly EventModelRelation[],
  boxes: readonly EventModelBoxLayout[],
  lanes: readonly EventModelLaneLayout[]
): { tops: Map<number, Outgoing[]>; bottoms: Map<number, Outgoing[]>; looped: Set<number> } {
  const tops = new Map<number, Outgoing[]>();
  const bottoms = new Map<number, Outgoing[]>();
  const looped = new Set<number>();
  for (const [k, r] of relations.entries()) {
    if (r.source === r.target) {
      looped.add(r.source);
      continue;
    }
    const up = upward(r, boxes, lanes);
    if (up === undefined) continue;
    const t = boxes[r.target] as EventModelBoxLayout;
    const side = up ? tops : bottoms;
    const list = side.get(r.source) ?? [];
    list.push({
      k,
      targetX: t.x + share(t.width, TARGET_ANCHOR),
      targetY: up ? t.y + t.height : t.y,
    });
    side.set(r.source, list);
  }
  return { tops, bottoms, looped };
}

/** Departures for every side without a self loop (all tops, and bottoms of non-looped boxes). */
function freeDepartures(
  tops: ReadonlyMap<number, Outgoing[]>,
  bottoms: ReadonlyMap<number, Outgoing[]>,
  looped: ReadonlySet<number>,
  boxes: readonly EventModelBoxLayout[]
): Map<number, number> {
  const out = new Map<number, number>();
  const place = (box: number, list: readonly Outgoing[]): void => {
    const s = boxes[box] as EventModelBoxLayout;
    const ordered = sortOutgoing(list);
    for (const [i, { k }] of ordered.entries())
      out.set(k, s.x + departure(s.width, i, ordered.length));
  };
  for (const [box, list] of tops.entries()) place(box, list);
  for (const [box, list] of bottoms.entries()) if (!looped.has(box)) place(box, list);
  return out;
}

/** Incoming `up` relations into looped boxes, using the top departures fixed in pass 1. */
function collectArrivals(
  relations: readonly EventModelRelation[],
  boxes: readonly EventModelBoxLayout[],
  lanes: readonly EventModelLaneLayout[],
  looped: ReadonlySet<number>,
  departures: ReadonlyMap<number, number>
): Map<number, Incoming[]> {
  const arrivals = new Map<number, Incoming[]>();
  for (const [k, r] of relations.entries()) {
    if (!looped.has(r.target) || upward(r, boxes, lanes) !== true) continue;
    const fromX = departures.get(k);
    if (fromX === undefined) continue;
    const list = arrivals.get(r.target) ?? [];
    list.push({ fromX, fromY: (boxes[r.source] as EventModelBoxLayout).y });
    arrivals.set(r.target, list);
  }
  return arrivals;
}

function loopLegs(s: Rect, side: LoopSide): LoopLegs {
  if (side === 'right') {
    const to = s.x + s.width - M.selfLoopInset;
    return [to - M.selfLoopWidth, to];
  }
  if (side === 'left') {
    const to = s.x + M.selfLoopInset;
    return [to + M.selfLoopWidth, to];
  }
  const from = s.x + (s.width - M.selfLoopWidth) / 2;
  return [from, from + M.selfLoopWidth];
}

function loopRect(s: Rect, [from, to]: LoopLegs, pad = 0): Rect {
  const lo = Math.min(from, to) - pad;
  const hi = Math.max(from, to) + pad;
  return { x: lo, y: s.y + s.height, width: hi - lo, height: M.selfLoopDepth };
}

function clearsDowns(s: Rect, legs: LoopLegs, placed: readonly PlacedOutgoing[]): boolean {
  const box = loopRect(s, legs);
  const bottom = s.y + s.height;
  return placed.every(
    (d) => !segmentMeets({ x: d.fromX, y: bottom }, { x: d.targetX, y: d.targetY }, box)
  );
}

function clearsUps(s: Rect, legs: LoopLegs, ups: readonly Incoming[]): boolean {
  const box = loopRect(s, legs, M.headWidth / 2);
  const target = { x: s.x + share(s.width, TARGET_ANCHOR), y: s.y + s.height };
  return ups.every((u) => !segmentMeets({ x: u.fromX, y: u.fromY }, target, box));
}

function chooseLoop(
  s: Rect,
  downs: readonly Outgoing[],
  ups: readonly Incoming[],
  hasUnder: boolean
): { legs: LoopLegs; placed: PlacedOutgoing[] } {
  const rightLegs = loopLegs(s, 'right');
  const rightPlaced = downs.map((d, i) => ({
    ...d,
    fromX: s.x + departureBeforeLoop(s.width, i, downs.length),
  }));
  if (clearsDowns(s, rightLegs, rightPlaced)) return { legs: rightLegs, placed: rightPlaced };

  const placed = downs.map((d, i) => ({ ...d, fromX: s.x + departure(s.width, i, downs.length) }));
  const leftLegs = loopLegs(s, 'left');
  if (hasUnder || clearsUps(s, leftLegs, ups)) return { legs: leftLegs, placed };

  const centerLegs = loopLegs(s, 'center');
  return { legs: clearsUps(s, centerLegs, ups) ? centerLegs : leftLegs, placed };
}
