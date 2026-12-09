// Engine-agnostic checks on a LayoutModel, for DDLT-style tests of any layout engine: every
// coordinate finite, everything placed inside the drawing, no boxes overlapping, groups holding
// their members, and edges starting and ending at their own boxes (or, for a `border` end on a
// node, on the border of the node's group). `countCrossings` and `titleCrossings` give
// quality numbers to record per fixture.
import type { LayoutGraph, LayoutModel, Point } from './types.ts';
import type { Rect } from './layered/end-markers.ts';

// How far apart two boxes may overlap, or a point may lie off a box, and still count as clear.
const SLACK = 0.5;

function rect(b: { x: number; y: number; width: number; height: number }): Rect {
  return {
    x0: b.x - b.width / 2,
    y0: b.y - b.height / 2,
    x1: b.x + b.width / 2,
    y1: b.y + b.height / 2,
  };
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x0 < b.x1 - SLACK && b.x0 < a.x1 - SLACK && a.y0 < b.y1 - SLACK && b.y0 < a.y1 - SLACK;
}

function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x0 >= outer.x0 - SLACK &&
    inner.y0 >= outer.y0 - SLACK &&
    inner.x1 <= outer.x1 + SLACK &&
    inner.y1 <= outer.y1 + SLACK
  );
}

function near(r: Rect, p: Point): boolean {
  return p.x >= r.x0 - SLACK && p.x <= r.x1 + SLACK && p.y >= r.y0 - SLACK && p.y <= r.y1 + SLACK;
}

function onBorder(r: Rect, p: Point): boolean {
  const at = (a: number, b: number): boolean => Math.abs(a - b) <= SLACK;
  return near(r, p) && (at(p.x, r.x0) || at(p.x, r.x1) || at(p.y, r.y0) || at(p.y, r.y1));
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What the invariant checks share: the findings so far, and the placed boxes. */
interface Check {
  readonly graph: LayoutGraph;
  readonly model: LayoutModel;
  readonly problems: string[];
  readonly page: Rect;
  readonly boxes: Map<string, Rect>;
  readonly parent: Map<string, string | undefined>;
  readonly groupIds: Set<string>;
}

interface PlacedLabel {
  edge: string;
  name: string;
  r: Rect;
}

interface Size {
  width: number;
  height: number;
}

const bad = (v: number): boolean => !Number.isFinite(v);

function checkDrawingSize(c: Check): void {
  const { width, height } = c.model;
  if (bad(width) || bad(height) || width < 0 || height < 0) {
    c.problems.push(`drawing width/height not finite: ${width} x ${height}`);
  }
}

// Records the box of a node or group, with the group it sits in.
function place(
  c: Check,
  kind: string,
  id: string,
  b: Box | undefined,
  up: string | undefined
): void {
  if (!b) {
    c.problems.push(`missing ${kind} '${id}'`);
    return;
  }
  if ([b.x, b.y, b.width, b.height].some(bad)) {
    c.problems.push(`${kind} '${id}' has a non-finite coordinate`);
    return;
  }
  const r = rect(b);
  if (!contains(c.page, r)) c.problems.push(`${kind} '${id}' lies outside the drawing`);
  c.boxes.set(id, r);
  c.parent.set(id, up);
}

function checkBoxes(c: Check): void {
  for (const n of c.graph.nodes) place(c, 'node', n.id, c.model.nodes.get(n.id), n.parent);
  for (const g of c.graph.groups) {
    const placed = c.model.groups.get(g.id);
    place(c, 'group', g.id, placed, g.parent);
    if (placed && (bad(placed.title.x) || bad(placed.title.y))) {
      c.problems.push(`group '${g.id}' title has a non-finite coordinate`);
    }
  }
}

function ancestors(c: Check, id: string): Set<string> {
  const out = new Set<string>();
  for (
    let p = c.parent.get(id);
    p !== undefined && c.groupIds.has(p) && !out.has(p);
    p = c.parent.get(p)
  ) {
    out.add(p);
  }
  return out;
}

// Groups hold their members.
function checkMembers(c: Check, ids: string[], chains: Map<string, Set<string>>): void {
  for (const id of ids) {
    for (const g of chains.get(id)!) {
      if (!contains(c.boxes.get(g)!, c.boxes.get(id)!))
        c.problems.push(`'${id}' lies outside its group '${g}'`);
    }
  }
}

// Boxes that are not nested in one another do not overlap.
function checkOverlaps(c: Check, ids: string[], chains: Map<string, Set<string>>): void {
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i]!;
      const b = ids[j]!;
      if (chains.get(a)!.has(b) || chains.get(b)!.has(a)) continue;
      if (overlaps(c.boxes.get(a)!, c.boxes.get(b)!)) c.problems.push(`'${a}' and '${b}' overlap`);
    }
  }
}

