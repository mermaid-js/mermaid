/**
 * Row ports in text output (#1532, D794). On the grid `layered` ignores edge ports (#1520): it
 * places the boxes, but its routes leave from the middle of a box. In LR and RL each route is
 * drawn here instead, from its row: out of the frame's side at the row's line, along to a column
 * of the gap between the two ranks, up or down that column to the child's header line, and into
 * the child. The routes of one row (an array that fans out) share their column, so they draw as
 * one line that forks, as they share one port in SVG.
 *
 * Each row with children has a column of its own in its gap. The columns are ordered so that no
 * two rows' routes cross where the placement allows it: a route whose column runs past another
 * row's port lies further out than that row's, and one whose column runs past another's header
 * line further in. A gap too narrow for its columns pushes the later ranks out.
 *
 * TB and BT keep `layered`'s own routes, which leave from the frame's middle: there the rows
 * sit across the flow, and the grid layout plans no room for routes from them. The hook warns
 * about it (`ascii/warnings.ts`).
 */
import { snapRoute, type CellRect } from '@mermaid-js/core/ascii';
import type { Dir, LayoutModel, Point, Side } from '@mermaid-js/core/layout';
import { cellRect } from '@mermaid-js/shared/ascii';
import { edgeId, type BoxView, type JsonPrepared } from '../layout/layout.ts';

/** A route in cells, corners only, and the side each end meets its box by. */
export interface CellRoute {
  readonly points: readonly Point[];
  readonly source: Side;
  readonly target: Side;
}

/** Where each box is drawn, and every edge's route. */
export interface CellDrawing {
  readonly rects: ReadonlyMap<string, CellRect>;
  readonly routes: ReadonlyMap<string, CellRoute>;
}

/** Whether routes in this direction leave from their rows. */
export const fromRows = (direction: Dir): boolean => direction === 'LR' || direction === 'RL';

/** A box drawn at the top of its node, as tall as its rows: the grid may have grown the node. */
function rectOf(view: BoxView, layout: LayoutModel): CellRect | undefined {
  const node = layout.nodes.get(view.id);
  if (!node) return undefined;
  const r = cellRect(node);
  return { ...r, height: Math.min(r.height, view.height) };
}

/** Drops repeated and collinear points. */
function corners(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && last.x === p.x && last.y === p.y) continue;
    const before = out[out.length - 2];
    if (before && last && (before.x === last.x) === (last.x === p.x)) out.pop();
    out.push(p);
  }
  return out;
}

/** A row with children: its port, its children's header lines, and the column it gets. */
interface Port {
  readonly box: BoxView;
  /** The port's line. */
  readonly y: number;
  readonly children: readonly { readonly edge: string; readonly id: string; readonly y: number }[];
  /** The lines its column spans. */
  readonly lo: number;
  readonly hi: number;
  column: number;
}

const within = (y: number, p: Port): boolean => y >= p.lo && y <= p.hi;

/**
 * Whether `a`'s column must lie further out than `b`'s: `a`'s column runs past `b`'s port (the
 * line from `b`'s port to its column stops short of it), or `b`'s column runs past one of `a`'s
 * header lines (the line from `a`'s column to that header starts past `b`'s).
 */
const outside = (a: Port, b: Port): boolean =>
  within(b.y, a) || a.children.some((c) => within(c.y, b));

/**
 * The ports of one gap from inner to outer: a topological order of {@link outside}, ties (and a
 * cycle, where every order crosses) broken by the port's line.
 */
function ordered(ports: readonly Port[]): Port[] {
  const rest = [...ports].sort((a, b) => a.y - b.y);
  const out: Port[] = [];
  while (rest.length > 0) {
    // Inner next: a port nothing left must lie inside of.
    let i = rest.findIndex((p) => !rest.some((q) => q !== p && outside(p, q)));
    if (i < 0) i = 0;
    out.push(rest.splice(i, 1)[0]!);
  }
  return out;
}

/** Mirrors x for RL, so that the routing below reads LR. */
const mirror = (r: CellRect): CellRect => ({ ...r, x: -(r.x + r.width - 1) });

/**
 * The routes from the rows, rank by rank (a box's depth is its rank: every edge joins a box to
 * one a level deeper), moving each rank out by what the gaps before it lacked. RL is routed as
 * LR, mirrored.
 */
