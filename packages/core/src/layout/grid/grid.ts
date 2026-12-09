/**
 * The `grid` engine (D879, spec mermaid-js/mermaid-v13#1648): deterministic row and column
 * placement, re-implemented against v13's layout contract from v12's grid layout by timmy-wright
 * (develop a9d92c6abe, `layout-algorithms/grid/layoutCore.ts`, `groups.ts`, `placement.ts`).
 *
 * Placements are resolved first (`resolvePlacements`). Groups are laid out innermost first, each
 * a grid of its own whose coordinates are local to it; the top level last. Direction does not
 * turn or mirror the grid. Then the router gives each edge a route around the boxes
 * (`router.ts`), the labels are placed on the routes (`labels.ts`), and routes that run through
 * another edge's label are moved off it (`avoid.ts`; D877, mermaid-js/mermaid-v13#1651).
 */
import { checkGraph, checkGroupTitle, checkLabelSizes } from '../check.ts';
import { titleLow, titlePoint } from '../title.ts';
import type {
  LayoutContext,
  LayoutGraph,
  LayoutGroup,
  LayoutModel,
  LayoutModelGroup,
  LayoutModelNode,
  LayoutPlacement,
  Point,
  Size,
} from '../types.ts';
import { avoidLabels } from './avoid.ts';
import { drawWith } from './curve.ts';
import { assignCells, type Item } from './cells.ts';
import type { Rect } from './edges.ts';
import { placeLabels } from './labels.ts';
import { layoutFrame, type Frame, type Insets, type LabelledEdge } from './frame.ts';
import { resolvePlacements, type GridPlacement } from './placements.ts';
import { LIMITS, routeAll, startRouting, type Limits } from './router.ts';
import { gridSettings, type GridSettings } from './settings.ts';

/**
 * Room between a group's padding and its content, on every side, that v12 keeps for routes
 * (`GROUP_ROUTING_GUTTER`).
 */
const GUTTER = 24;

/** A node or group after `resolvePlacements`, whose placement it has checked. */
interface Placed {
  id: string;
  parent?: string;
  placement?: LayoutPlacement;
  order?: number;
}

/**
 * Each group's depth (0 at the top level) and the container each item sits in: its parent
 * when that is a group, else the top level (`undefined`). Walks up without recursion, so deep
 * nesting does not overflow the stack; a group that holds itself throws.
 */
function nesting(graph: LayoutGraph): {
  depth: Map<string, number>;
  container: (item: Placed) => string | undefined;
} {
  const groups = new Map(graph.groups.map((g) => [g.id, g]));
  const container = (item: Placed): string | undefined =>
    item.parent !== undefined && groups.has(item.parent) ? item.parent : undefined;
  const depth = new Map<string, number>();
  for (const g of graph.groups) {
    const path: string[] = [];
    const onPath = new Set<string>();
    let at: string | undefined = g.id;
    while (at !== undefined && !depth.has(at)) {
      if (onPath.has(at)) throw new RangeError(`layout: group '${at}' is nested inside itself`);
      path.push(at);
      onPath.add(at);
      at = container(groups.get(at)!);
    }
    let d = at === undefined ? -1 : depth.get(at)!;
    for (let i = path.length - 1; i >= 0; i--) depth.set(path[i]!, ++d);
  }
  return { depth, container };
}

/** A group's insets: padding (at least `containerPadding`), the gutter, and its title's band. */
function insetsOf(g: LayoutGroup, s: GridSettings): Insets & { pad: Insets } {
  const p = g.padding;
  const pad = {
    left: Math.max(p.left, s.containerPadding),
    top: Math.max(p.top, s.containerPadding),
    right: Math.max(p.right, s.containerPadding),
    bottom: Math.max(p.bottom, s.containerPadding),
    minWidth: 0,
  };
  const band = g.title && g.title.height > 0 ? g.title.height + s.titleGap : 0;
  const low = titleLow(g);
  return {
    pad,
    left: pad.left + GUTTER,
    right: pad.right + GUTTER,
    top: pad.top + GUTTER + (low ? 0 : band),
    bottom: pad.bottom + GUTTER + (low ? band : 0),
    minWidth: (g.title?.width ?? 0) + pad.left + pad.right,
  };
}