function checkNesting(c: Check): void {
  const ids = [...c.boxes.keys()];
  const chains = new Map(ids.map((id) => [id, ancestors(c, id)]));
  checkMembers(c, ids, chains);
  checkOverlaps(c, ids, chains);
}

const badPoint = (p: Point | undefined): boolean => !!p && (bad(p.x) || bad(p.y));

// An edge is placed, finite, of two points or more and inside the drawing; false when the
// first of these it fails ends the edge's checks.
function checkEdgeShape(c: Check, e: LayoutGraph['edges'][number]): boolean {
  const placed = c.model.edges.get(e.id);
  if (!placed) {
    c.problems.push(`missing edge '${e.id}'`);
    return false;
  }
  if (
    placed.points.some(badPoint) ||
    [placed.label, placed.startLabel, placed.endLabel].some(badPoint)
  ) {
    c.problems.push(`edge '${e.id}' has a non-finite coordinate`);
    return false;
  }
  if (placed.points.length < 2) {
    c.problems.push(`edge '${e.id}' has fewer than two points`);
    return false;
  }
  for (const p of placed.points) {
    if (!near(c.page, p)) {
      c.problems.push(`edge '${e.id}' runs outside the drawing`);
      break;
    }
  }
  return true;
}

// An end meets its own box. A `border` end on a node (D501) meets the border of the group
// the node sits in instead: on that box's boundary, not anywhere inside it.
function meets(c: Check, id: string, border: boolean | undefined, p: Point): boolean {
  const up = border && !c.groupIds.has(id) ? c.parent.get(id) : undefined;
  const group = up !== undefined && c.groupIds.has(up) ? c.boxes.get(up) : undefined;
  if (group) return onBorder(group, p);
  const own = c.boxes.get(id);
  return !own || near(own, p);
}

function checkEdgeEnds(c: Check, e: LayoutGraph['edges'][number]): void {
  const points = c.model.edges.get(e.id)!.points;
  if (!meets(c, e.source, e.border?.source, points[0]!))
    c.problems.push(`edge '${e.id}' does not start at its source`);
  if (!meets(c, e.target, e.border?.target, points[points.length - 1]!))
    c.problems.push(`edge '${e.id}' does not end at its target`);
}

// One label of an edge: placed, and clear of the nodes and of the edge's labels so far.
function checkLabel(
  c: Check,
  e: LayoutGraph['edges'][number],
  name: string,
  size: Size | undefined,
  at: Point | undefined,
  labels: [string, Rect][]
): Rect | undefined {
  if (!size) return undefined;
  if (!at) {
    c.problems.push(`edge '${e.id}' has a ${name} but no ${name} position`);
    return undefined;
  }
  const r = rect({ ...at, ...size });
  for (const n of c.graph.nodes) {
    const b = c.boxes.get(n.id);
    if (b && overlaps(r, b)) c.problems.push(`${name} of edge '${e.id}' overlaps node '${n.id}'`);
  }
  for (const [other, o] of labels) {
    if (overlaps(r, o)) c.problems.push(`${name} of edge '${e.id}' overlaps its ${other}`);
  }
  return r;
}

