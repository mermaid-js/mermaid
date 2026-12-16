// Changes from the reference implementation: split out of `compound.ts` (D596): `place`, which lays
// every level out and puts the results in the plane in phases, and the pass that reads port hints
// off the routes.
// They share the `Compound` record. A level's routes go into the plane straight from its layout's
// points, not through a map of routes in its box. The algorithm is unchanged.
// cspell:ignore lnode lnodes cnode
//
import type { CNode } from './compound.ts';
import { buildLayer, layOutLevel } from './compound-layer.ts';
import {
  clearOf,
  endpointBelow,
  rightmostOwnLine,
  topBorderCrossings,
  underTopTitle,
  type BandLevel,
} from './compound-own.ts';
import {
  appendPoint,
  appendRoute,
  opposite,
  startSide,
  type Compound,
  type Frame,
  type Level,
  type PortEdge,
} from './compound-state.ts';
import { IN_LINE } from './crossings.ts';
import { orient, type LNode } from './layered.ts';

const isVertical = (level: Level): boolean => level.dir === 'TB' || level.dir === 'BT';

// The side a port of group `port.inner` is on is its own port's, once that is known.
function innerPort(c: Compound, port: PortEdge): PortEdge {
  return c.levelOf.get(port.inner)!.portOf.get(port.e * 2 + (port.out ? 0 : 1))!;
}

// Rank parents first to determine which group sides edges cross.
function rankParents(c: Compound): void {
  const { nodes, edges, levelOf, order } = c;
  for (const level of order) {
    for (const port of level.ports) {
      if (nodes[port.inner]!.isGroup && endpointBelow(port.inner, edges[port.e]!, port.out)) {
        innerPort(c, port).side = port.side;
      }
    }
    if (level.edges.length === 0) continue;
    let needed = false;
    for (const le of level.edges) {
      const e = edges[le.e]!;
      if ((nodes[le.a]!.isGroup && e.src !== le.a) || (nodes[le.b]!.isGroup && e.dst !== le.b)) {
        needed = true;
        break;
      }
    }
    if (!needed) continue;
    const { lnodes, ledges } = buildLayer(c, level, false);
    orient(lnodes, ledges);
    const start = startSide(level.dir);
    level.edges.forEach((le, i) => {
      const e = edges[le.e]!;
      const aAbove = !ledges[i]!.reversed;
      if (nodes[le.a]!.isGroup && e.src !== le.a) {
        levelOf.get(le.a)!.portOf.get(le.e * 2)!.side = aAbove ? opposite(start) : start;
      }
      if (nodes[le.b]!.isGroup && e.dst !== le.b) {
        levelOf.get(le.b)!.portOf.get(le.e * 2 + 1)!.side = aAbove ? start : opposite(start);
      }
    });
  }
}

// One level laid out: its content and box, and where its content sits in the box.
interface Fit extends Frame {
  level: Level;
  group: CNode | undefined;
  lnodes: LNode[];
  dummies: Int32Array;
  contentW: number;
  contentH: number;
  padTop: number;
  boxW: number;
  boxH: number;
  offX: number;
  offY: number;
}

const across = (f: Frame, ly: number): number => (f.flip ? f.size.height - ly : ly);
const tx = (f: Frame, lx: number, ly: number): number => f.offX + (f.vertical ? lx : across(f, ly));
const ty = (f: Frame, lx: number, ly: number): number => f.offY + (f.vertical ? across(f, ly) : lx);

// The height of the band for the labels of the group's edges to its own members (#198), below the
// title, and widens the box for them right of the lines.
function ownBand(c: Compound, f: Fit): number {
  const { nodes, edges, hooks, levelOf } = c;
  const { level, group, lnodes, vertical } = f;
  const own = group ? c.ownByGroup.get(level.id) : undefined;
  if (!group || !own) return 0;
  const labelled = own.filter((o) => edges[o.ei]!.labelW > 0).map((o) => edges[o.ei]!);
  if (labelled.length === 0) return 0;
  const boxX = (ln: LNode): number => (vertical ? ln.x : across(f, ln.y));
  const band: BandLevel = { nodes, edges, level, lnodes, boxX, hooks };
  let height = 0;
  let widest = 0;
  for (const e of labelled) {
    height += e.labelH + c.ownGapY;
    widest = Math.max(widest, e.labelW);
  }
  const bandH = Math.max(0, (hooks ? hooks.cell : group.padTop) + height - f.padTop);
  const crossing = topBorderCrossings(band, f.dummies, levelOf);
  const lines = rightmostOwnLine(band, own);
  const right = clearOf(lines + c.ownGapX, widest, crossing, c.ownGapX) + widest;
  f.boxW = hooks
    ? hooks.widen(f.boxW, f.contentW, right)
    : Math.max(f.boxW, 2 * (right + group.padX) - f.contentW);
  return bandH;
}

