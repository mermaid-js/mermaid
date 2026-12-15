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
import { cellRect, joinsPorts } from '@mermaid-js/shared/ascii';
import {
  edgeId,
  type BoxView,
  type JsonPrepared,
  type JsonLayout,
  type RowView,
} from '../layout/layout.ts';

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

/** The line of a row its key and its port are on, from the row's top: the middle one. */
export const middle = (row: RowView): number => Math.floor((row.height - 1) / 2);

/** Whether routes in this direction leave from their rows. */
export const fromRows = (direction: Dir): boolean => direction === 'LR' || direction === 'RL';

/** A box drawn at the top of its node, as tall as its rows: the grid may have grown the node. */
function rectOf(view: BoxView, layout: LayoutModel): CellRect | undefined {
  const node = layout.nodes.get(view.id);
  if (!node) return undefined;
  const r = cellRect(node);
  return { ...r, height: Math.min(r.height, view.height) };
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

/** How the routing reads a box: in LR as it is, in RL mirrored. */
interface View {
  readonly at: (id: string) => CellRect;
  readonly flip: (p: Point) => Point;
  readonly sides: Pick<CellRoute, 'source' | 'target'>;
}

function viewFor(rects: ReadonlyMap<string, CellRect>, rl: boolean): View {
  return rl
    ? {
        at: (id) => mirror(rects.get(id)!),
        flip: (p) => ({ x: -p.x, y: p.y }),
        sides: { source: 'left', target: 'right' },
      }
    : { at: (id) => rects.get(id)!, flip: (p) => p, sides: { source: 'right', target: 'left' } };
}

/**
 * The routes of one gap: each port's column, from `far + 2` out, and its routes to children
 * that will sit `shift` further out than they do now.
 */
function gapRoutes(
  ports: readonly Port[],
  far: number,
  shift: number,
  v: View,
  out: Map<string, CellRoute>,
  repair: boolean
): void {
  let columnsAssigned = false;
  for (const p of ports) {
    const r = v.at(p.box.id);
    const src = { x: r.x + r.width, y: p.y };
    for (const c of p.children) {
      const tgt = { x: v.at(c.id).x + shift - 1, y: c.y };
      if (repair) {
        const route = out.get(c.edge);
        if (!route || joinsPorts(route.points, v.flip(src), v.flip(tgt))) continue;
      }
      if (!columnsAssigned) {
        ordered(ports).forEach((port, i) => void (port.column = far + 2 + i));
        columnsAssigned = true;
      }
      const points = snapRoute([
        { ...src, axis: 'h' },
        { x: p.column, y: src.y, axis: 'h' },
        { x: p.column, y: tgt.y, axis: 'v' },
        { ...tgt, axis: 'h' },
      ]);
      out.set(c.edge, { points: points.map(v.flip), ...v.sides });
    }
  }
}

/** The boxes by rank: a box's depth is its rank, as every edge joins a box to one a level deeper. */
function ranksOf(json: JsonPrepared, rects: ReadonlyMap<string, CellRect>): BoxView[][] {
  const ranks: BoxView[][] = [];
  for (const view of json.boxes) if (rects.has(view.id)) (ranks[view.box.depth] ??= []).push(view);
  return ranks;
}

/**
 * The routes from the rows, gap by gap, moving each rank out by what the gaps before it lacked:
 * a gap holds a cell out of the frame, the columns, and two cells before the child (the route's
 * corner and the cell into the frame). RL is routed as LR, mirrored. After postLayout, keep the
 * extension's box positions and repair only the routes that have lost contact with a port.
 */
function rowRoutes(
  json: JsonPrepared,
  rects: Map<string, CellRect>,
  rl: boolean,
  existing?: Map<string, CellRoute>
): Map<string, CellRoute> {
  const v = viewFor(rects, rl);
  const ranks = ranksOf(json, rects);
  const out = existing ?? new Map<string, CellRoute>();
  let shift = 0;
  ranks.forEach((rank, k) => {
    if (shift) for (const box of rank) moveBy(rects, box.id, rl ? -shift : shift);
    const ports = portsOf(rank, v.at, rects);
    if (ports.length === 0) return;
    const far = Math.max(...rank.map((b) => v.at(b.id).x + v.at(b.id).width - 1));
    if (!existing) {
      const next = ranks[k + 1] ?? [];
      const near = Math.min(...next.map((b) => v.at(b.id).x)) + shift;
      shift += Math.max(0, ports.length + 3 - (near - far));
    }
    gapRoutes(ports, far, shift, v, out, existing !== undefined);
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

/**
 * The rows with children in a rank, with the lines their columns span. A child is never the
 * root, so it has a header: its line is the one under the frame's top.
 */
function portsOf(
  rank: readonly BoxView[],
  at: (id: string) => CellRect,
  rects: ReadonlyMap<string, CellRect>
): Port[] {
  const ports: Port[] = [];
  for (const box of rank) {
    const top = at(box.id).y;
    for (const r of box.rows) {
      const ids = r.row.children?.filter((id) => rects.has(id)) ?? [];
      if (ids.length === 0) continue;
      const children = ids.map((id) => ({ edge: edgeId(id), id, y: at(id).y + 1 }));
      const y = top + r.y + middle(r);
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

/** A cell graph after its row ports and any widened rank gaps have been fixed. */
export interface CellLayout extends JsonLayout {
  readonly rowPortsPlaced?: true;
}

/** Post-layout extensions see the actual box frames and routes used in text output. */
export function placeRowPorts(model: { direction: Dir }, layout: JsonLayout): CellLayout {
  const { rects, routes } = cellDrawing(layout.json!, layout, model.direction);
  const nodes = new Map(layout.nodes),
    edges = new Map(layout.edges);
  let width = layout.width;
  let height = layout.height;
  for (const [id, r] of rects) {
    nodes.set(id, {
      x: r.x + (r.width - 1) / 2,
      y: r.y + (r.height - 1) / 2,
      width: r.width,
      height: r.height,
    });
    width = Math.max(width, r.x + r.width);
    height = Math.max(height, r.y + r.height);
  }
  for (const [id, route] of routes) {
    const points = route.points.map((p, i) => ({
      ...p,
      axis: i && route.points[i - 1]!.x === p.x ? ('v' as const) : ('h' as const),
    }));
    edges.set(id, {
      ...edges.get(id),
      points,
      ports: { source: route.source, target: route.target },
    });
  }
  return { ...layout, nodes, edges, width, height, rowPortsPlaced: true };
}

/** The extension's final cell geometry. Each edge already has its row or column port. */
export function placedDrawing(layout: JsonLayout, json: JsonPrepared, direction: Dir): CellDrawing {
  const rects = new Map<string, CellRect>(),
    routes = new Map<string, CellRoute>();
  for (const [id, node] of layout.nodes) rects.set(id, cellRect(node));
  for (const [id, edge] of layout.edges)
    routes.set(id, { points: snapRoute(edge.points), ...edge.ports });
  if (routes.size && fromRows(direction)) rowRoutes(json, rects, direction === 'RL', routes);
  return { rects, routes };
}
