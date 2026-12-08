// Alternate side exits for labelled member-to-group edges (D891).
import type { CEdge, CNode } from './compound.ts';
import type { OwnEdge } from './compound-own.ts';
import type { Compound } from './compound-state.ts';
import { hits, type Rect } from './end-markers.ts';

function box(x: number, y: number, w: number, h: number): Rect {
  return { x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 };
}

function segment(x: number, y: number, endX: number, endY: number): Rect {
  return {
    x0: Math.min(x, endX),
    x1: Math.max(x, endX),
    y0: Math.min(y, endY),
    y1: Math.max(y, endY),
  };
}

// A route can cross an ancestor's frame. Keep the title's measured width and
// the vertical extent of its padding band clear.
function titleBox(n: CNode): Rect {
  const w = Math.max(0, n.minW - 2 * n.padX);
  const h = n.titleLow ? n.padBottom : n.padTop;
  return box(
    n.x + n.titleSide * (n.w / 2 - n.padX - w / 2),
    n.y + ((n.titleLow ? 1 : -1) * (n.h - h)) / 2,
    w,
    h
  );
}

function obstacles(c: Compound, own: OwnEdge, edge: CEdge): Rect[] | undefined {
  const ancestors = new Set<number>();
  for (let i = own.member; i >= 0; i = c.nodes[i]!.parent) ancestors.add(i);
  const [x, y, , , top] = edge.route;
  const original = segment(x!, y!, x!, top!);
  const walls: Rect[] = [];
  let obstructed = false;
  for (const [i, n] of c.nodes.entries()) {
    if (ancestors.has(i)) {
      if (i !== own.member && n.minW > 2 * n.padX) walls.push(titleBox(n));
      continue;
    }
    const wall = box(n.x, n.y, n.w, n.h);
    walls.push(wall);
    obstructed ||= hits(wall, original);
  }
  if (!obstructed) return;
  for (const other of c.edges) {
    if (other !== edge && other.labelW > 0)
      walls.push(box(other.labelX, other.labelY, other.labelW, other.labelH));
  }
  return walls;
}

interface SideExit {
  start: number;
  y: number;
  column: number;
  row: number;
  border: number;
}

// Enter the reserved row beyond the label, then traverse it to the opposite border.
// The lower edge of the label box rests on the line without covering the text.
function sideExit(
  member: CNode,
  group: CNode,
  edge: CEdge,
  y: number,
  gap: number,
  sign: number
): SideExit | undefined {
  const start = member.x + (sign * member.w) / 2;
  const column = sign * (Math.max(sign * start, sign * edge.labelX + edge.labelW / 2) + gap);
  if (Math.abs(column - group.x) >= group.w / 2) return;
  return {
    start,
    y,
    column,
    row: edge.labelY + edge.labelH / 2,
    border: group.x - (sign * group.w) / 2,
  };
}

function clearRoute(
  { start, y, column, row, border }: SideExit,
  gap: number,
  walls: Rect[]
): number[] | undefined {
  // Confine the renderer's corner handles to the checked rectangle at each turn.
  const bend = Math.min(
    gap / 2,
    Math.abs(row - y) / 3,
    Math.abs(start - column) / 2,
    Math.abs(border - column) / 2
  );
  const vertical = Math.sign(row - y) * bend;
  const near = column - Math.sign(column - start) * bend;
  const legs = [
    segment(start, y, column, y),
    segment(column, y, column, row),
    segment(column, row, border, row),
    segment(near, y, column, y + vertical),
    segment(column, row - vertical, near, row),
  ];
  if (walls.some((wall) => legs.some((leg) => hits(wall, leg)))) return;
  // x, y, axis triples (horizontal = 1, vertical = 0).
  return [
    start,
    y,
    1,
    near,
    y,
    1,
    column,
    y,
    1,
    column,
    y + vertical,
    0,
    column,
    row - vertical,
    0,
    column,
    row,
    0,
    near,
    row,
    1,
    border,
    row,
    1,
  ];
}

export function routeBlockedMembers(c: Compound): void {
  if (c.hooks) return;
  for (const own of c.ownEdges) {
    const edge = c.edges[own.ei]!;
    if (own.fromGroup || edge.labelW <= 0) continue;
    const walls = obstacles(c, own, edge);
    if (!walls) continue;
    const member = c.nodes[own.member]!;
    const group = c.nodes[own.group]!;
    const limit = Math.max(0, (member.h - c.M.portPitch) / 2);
    const y = member.y + Math.max(-limit, Math.min(own.offset, limit));
    let best = Infinity;
    for (const sign of [-1, 1]) {
      const exit = sideExit(member, group, edge, y, c.ownGapX, sign);
      if (!exit) continue;
      const length =
        Math.abs(exit.start - exit.column) +
        Math.abs(exit.row - y) +
        Math.abs(exit.border - exit.column);
      if (length >= best) continue;
      const route = clearRoute(exit, c.ownGapX, walls);
      if (route) {
        edge.route = route;
        best = length;
      }
    }
  }
}