// The middle label, then the end labels (D102), which also keep clear of the edge's others.
function checkEdgeLabels(
  c: Check,
  e: LayoutGraph['edges'][number],
  placedLabels: PlacedLabel[]
): void {
  const placed = c.model.edges.get(e.id)!;
  const labels: [string, Rect][] = [];
  for (const [name, size, at] of [
    ['label', e.label, placed.label],
    ['start label', e.startLabel, placed.startLabel],
    ['end label', e.endLabel, placed.endLabel],
  ] as const) {
    const r = checkLabel(c, e, name, size, at, labels);
    if (!r) continue;
    labels.push([name, r]);
    placedLabels.push({ edge: e.id, name, r });
  }
}

// An end label (D102) keeps clear of the labels of every other edge too.
function checkLabelClashes(c: Check, placedLabels: PlacedLabel[]): void {
  for (let j = 0; j < placedLabels.length; j++) {
    for (let i = 0; i < j; i++) {
      const a = placedLabels[j]!;
      const b = placedLabels[i]!;
      if (a.edge === b.edge || (a.name === 'label' && b.name === 'label')) continue;
      if (!overlaps(a.r, b.r)) continue;
      const [x, y] = a.name === 'label' ? [b, a] : [a, b];
      c.problems.push(`${x.name} of edge '${x.edge}' overlaps ${y.name} of edge '${y.edge}'`);
    }
  }
}

/** Returns one message per problem; an empty list means the model is valid for the graph. */
export function validateLayout(graph: LayoutGraph, model: LayoutModel): string[] {
  const c: Check = {
    graph,
    model,
    problems: [],
    page: { x0: 0, y0: 0, x1: model.width, y1: model.height },
    // Boxes by id, with the group each sits in.
    boxes: new Map(),
    parent: new Map(),
    groupIds: new Set(graph.groups.map((g) => g.id)),
  };
  checkDrawingSize(c);
  checkBoxes(c);
  checkNesting(c);
  // Every placed label, for the check that end labels keep clear of other edges' labels.
  const placedLabels: PlacedLabel[] = [];
  for (const e of graph.edges) {
    if (!checkEdgeShape(c, e)) continue;
    checkEdgeEnds(c, e);
    checkEdgeLabels(c, e, placedLabels);
  }
  checkLabelClashes(c, placedLabels);
  return c.problems;
}

function cross(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d2 = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
  const d3 = (d.x - c.x) * (a.y - c.y) - (d.y - c.y) * (a.x - c.x);
  const d4 = (d.x - c.x) * (b.y - c.y) - (d.y - c.y) * (b.x - c.x);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

function same(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < SLACK && Math.abs(a.y - b.y) < SLACK;
}

// Whether the segment a-b runs into the open box `r`: an end inside it, or a proper crossing of
// one of its sides. A segment along a side only touches it.
function enters(r: Rect, a: Point, b: Point): boolean {
  const inside = (p: Point): boolean => p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1;
  const c = [
    { x: r.x0, y: r.y0 },
    { x: r.x1, y: r.y0 },
    { x: r.x1, y: r.y1 },
    { x: r.x0, y: r.y1 },
  ];
  return inside(a) || inside(b) || c.some((p, i) => cross(a, b, p, c[(i + 1) % 4]!));
}

// Spatial hash cell size (px) and per-title cell cap for indexing title boxes so crossing checks
// run in one linear-ish pass over route segments without unbounded bucket allocation on huge boxes.
const TITLE_CELL = 128;
const MAX_TITLE_CELLS = 64;
const cell = (v: number): number => Math.floor(v / TITLE_CELL);
const cellKey = (x: number, y: number): number => y * 1e7 + x;
const finiteRect = (r: Rect): boolean =>
  ![r.x0, r.y0, r.x1, r.y1].some(bad) && r.x0 < r.x1 && r.y0 < r.y1;

type CellBounds = readonly [x0: number, x1: number, y0: number, y1: number];

const safeBounds = (bounds: CellBounds, maxCells: number): boolean =>
  bounds.every(Number.isSafeInteger) &&
  (bounds[1] - bounds[0] + 1) * (bounds[3] - bounds[2] + 1) <= maxCells;

interface TitleIndex {
  readonly boxes: readonly (readonly [index: number, r: Rect])[];
  readonly grid: Map<number, number[]>;
  readonly large: number[];
  readonly mark: Int32Array;
}

function eachCell([x0, x1, y0, y1]: CellBounds, visit: (key: number) => void): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) visit(cellKey(x, y));
  }
}