const NO_INSETS: Insets = { left: 0, top: 0, right: 0, bottom: 0, minWidth: 0 };

const rectOf = (b: Point & Size): Rect => ({
  x0: b.x - b.width / 2,
  y0: b.y - b.height / 2,
  x1: b.x + b.width / 2,
  y1: b.y + b.height / 2,
});

interface Laid {
  frames: Map<string | undefined, Frame>;
  /** Each group's title centre, from its top left. */
  titles: Map<string, Point>;
}

/** An item's document order; items without one keep their place after those with one. */
const rank = (item: Placed): number => item.order ?? Number.MAX_SAFE_INTEGER;

type Nesting = ReturnType<typeof nesting>;

/** Every container's frame, innermost groups first and the top level last. */
function layoutContainers(
  graph: LayoutGraph,
  s: GridSettings,
  { depth, container }: Nesting
): Laid {
  const children = new Map<string | undefined, Placed[]>();
  const add = (item: Placed) => {
    const c = container(item);
    const list = children.get(c);
    if (list) list.push(item);
    else children.set(c, [item]);
  };
  // Groups before nodes, each in graph order; then, stably, by the document order a diagram
  // gives (`order`), so state composites sit among their states as in v12. Flowchart sets no
  // order and keeps its subgraphs in source order, where v12 reversed them (D879).
  graph.groups.forEach(add);
  graph.nodes.forEach(add);
  for (const list of children.values()) list.sort((a, b) => rank(a) - rank(b));
  const labelled = new Map<string | undefined, LabelledEdge[]>();
  const parentOf = new Map<string, string | undefined>(
    [...graph.nodes, ...graph.groups].map((x) => [x.id, container(x)])
  );
  for (const e of graph.edges) {
    if (!e.label || e.source === e.target) continue;
    const c = parentOf.get(e.source);
    if (c !== parentOf.get(e.target)) continue;
    const list = labelled.get(c) ?? [];
    list.push({ source: e.source, target: e.target, label: e.label });
    labelled.set(c, list);
  }
  const sizes = new Map<string, Size>(graph.nodes.map((n) => [n.id, n]));
  const frames = new Map<string | undefined, Frame>();
  const titles = new Map<string, Point>();
  const lay = (id: string | undefined, insets: Insets): Frame => {
    const items: Item[] = (children.get(id) ?? []).map((x) => ({
      ...sizes.get(x.id)!,
      id: x.id,
      // `resolvePlacements` checked it: a `GridPlacement`.
      placement: x.placement as GridPlacement | undefined,
    }));
    const cells = assignCells(items, s, id === undefined ? 'the diagram' : `group "${id}"`);
    const frame = layoutFrame(cells, labelled.get(id) ?? [], insets, s);
    frames.set(id, frame);
    return frame;
  };
  const inner = [...graph.groups].sort((a, b) => depth.get(b.id)! - depth.get(a.id)!);
  for (const g of inner) {
    const insets = insetsOf(g, s);
    const frame = lay(g.id, insets);
    sizes.set(g.id, frame);
    const low = titleLow(g);
    const drop = (low ? insets.pad.bottom : insets.pad.top) + (g.title?.height ?? 0) / 2;
    titles.set(g.id, titlePoint(g, [0, 0, frame.width, frame.height], drop, insets.pad.left));
  }
  lay(undefined, NO_INSETS);
  return { frames, titles };
}

/** The boxes of every node and group, from the top level down, at their final places. */
function place(
  graph: LayoutGraph,
  laid: Laid,
  depth: ReadonlyMap<string, number>
): Pick<LayoutModel, 'nodes' | 'groups'> {
  const centres = new Map<string, Point>();
  const corner = (id: string | undefined): Point => {
    if (id === undefined) return { x: 0, y: 0 };
    const c = centres.get(id)!;
    const f = laid.frames.get(id)!;
    return { x: c.x - f.width / 2, y: c.y - f.height / 2 };
  };
  const enter = (id: string | undefined) => {
    const at = corner(id);
    for (const [child, c] of laid.frames.get(id)!.centres)
      centres.set(child, { x: at.x + c.x, y: at.y + c.y });
  };
  enter(undefined);
  const outer = [...graph.groups].sort((a, b) => depth.get(a.id)! - depth.get(b.id)!);
  for (const g of outer) enter(g.id);
  const nodes = new Map<string, LayoutModelNode>();
  for (const n of graph.nodes)
    nodes.set(n.id, { ...centres.get(n.id)!, width: n.width, height: n.height });
  const groups = new Map<string, LayoutModelGroup>();
  for (const g of graph.groups) {
    const f = laid.frames.get(g.id)!;
    const at = corner(g.id);
    const t = laid.titles.get(g.id)!;
    groups.set(g.id, {
      ...centres.get(g.id)!,
      width: f.width,
      height: f.height,
      title: { x: at.x + t.x, y: at.y + t.y },
    });
  }
  return { nodes, groups };
}

