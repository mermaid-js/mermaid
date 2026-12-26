// The titles of groups nested in a lane (v13, mermaid-js/mermaid#9277), placed once the routes are
// final: at the start of the title band, or in the first stretch of it no route runs through.
// Where there is none, the drawing is cut along a line and moved apart there. A cut runs through no
// node or label, so routes stay right-angled, and it can only part a title from a route.
import type { Box, Size } from '../types.ts';
import { nestedTitleBand } from './helpers.ts';
import { type Axis, followBorder, isPlaced, spanOf, type Span } from './laneFit.ts';
import { buildLaneModel, type LaneModel } from './lanes.ts';
import type { LayoutData, Node } from './layoutData.ts';

/** Room kept between a title and a route beside it: half an arrowhead and some air. */
const BESIDE = 10;
/** Room kept between a title and a route along it, above or below. */
const ALONG = 4;
/** Room kept between a title and its group's far border. */
const FAR_INSET = 8;

/** The share of a title band's free height that goes above the title: a little over the middle. */
const ABOVE = 1 / 3;
/** How far beyond a border or a route a cut runs. */
const EDGE = 0.01;
/** Tolerance for classifying a route leg as horizontal (matching `adapter.ts`). */
const AXIS_EPS = 0.5;

const overlap = (a: Span, b: Span): boolean => a.lo < b.hi && b.lo < a.hi;

interface Leg {
  x: Span;
  y: Span;
  level: boolean;
  start: string;
  end: string;
}

interface PlaceCtx {
  data: LayoutData;
  byId: ReadonlyMap<string, Node>;
  lanes: LaneModel;
  boxes: readonly Node[];
  legs?: Leg[];
}

/**
 * A title's place after a cut at `at`. A lane's band grows with its lane. A nested title keeps its
 * size: it goes down with the members under it, and stays at its group's start.
 */
function cutTitle(
  r: Box | undefined,
  isLane: boolean,
  axis: Axis,
  at: number,
  by: number
): Box | undefined {
  if (!r) return undefined;
  const [lo, hi] = axis === 'x' ? (['left', 'right'] as const) : (['top', 'bottom'] as const);
  const splits = r[lo] < at;
  if (r[hi] <= at || (splits && !isLane && axis === 'x')) return r;
  return { ...r, [lo]: r[lo] + (splits && isLane ? 0 : by), [hi]: r[hi] + by };
}

/** Moves everything beyond `at` along `axis` on by `by`; a group the cut runs through grows. */
function cut(ctx: PlaceCtx, axis: Axis, at: number, by: number): void {
  const size = axis === 'x' ? 'width' : 'height';
  for (const n of ctx.data.nodes) {
    const s = spanOf(n, axis);
    if (s.hi <= at) continue;
    const grow = s.lo < at ? by : 0;
    n[size] = s.hi - s.lo + grow;
    n[axis] = (s.lo + s.hi + grow) / 2 + by - grow;
    n.groupTitleRect = cutTitle(n.groupTitleRect, ctx.lanes.isLane(n.id), axis, at, by);
  }
  for (const e of ctx.data.edges) {
    for (const p of e.points ?? []) if (p[axis] >= at) p[axis] += by;
  }
  ctx.legs = undefined;
}

/** The first line from `from` towards `sign` that runs through no node or label. */
function cutLine(ctx: PlaceCtx, axis: Axis, from: number, sign: 1 | -1): number {
  const spans = ctx.boxes.map((n) => spanOf(n, axis));
  spans.sort((a, b) => (sign > 0 ? a.lo - b.lo : b.hi - a.hi));
  let line = from;
  for (const s of spans) {
    if (sign > 0) {
      if (s.lo >= line) break;
      if (s.hi > line) line = s.hi + EDGE;
    } else {
      if (s.hi <= line) break;
      if (s.lo < line) line = s.lo - EDGE;
    }
  }
  return line;
}

/** The spans of every leg of the routes, cached until a cut or border move changes them. */
function getLegs(ctx: PlaceCtx): readonly Leg[] {
  if (ctx.legs) return ctx.legs;
  const between = (a: number, b: number): Span => ({ lo: Math.min(a, b), hi: Math.max(a, b) });
  ctx.legs = ctx.data.edges
    .filter((e) => !e.isLayoutOnly)
    .flatMap(({ points = [], start, end }) =>
      points.slice(1).map((b, i) => {
        const a = points[i]!;
        const x = between(a.x, b.x);
        const y = between(a.y, b.y);
        return { x, y, level: y.hi - y.lo < AXIS_EPS && x.hi - x.lo >= AXIS_EPS, start, end };
      })
    );
  return ctx.legs;
}

