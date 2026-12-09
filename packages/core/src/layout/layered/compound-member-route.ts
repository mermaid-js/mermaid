// Alternate side exits for labelled member-to-group edges (D891).
import type { CEdge } from './compound.ts';
import type { OwnEdge } from './compound-own.ts';
import type { Compound } from './compound-state.ts';
import { hits, type Rect } from './end-markers.ts';

// The box between two corners.
function span(x: number, y: number, endX: number, endY: number): Rect {
  return {
    x0: Math.min(x, endX),
    x1: Math.max(x, endX),
    y0: Math.min(y, endY),
    y1: Math.max(y, endY),
  };
}

function box(x: number, y: number, w: number, h: number): Rect {
  return span(x - w / 2, y - h / 2, x + w / 2, y + h / 2);
}

// The boxes a new route must miss, when a node blocks the edge's straight route.
function obstacles(c: Compound, own: OwnEdge, edge: CEdge): Rect[] | undefined {
  const ancestors = new Set<number>();
  for (let i = own.member; i >= 0; i = c.nodes[i]!.parent) ancestors.add(i);
  const [x, y, , , top] = edge.route;
  const original = span(x!, y!, x!, top!);
  const walls: Rect[] = [];
  let obstructed = false;
  for (const [i, n] of c.nodes.entries()) {
    if (!ancestors.has(i)) {
      const wall = box(n.x, n.y, n.w, n.h);
      walls.push(wall);
      obstructed ||= hits(wall, original);
    } else if (i !== own.member && n.minW > 2 * n.padX) {
      // A route can cross an ancestor's frame. Keep the title's measured width and
      // the vertical extent of its padding band clear.
      const w = n.minW - 2 * n.padX;
      const h = n.titleLow ? n.padBottom : n.padTop;
      walls.push(
        box(
          n.x + n.titleSide * (n.w / 2 - n.padX - w / 2),
          n.y + ((n.titleLow ? 1 : -1) * (n.h - h)) / 2,
          w,
          h
        )
      );
    }
  }
  if (!obstructed) return;
  for (const other of c.edges) {
    if (other !== edge && other.labelW > 0)
      walls.push(box(other.labelX, other.labelY, other.labelW, other.labelH));
  }
  return walls;
}

export function routeBlockedMembers(c: Compound): void {
  if (c.hooks) return;
  const gap = c.ownGapX;
  for (const own of c.ownEdges) {
    const edge = c.edges[own.ei]!;
    if (own.fromGroup || edge.labelW <= 0) continue;
    const walls = obstacles(c, own, edge);
    if (!walls) continue;
    const member = c.nodes[own.member]!;
    const group = c.nodes[own.group]!;
    const limit = Math.max(0, (member.h - c.M.portPitch) / 2);
    const y = member.y + Math.max(-limit, Math.min(own.offset, limit));
    // The lower edge of the label box rests on the row without covering the text.
    const row = edge.labelY + edge.labelH / 2;
    const down = Math.abs(row - y);
    let best = Infinity;
    for (const sign of [-1, 1]) {
      // Enter the reserved row beyond the label, then traverse it to the opposite border.
      const start = member.x + (sign * member.w) / 2;
      const column = sign * (Math.max(sign * start, sign * edge.labelX + edge.labelW / 2) + gap);
      const border = group.x - (sign * group.w) / 2;
      const out = Math.abs(start - column);
      const back = Math.abs(border - column);
      const length = out + down + back;
      if (Math.abs(column - group.x) >= group.w / 2 || length >= best) continue;
      // Confine the renderer's corner handles to the checked rectangle at each turn.
      const bend = Math.min(gap / 2, down / 3, out / 2, back / 2);
      const vertical = Math.sign(row - y) * bend;
      const near = column - Math.sign(column - start) * bend;
      const legs = [
        span(start, y, column, y),
        span(column, y, column, row),
        span(column, row, border, row),
        span(near, y, column, y + vertical),
        span(column, row - vertical, near, row),
      ];
      if (walls.some((wall) => legs.some((leg) => hits(wall, leg)))) continue;
      best = length;
      // x, y, axis triples (horizontal = 1, vertical = 0).
      edge.route = [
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
  }
}