// Lays out `level`'s content and sizes its box: wide enough for the content, the group's least
// width and its own edges' labels, and tall enough for its padding and the band.
function fitLevel(c: Compound, level: Level): Fit {
  const { nodes, opt, hooks } = c;
  const group = level.id >= 0 ? nodes[level.id]! : undefined;
  const vertical = isVertical(level);
  const built = buildLayer(c, level, true);
  const { lnodes, ledges, size } = layOutLevel(c, level, built.lnodes, built.ledges);
  const contentW = vertical ? size.width : size.height;
  const contentH = vertical ? size.height : size.width;
  const padTop = group ? group.padTop : 0;
  let boxW = Math.max(contentW + 2 * (group ? group.padX : 0), group ? group.minW : 0);
  // On the grid a frame wider than its content (a long title) keeps the content centred:
  // the slack is a whole number of cells either side.
  if (hooks && level.items.length > 0) boxW = hooks.centred(boxW, contentW);
  const f: Fit = {
    level,
    group,
    vertical,
    flip: level.dir === 'BT' || level.dir === 'RL',
    lnodes,
    ledges,
    dummies: built.dummies,
    size,
    contentW,
    contentH,
    padTop,
    boxW,
    boxH: 0,
    offX: 0,
    offY: 0,
  };
  const bandH = ownBand(c, f) + opt.portSep * +level.ports.some((p) => p.below);
  f.boxH = contentH + padTop + bandH + (group ? group.padBottom : 0);
  f.offX = hooks ? hooks.floor((f.boxW - contentW) / 2) : (f.boxW - contentW) / 2;
  f.offY = padTop + bandH;
  return f;
}

// The route of a port that has a dummy node: the route `layered` found, to the box's border.
function dummyPortRoute(c: Compound, f: Fit, port: PortEdge, points: number[]): void {
  const axis = f.vertical ? 0 : 1;
  const route: number[] = [];
  for (let i = 0; i < points.length; i += 2)
    route.push(tx(f, points[i]!, points[i + 1]!), ty(f, points[i]!, points[i + 1]!), axis);
  const at = port.out ? route.length - 3 : 0;
  let bx = route[at]!;
  let by = route[at + 1]!;
  if (port.side === 0) {
    const blocked =
      port.below && f.group && underTopTitle(f.group, f.boxW, bx - f.boxW / 2, c.M.endLabelAcross);
    by = blocked ? f.padTop : 0;
  } else if (port.side === 2) by = f.boxH;
  else if (port.side === 3) bx = 0;
  else bx = f.boxW;
  if (port.out) route.push(bx, by, axis);
  else route.unshift(bx, by, axis);
  port.px = bx;
  port.py = by;
  port.route = route;
}

// The route of a port on a side the flow does not run through: straight from its item to the border.
function straightPortRoute(c: Compound, f: Fit, port: PortEdge): void {
  const item = c.nodes[port.inner]!;
  const side = port.side;
  const vert = side === 0 || side === 2;
  let ix = item.x;
  let iy = item.y;
  if (item.isGroup && endpointBelow(port.inner, c.edges[port.e]!, port.out)) {
    const inner = innerPort(c, port);
    ix += inner.px - item.w / 2;
    iy += inner.py - item.h / 2;
  } else {
    if (side === 0) iy -= item.h / 2;
    else if (side === 2) iy += item.h / 2;
    else if (side === 3) ix -= item.w / 2;
    else ix += item.w / 2;
    if (c.hooks) {
      if (vert) ix = c.hooks.mid(ix);
      else iy = c.hooks.mid(iy);
    }
  }
  let bx = ix;
  let by = iy;
  if (side === 0) by = 0;
  else if (side === 2) by = f.boxH;
  else if (side === 3) bx = 0;
  else bx = f.boxW;
  const a = vert ? 0 : 1;
  port.px = bx;
  port.py = by;
  port.route = port.out ? [ix, iy, a, bx, by, a] : [bx, by, a, ix, iy, a];
}

// Puts the level's items, edges and ports in its box.
function placeInBox(c: Compound, f: Fit): void {
  const { nodes, edges } = c;
  const { level, lnodes, ledges } = f;
  level.items.forEach((item, i) => {
    nodes[item]!.x = tx(f, lnodes[i]!.x, lnodes[i]!.y);
    nodes[item]!.y = ty(f, lnodes[i]!.x, lnodes[i]!.y);
  });
  level.fit = f;
  level.edges.forEach((le, i) => {
    const edge = ledges[i]!;
    const e = edges[le.e]!;
    if (e.labelW > 0) {
      e.labelX = tx(f, edge.labelX, edge.labelY);
      e.labelY = ty(f, edge.labelX, edge.labelY);
    }
  });
  let k = level.edges.length;
  level.ports.forEach((port, i) => {
    if (f.dummies[i]! >= 0) dummyPortRoute(c, f, port, ledges[k++]!.points);
    else straightPortRoute(c, f, port);
  });
}