/** Moves the drawing so it starts at `pad`, and sizes it to hold every box, route and label. */
function frameDrawing(graph: LayoutGraph, model: LayoutModel): LayoutModel {
  const pad = graph.diagramPadding ?? 0;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const take = (r: Rect) => {
    x0 = Math.min(x0, r.x0);
    y0 = Math.min(y0, r.y0);
    x1 = Math.max(x1, r.x1);
    y1 = Math.max(y1, r.y1);
  };
  for (const b of [...model.nodes.values(), ...model.groups.values()]) take(rectOf(b));
  for (const g of graph.groups) {
    if (g.title) take(rectOf({ ...model.groups.get(g.id)!.title, ...g.title }));
  }
  for (const e of graph.edges) {
    const m = model.edges.get(e.id)!;
    for (const p of m.points) take(rectOf({ ...p, width: 0, height: 0 }));
    for (const [at, size] of [
      [m.label, e.label],
      [m.startLabel, e.startLabel],
      [m.endLabel, e.endLabel],
    ] as const) {
      if (at && size) take(rectOf({ ...at, ...size }));
    }
  }
  if (x0 > x1) return { ...model, width: 2 * pad, height: 2 * pad };
  const dx = pad - x0;
  const dy = pad - y0;
  const move = <T extends Point>(p: T): T => ({ ...p, x: p.x + dx, y: p.y + dy });
  const moved = (p: Point | undefined) => (p ? { label: move(p) } : {});
  return {
    ...model,
    width: x1 - x0 + 2 * pad,
    height: y1 - y0 + 2 * pad,
    nodes: new Map([...model.nodes].map(([id, n]) => [id, move(n)])),
    groups: new Map([...model.groups].map(([id, g]) => [id, { ...move(g), title: move(g.title) }])),
    edges: new Map(
      [...model.edges].map(([id, e]) => [
        id,
        {
          points: e.points.map(move),
          ports: e.ports,
          ...moved(e.label),
          ...(e.startLabel ? { startLabel: move(e.startLabel) } : {}),
          ...(e.endLabel ? { endLabel: move(e.endLabel) } : {}),
        },
      ])
    ),
  };
}

/**
 * The `grid` engine: see the module comment. `limits` bounds the router's work (`LIMITS` unless
 * a spec gives its own).
 */
export function layoutGrid(
  input: LayoutGraph,
  ctx?: LayoutContext,
  limits: Limits = LIMITS
): LayoutModel {
  const grid = (ctx?.config as Record<string, unknown> | undefined)?.grid;
  const graph = resolvePlacements(input, grid, ctx?.warn);
  checkGraph(graph, { group: checkGroupTitle, edge: checkLabelSizes, routed: true });
  const nested = nesting(graph);
  const placed = place(graph, layoutContainers(graph, gridSettings(grid), nested), nested.depth);
  const routing = startRouting(graph, placed, nested.depth, limits);
  routeAll(routing, ctx?.warn);
  // In graph order, and the map the router writes a route to when it routes an edge again.
  routing.edges = new Map(graph.edges.map((e) => [e.id, routing.edges.get(e.id)!]));
  const model: LayoutModel = {
    width: 0,
    height: 0,
    ...placed,
    edges: routing.edges,
    direction: graph.direction,
  };
  const label = (): void => placeLabels(graph, model, routing.loopLabels);
  label();
  avoidLabels(routing, graph, model, label, ctx?.warn);
  return drawWith(frameDrawing(graph, model), grid, ctx?.warn);
}