function hitSegment(
  idx: TitleIndex,
  a: Point,
  b: Point,
  edgeNum: number,
  onHit: (groupIndex: number) => void
): void {
  if (badPoint(a) || badPoint(b)) return;
  const test = (bi: number): void => {
    if (idx.mark[bi] === edgeNum) return;
    const [gi, r] = idx.boxes[bi]!;
    if (enters(r, a, b)) {
      idx.mark[bi] = edgeNum;
      onHit(gi);
    }
  };
  const bounds: CellBounds = [
    cell(Math.min(a.x, b.x)),
    cell(Math.max(a.x, b.x)),
    cell(Math.min(a.y, b.y)),
    cell(Math.max(a.y, b.y)),
  ];
  if (!safeBounds(bounds, idx.boxes.length - 1)) {
    for (let bi = 0; bi < idx.boxes.length; bi++) test(bi);
    return;
  }
  for (const bi of idx.large) test(bi);
  eachCell(bounds, (k) => {
    const list = idx.grid.get(k);
    if (list) for (const bi of list) test(bi);
  });
}

function indexTitles(graph: LayoutGraph, model: LayoutModel): TitleIndex {
  const boxes: [number, Rect][] = [];
  const grid = new Map<number, number[]>();
  const large: number[] = [];
  graph.groups.forEach((g, i) => {
    const placed = model.groups.get(g.id);
    if (!g.title || !placed) return;
    const t = rect({ ...placed.title, ...g.title });
    const r = { x0: t.x0 + SLACK, y0: t.y0 + SLACK, x1: t.x1 - SLACK, y1: t.y1 - SLACK };
    if (!finiteRect(r)) return;
    const bi = boxes.push([i, r]) - 1;
    const bounds: CellBounds = [cell(r.x0), cell(r.x1), cell(r.y0), cell(r.y1)];
    if (!safeBounds(bounds, MAX_TITLE_CELLS)) {
      large.push(bi);
      return;
    }
    eachCell(bounds, (k) => {
      const list = grid.get(k);
      if (list) list.push(bi);
      else grid.set(k, [bi]);
    });
  });
  return { boxes, grid, large, mark: new Int32Array(boxes.length) };
}

function walkTitleCrossings(
  graph: LayoutGraph,
  model: LayoutModel,
  onHit: (groupIndex: number, edgeId: string) => void
): void {
  if (model.edges.size === 0) return;
  const idx = indexTitles(graph, model);
  if (idx.boxes.length === 0) return;
  let edgeNum = 0;
  for (const [id, e] of model.edges) {
    edgeNum++;
    for (let i = 1; i < e.points.length; i++)
      hitSegment(idx, e.points[i - 1]!, e.points[i]!, edgeNum, (gi) => onHit(gi, id));
  }
}

/**
 * Per-group title crossing counts in `graph.groups` order, in one pass over the routes. Used by
 * `layoutTitles` so checking crossings is linear-ish in groups + route points.
 */
export function countTitleCrossings(graph: LayoutGraph, model: LayoutModel): number[] {
  const counts = new Array<number>(graph.groups.length).fill(0);
  walkTitleCrossings(graph, model, (gi) => {
    counts[gi]!++;
  });
  return counts;
}

/**
 * The edges whose routes run through a group's title box, as `'<edge> x <group>'`, in group
 * order and then edge order. Not part of `validateLayout`: a quality check to count per fixture
 * (D850, #675), since a title can lack the room to move clear of every route.
 */