// The levels from the one holding `item` up to `level`, nearest first, that an edge leaves or
// enters `level` through.
function levelsAbove(c: Compound, level: Level, item: number): Level[] {
  const { nodes, levelOf } = c;
  const up: Level[] = [];
  for (let at = item; at !== level.id && nodes[at]!.parent !== level.id; at = nodes[at]!.parent) {
    up.push(levelOf.get(nodes[at]!.parent)!);
  }
  return up;
}

// An edge of `level` as one route in the plane.
function routeInPlane(c: Compound, level: Level, ei: number, points?: number[]): void {
  const e = c.edges[ei]!;
  const route: number[] = [];
  if (e.src !== level.id && c.nodes[e.src]!.parent !== level.id) {
    for (const lv of levelsAbove(c, level, e.src))
      appendRoute(route, lv.portOf.get(ei * 2)!.route, lv.x, lv.y);
  }
  if (points) {
    const f = level.fit!;
    const axis = f.vertical ? 0 : 1;
    for (let i = 0; i < points.length; i += 2) {
      const lx = points[i]!;
      const ly = points[i + 1]!;
      appendPoint(route, tx(f, lx, ly) + level.x, ty(f, lx, ly) + level.y, axis);
    }
  } else
    appendRoute(route, level.portOf.get(ei * 2 + +(e.src === level.id))!.route, level.x, level.y);
  if (e.dst !== level.id && c.nodes[e.dst]!.parent !== level.id) {
    const inward = levelsAbove(c, level, e.dst);
    for (let i = inward.length - 1; i >= 0; i--)
      appendRoute(route, inward[i]!.portOf.get(ei * 2 + 1)!.route, inward[i]!.x, inward[i]!.y);
  }
  e.route = route;
  if (e.labelW > 0) {
    e.labelX += level.x;
    e.labelY += level.y;
  }
}

// Lays every level out and puts the results in the plane. An edge between a group and its own
// member runs only through its ports: from the group's border inwards, level by level (outermost
// first in `order`), or outwards to it (#415).
export function place(c: Compound): void {
  if (c.order.length > 1) rankParents(c);
  for (let q = c.order.length - 1; q >= 0; q--) {
    const f = fitLevel(c, c.order[q]!);
    placeInBox(c, f);
    if (f.group) {
      f.group.w = f.boxW;
      f.group.h = f.boxH;
    } else {
      c.total = { width: f.boxW, height: f.boxH };
    }
  }
  if (c.order.length > 1) {
    for (const level of c.order) {
      for (const item of level.items) {
        const node = c.nodes[item]!;
        node.x += level.x;
        node.y += level.y;
        if (node.isGroup) {
          const child = c.levelOf.get(item)!;
          child.x = node.x - node.w / 2;
          child.y = node.y - node.h / 2;
        }
      }
    }
  }
  for (const level of c.order) {
    const { ledges } = level.fit!;
    level.edges.forEach((le, i) => routeInPlane(c, level, le.e, ledges[i]!.points));
    for (const le of level.own) routeInPlane(c, level, le.e);
  }
}

// Sets the hints of every group's far ports from the routes; true where some are out of order.
export function hintPorts(c: Compound): boolean {
  let again = false;
  for (const level of c.order) {
    if (level.id < 0) continue;
    const box = c.nodes[level.id]!;
    const vertical = isVertical(level);
    const end = opposite(startSide(level.dir));
    const a = vertical ? 0 : 1;
    const seen: number[][] = [];
    for (const port of level.ports) {
      if (port.side !== end) continue;
      const route = c.edges[port.e]!.route;
      const bx = level.x + port.px;
      const by = level.y + port.py;
      let at = -1;
      for (let k = 0; k < route.length && (at < 0 || port.out); k += 3)
        if (Math.abs(route[k]! - bx) < 0.01 && Math.abs(route[k + 1]! - by) < 0.01) at = k;
      if (at < 0) continue;
      const step = port.out ? 3 : -3;
      let next = at + step;
      while (
        next >= 0 &&
        next < route.length &&
        Math.abs(route[next + a]! - route[at + a]!) < IN_LINE
      )
        next += step;
      if (next < 0 || next >= route.length) continue;
      const hint = route[next + a]! - (vertical ? box.x - box.w / 2 : box.y - box.h / 2);
      port.hint = hint;
      seen.push([vertical ? port.px : port.py, hint]);
    }
    seen.sort((p, q) => p[0]! - q[0]!);
    for (let i = 1; i < seen.length; i++) if (seen[i - 1]![1]! > seen[i]![1]!) again = true;
  }
  return again;
}