/** The spans along x taken in title `t`'s band, and the heights of the legs running along it. */
function blockers(ctx: PlaceCtx, group: Node, t: Box): { spans: Span[]; along: number[] } {
  const band = { lo: t.top - ALONG, hi: t.bottom + ALONG };
  const inside = spanOf(group, 'x');
  const routes = getLegs(ctx)
    .map(({ x, y, level }) => ({ x: { lo: x.lo - BESIDE, hi: x.hi + BESIDE }, y, level }))
    .filter(({ x, y }) => y.lo < band.hi && y.hi > band.lo && overlap(x, inside));
  const boxes = ctx.boxes
    .map((n) => ({ x: spanOf(n, 'x'), y: spanOf(n, 'y') }))
    .filter(({ x, y }) => overlap(y, band) && overlap(x, inside));
  return {
    spans: [...routes, ...boxes].map((b) => b.x).sort((a, b) => a.lo - b.lo),
    along: routes.filter((leg) => leg.level).map((leg) => leg.y.hi),
  };
}

/** The first x from `room.lo` where `width` fits between `spans`, if any. */
function firstFit(spans: readonly Span[], room: Span, width: number): number | undefined {
  let x = room.lo;
  for (const s of spans) {
    if (s.lo >= x + width) break;
    x = Math.max(x, s.hi);
  }
  return x + width <= room.hi ? x : undefined;
}

/**
 * Moves `group`'s members down, and its title with them, off the routes that run along its band
 * (and the labels on those routes). Returns how far, 0 where a node stands in the way.
 */
function openAbove(ctx: PlaceCtx, group: Node, t: Box, along: readonly number[]): number {
  const members = spanOf(group, 'y').lo + nestedTitleBand(group);
  const at = cutLine(ctx, 'y', Math.max(...along) + EDGE, 1);
  if (at > members) return 0;
  const by = at + ALONG - t.top;
  cut(ctx, 'y', at, by);
  return by;
}

/** Every group around `group`, itself first, up to its lane (left out). */
function nestedChain(byId: ReadonlyMap<string, Node>, group: Node): Node[] {
  const chain: Node[] = [];
  for (
    let g: Node | undefined = group;
    g?.parentId !== undefined && !chain.includes(g);
    g = byId.get(g.parentId)
  )
    chain.push(g);
  return chain;
}

/** Whether `id` is `root` or lies inside it. */
function inGroup(byId: ReadonlyMap<string, Node>, root: string, id: string): boolean {
  const seen = new Set<string>();
  for (let p: string | undefined = id; p !== undefined && !seen.has(p); p = byId.get(p)?.parentId) {
    if (p === root) return true;
    seen.add(p);
  }
  return false;
}

interface Side {
  /** Where the drawing is cut. */
  at: number;
  by: number;
  /** The groups' new borders on this side, where a node over the old one moved the cut out. */
  grown: { group: Node; to: number }[];
  far: boolean;
}

const borderOf = (n: Node, far: boolean): number => {
  const s = spanOf(n, 'x');
  return far ? s.hi : s.lo;
};

/** The new borders of the groups of `chain`, innermost first, when that one takes `need` more. */
function grownGroups(chain: readonly Node[], need: number, at: number, far: boolean) {
  const sign = far ? 1 : -1;
  const grown: Side['grown'] = [];
  let to = borderOf(chain[0]!, far) + sign * need;
  for (const group of chain) {
    const border = borderOf(group, far);
    if (grown.length > 0) to += sign * (group.paddingBox?.[far ? 'right' : 'left'] ?? 0);
    // A border past the cut moves on with it.
    if (sign * (border - at) > 0 || sign * (border - to) >= 0) break;
    grown.push({ group, to });
  }
  return grown;
}

/** Whether any foreign route, non-level leg, or title-band leg blocks `strip × rows`. */
function routeBlocksStrip(
  ctx: PlaceCtx,
  strip: Span,
  rows: Span,
  band: Span,
  outerId: string,
  grown: Side['grown']
): boolean {
  return getLegs(ctx).some(({ x, y, level, start, end }) => {
    if (!overlap(x, strip) || !overlap(y, rows)) return false;
    if (!level) return true;
    if (!inGroup(ctx.byId, outerId, start) && !inGroup(ctx.byId, outerId, end)) return true;
    return overlap(y, band) && !grown.some((m) => m.group.id === start || m.group.id === end);
  });
}

/** Whether `at` leaves or lands on `group`'s owning lane border on side `far`. */
function leavesLane(ctx: PlaceCtx, group: Node, at: number, far: boolean): boolean {
  const laneId = ctx.lanes.laneIdOf(group.id);
  const lane = laneId ? ctx.byId.get(laneId) : undefined;
  return Boolean(lane && isPlaced(lane) && (far ? 1 : -1) * (borderOf(lane, far) - at) <= 0);
}

/**
 * How to make `group` wider by `need` on one side, or undefined when something stands there. The
 * cut runs just inside the border, or, where a wider node above or below lies across that, beyond
 * the node; then the groups take the free room up to it.
 */