export function titleCrossings(graph: LayoutGraph, model: LayoutModel): string[] {
  const byGroup: string[][] = Array.from({ length: graph.groups.length }, () => []);
  walkTitleCrossings(graph, model, (gi, id) => {
    byGroup[gi]!.push(`${id} x ${graph.groups[gi]!.id}`);
  });
  return byGroup.flat();
}

/** The groups that hold `id`, innermost first. */
function groupsAround(graph: LayoutGraph, id: string): Set<string> {
  const parent = new Map<string, string | undefined>();
  for (const x of [...graph.nodes, ...graph.groups]) parent.set(x.id, x.parent);
  const groups = new Set(graph.groups.map((g) => g.id));
  const out = new Set<string>();
  for (let p = parent.get(id); p !== undefined && groups.has(p) && !out.has(p); p = parent.get(p))
    out.add(p);
  return out;
}

/**
 * The boxes a route runs through that are not its to enter, as `'<edge> x <box>'` (a title is
 * `'<edge> x title of <group>'`), in edge order: a node, one of the edge's own ends included,
 * which a route may touch but not enter; a group that holds neither end; and the title of any
 * group. Not part of `validateLayout`, since only an engine that routes around boxes holds it:
 * `grid` does (D877, mermaid-js/mermaid-v13#1651). A box thinner than the slack is skipped.
 */
export function boxCrossings(graph: LayoutGraph, model: LayoutModel): string[] {
  const out: string[] = [];
  const walls = wallsOf(graph, model);
  for (const e of graph.edges) {
    const points = model.edges.get(e.id)?.points ?? [];
    const open = new Set([...groupsAround(graph, e.source), ...groupsAround(graph, e.target)]);
    for (const w of walls) {
      if (w.id !== undefined && open.has(w.id)) continue;
      if (points.some((p, i) => i > 0 && enters(w.r, points[i - 1]!, p)))
        out.push(`${e.id} x ${w.name}`);
    }
  }
  return out;
}

/** Every box a route may not run through, less the slack: nodes, groups (with `id`) and titles. */
function wallsOf(graph: LayoutGraph, model: LayoutModel): { name: string; id?: string; r: Rect }[] {
  const walls: { name: string; id?: string; r: Rect }[] = [];
  const add = (name: string, id: string | undefined, b: Box | undefined): void => {
    if (!b || b.width <= 2 * SLACK || b.height <= 2 * SLACK) return;
    const t = rect(b);
    const r = { x0: t.x0 + SLACK, y0: t.y0 + SLACK, x1: t.x1 - SLACK, y1: t.y1 - SLACK };
    walls.push(id === undefined ? { name, r } : { name, id, r });
  };
  for (const n of graph.nodes) add(n.id, n.id, model.nodes.get(n.id));
  for (const g of graph.groups) {
    const placed = model.groups.get(g.id);
    add(g.id, g.id, placed);
    if (g.title && placed) add(`title of ${g.id}`, undefined, { ...placed.title, ...g.title });
  }
  return walls;
}

/**
 * Counts pairs of edges whose routes, taken as polylines, properly cross. Edges that share an
 * end point are not compared, since they fan out of one place. Each pair counts once.
 */
export function countCrossings(model: LayoutModel): number {
  const routes = [...model.edges.values()].map((e) => e.points).filter((p) => p.length >= 2);
  let count = 0;
  for (let i = 0; i < routes.length; i++) {
    const a = routes[i]!;
    for (let j = i + 1; j < routes.length; j++) {
      const b = routes[j]!;
      const ends = [a[0]!, a[a.length - 1]!];
      if (ends.some((p) => same(p, b[0]!) || same(p, b[b.length - 1]!))) continue;
      let hit = false;
      for (let s = 0; s + 1 < a.length && !hit; s++) {
        for (let t = 0; t + 1 < b.length && !hit; t++)
          hit = cross(a[s]!, a[s + 1]!, b[t]!, b[t + 1]!);
      }
      if (hit) count++;
    }
  }
  return count;
}