function rowRoutes(
  json: JsonPrepared,
  rects: Map<string, CellRect>,
  rl: boolean
): Map<string, CellRoute> {
  const flip = (p: Point): Point => (rl ? { x: -p.x, y: p.y } : p);
  const at = (id: string): CellRect => (rl ? mirror(rects.get(id)!) : rects.get(id)!);
  const ranks: BoxView[][] = [];
  const views = new Map<string, BoxView>();
  for (const view of json.boxes) {
    if (!rects.has(view.id)) continue;
    views.set(view.id, view);
    (ranks[view.box.depth] ??= []).push(view);
  }
  const out = new Map<string, CellRoute>();
  let shift = 0;
  ranks.forEach((rank, k) => {
    const next = ranks[k + 1];
    // The ranks after a gap too narrow for its columns move out by `shift`.
    if (shift !== 0) for (const v of rank) moveBy(rects, v.id, rl ? -shift : shift);
    if (!next) return;
    const ports = portsOf(rank, views, at);
    if (ports.length === 0) return;
    const far = Math.max(...rank.map((v) => at(v.id).x + at(v.id).width - 1));
    const near = Math.min(...next.map((v) => at(v.id).x)) + shift;
    // A cell out of the frame, the columns, and two cells before the child: its corner and a
    // cell into the frame.
    const need = ports.length + 3 - (near - far);
    if (need > 0) shift += need;
    ordered(ports).forEach((p, i) => void (p.column = far + 2 + i));
    for (const p of ports) {
      const r = at(p.box.id);
      const src = { x: r.x + r.width, y: p.y };
      for (const c of p.children) {
        const t = at(c.id);
        const tgt = { x: t.x + shift - 1, y: c.y };
        const points = corners([src, { x: p.column, y: src.y }, { x: p.column, y: tgt.y }, tgt]);
        out.set(c.edge, {
          points: points.map(flip),
          source: rl ? 'left' : 'right',
          target: rl ? 'right' : 'left',
        });
      }
    }
  });
  return out;
}

/** The drawing moved right when RL pushed a rank past the canvas's left side. */
function onCanvas(rects: Map<string, CellRect>, routes: Map<string, CellRoute>): CellDrawing {
  const left = Math.min(0, ...[...rects.values()].map((r) => r.x));
  if (left === 0) return { rects, routes };
  for (const id of [...rects.keys()]) moveBy(rects, id, -left);
  for (const [id, route] of routes)
    routes.set(id, { ...route, points: route.points.map((p) => ({ x: p.x - left, y: p.y })) });
  return { rects, routes };
}

function moveBy(rects: Map<string, CellRect>, id: string, dx: number): void {
  const r = rects.get(id)!;
  rects.set(id, { ...r, x: r.x + dx });
}

/** The header's line in a box. */
const headerLine = (view: BoxView): number => (view.header ? 1 : (view.rows[0]?.y ?? 1));

/** The rows with children in a rank, with the lines their columns span. */
function portsOf(
  rank: readonly BoxView[],
  views: ReadonlyMap<string, BoxView>,
  at: (id: string) => CellRect
): Port[] {
  const ports: Port[] = [];
  for (const box of rank) {
    const top = at(box.id).y;
    for (const r of box.rows) {
      const children = (r.row.children ?? [])
        .filter((id) => views.has(id))
        .map((id) => ({ edge: edgeId(id), id, y: at(id).y + headerLine(views.get(id)!) }));
      if (children.length === 0) continue;
      const y = top + r.y;
      const ys = [y, ...children.map((c) => c.y)];
      ports.push({ box, y, children, lo: Math.min(...ys), hi: Math.max(...ys), column: 0 });
    }
  }
  return ports;
}

/**
 * Where each box is drawn and every edge's route in cells. LR and RL routes leave from their
 * rows; TB and BT routes are `layered`'s, snapped to cells.
 */
export function cellDrawing(json: JsonPrepared, layout: LayoutModel, direction: Dir): CellDrawing {
  const rects = new Map<string, CellRect>();
  for (const view of json.boxes) {
    const r = rectOf(view, layout);
    if (r) rects.set(view.id, r);
  }
  if (fromRows(direction)) {
    return onCanvas(rects, rowRoutes(json, rects, direction === 'RL'));
  }
  const routes = new Map<string, CellRoute>();
  for (const [id, placed] of layout.edges)
    routes.set(id, { points: snapRoute(placed.points), ...placed.ports });
  return { rects, routes };
}