function sideRoom(
  ctx: PlaceCtx,
  group: Node,
  need: number,
  far: boolean,
  band: Span
): Side | undefined {
  if (need <= 0) return undefined;
  const sign = far ? 1 : -1;
  const border = borderOf(group, far);
  const start = border - sign * EDGE;
  const at = cutLine(ctx, 'x', start, sign);
  if (at === start) return { at, by: need, grown: [], far };
  if (leavesLane(ctx, group, at, far)) return undefined;

  const chain = nestedChain(ctx.byId, group);
  const grown = grownGroups(chain, need, at, far);
  const outer = grown.at(-1);
  if (!outer) return undefined;
  // What the groups would grow over: a node, another group, or a route between border and cut.
  const strip = { lo: Math.min(at, start), hi: Math.max(at, start) };
  const rows = spanOf(outer.group, 'y');
  const nodeTaken = ctx.data.nodes
    .filter((n) => isPlaced(n) && !ctx.lanes.isLane(n.id) && !chain.includes(n))
    .filter((n) => sign * (borderOf(n, far) - border) > 0)
    .some((n) => overlap(spanOf(n, 'x'), strip) && overlap(spanOf(n, 'y'), rows));
  if (nodeTaken || routeBlocksStrip(ctx, strip, rows, band, outer.group.id, grown))
    return undefined;
  return { at, by: Math.max(0, sign * (outer.to - at) + FAR_INSET), grown, far };
}

/** Makes `group` wide enough for its title, on the side that needs less. */
function openBeside(
  ctx: PlaceCtx,
  group: Node,
  spans: readonly Span[],
  room: Span,
  w: number,
  band: Span
) {
  const last = Math.max(room.lo, ...spans.map((s) => s.hi));
  const first = Math.min(...spans.map((s) => s.lo));
  const blocked = room.lo + w > first;
  const farNeed = (blocked ? last : room.lo) + w - room.hi;
  const nearNeed = spans.length === 0 || blocked ? room.lo + w - Math.min(first, room.hi) : 0;
  // Where the title ends before the first span, only the far border is in its way.
  const sides = [
    sideRoom(ctx, group, farNeed, true, band),
    sideRoom(ctx, group, nearNeed, false, band),
  ];
  const side = sides
    .filter((s) => s !== undefined)
    .reduce<Side | undefined>((a, b) => (a && a.by <= b.by ? a : b), undefined);
  if (!side) return;
  if (side.by > 0) cut(ctx, 'x', side.at, side.by);
  for (const { group: g, to } of side.grown) {
    const s = spanOf(g, 'x');
    // Cut before its near border, the whole group has moved on by `by`.
    const [lo, hi, old, next] = side.far
      ? [s.lo, to, s.hi, to]
      : [to + side.by, s.hi, s.lo, to + side.by];
    g.x = (lo + hi) / 2;
    g.width = hi - lo;
    followBorder(ctx.data.edges, g, 'x', old, next);
  }
  if (side.grown.length > 0) ctx.legs = undefined;
}

/** Places one group's title, opening room for it where it has none. */
function placeTitle(ctx: PlaceCtx, g: Node, { width, height }: Size): void {
  const at = (left: number, top: number): Box => {
    return { left, right: left + width, top, bottom: top + height };
  };
  const room = (): Span => {
    const s = spanOf(g, 'x');
    return { lo: s.lo + (g.paddingBox?.left ?? 0), hi: s.hi - FAR_INSET };
  };
  const look = (t: Box) => {
    const found = blockers(ctx, g, t);
    return { ...found, x: firstFit(found.spans, room(), width) };
  };
  let title = at(room().lo, spanOf(g, 'y').lo + (nestedTitleBand(g) - height) * ABOVE);
  let place = look(title);
  if (place.x === undefined && place.along.length > 0) {
    title = at(title.left, title.top + openAbove(ctx, g, title, place.along));
    place = look(title);
  }
  if (place.x === undefined) {
    const band = { lo: title.top - ALONG, hi: title.bottom + ALONG };
    openBeside(ctx, g, place.spans, room(), width, band);
    place = look(title);
  }
  g.groupTitleRect = at(place.x ?? room().lo, title.top);
}

/** Gives every group nested in a lane a title box that no route crosses, where one can be had. */
export function placeNestedTitles(data: LayoutData): void {
  const ctx: PlaceCtx = {
    data,
    byId: new Map(data.nodes.map((n) => [n.id, n])),
    lanes: buildLaneModel(data.nodes),
    boxes: data.nodes.filter((n) => !n.isGroup && isPlaced(n)),
  };
  const groups = data.nodes
    .filter((g) => g.isGroup && g.parentId && (g.titleSize?.width ?? 0) > 0 && isPlaced(g))
    .map((g) => ({ g, depth: nestedChain(ctx.byId, g).length }))
    .sort((a, b) => a.depth - b.depth);
  for (const { g } of groups) placeTitle(ctx, g, g.titleSize!);
}
