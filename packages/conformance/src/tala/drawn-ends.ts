// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// cspell:ignore MLHVCQAZ Casteljau
// What a graph diagram's SVG draws, read for the TALA edge-end check (#1483, D785): the outlines
// of its nodes and groups and the two ends of each edge line, whatever the diagram type. The
// check compares a drawing with TALA to the same diagram with `layered`: an end that is as far
// from the nearest outline as `layered`'s is meets the node as `layered`'s does. It reads
// markup in the shapes the diagrams write: `<g class="node">` and its kin hold a node's shapes;
// a `<g class="edge">` (or `relation`, `relationship`, `transition`) or a `<path class="edge">`
// is an edge, and its first path is the line.
import { against, arc, layerOf } from '../flowchart-drawn.ts';
import type { Pt } from '../flowchart-drawn.ts';

/** A node or group, a frame or a shape: the classes of the `<g>` that holds one. */
const NODE =
  /(^|\s)(node|mindmap-node|architecture-service|architecture-junction|architecture-group|cluster|[\w-]+-cluster)(\s|$)/;
/** The class of a `<g>` that holds one edge. */
const EDGE_GROUP = /(^|\s)(edge|relation|relationship|transition)(\s|$)/;
/** The class of a `<path>` that is one edge's line. */
const EDGE_PATH = /(^|\s)(edge|relationshipLine|flowchart-link)(\s|$)/;
/** Elements whose shapes are not outlines. */
const SKIP = /^(text|tspan|foreignObject|defs|style|title|desc|marker)$/;

export interface DrawnEnds {
  /** Every outline, in page coordinates. */
  readonly outlines: Pt[][];
  /** The origin of each node's `<g>` by its `data-id`, in page coordinates. */
  readonly centres: Map<string, Pt>;
  /** The first point of each arrowhead path of an edge: its tip, by the edge's `data-id`. */
  readonly tips: Map<string, Pt[]>;
  /** Each edge's line ends by its `data-id`. */
  readonly edges: Map<string, { start: Pt; end: Pt }>;
}

const numbersIn = (s: string): number[] => (s.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);

function ellipseLayer(cx: number, cy: number, rx: number, ry: number): Pt[] {
  return Array.from({ length: 64 }, (_, i): Pt => {
    const a = (2 * Math.PI * i) / 64;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
}

interface Open {
  readonly dx: number;
  readonly dy: number;
  /** Inside a node's or group's `<g>`. */
  readonly node: boolean;
  /** Inside text or a marker, whose shapes are not outlines. */
  readonly skip: boolean;
  /** The `data-id` of the edge group this element is in. */
  readonly edge?: string;
}

/** An edge's line: its first point and its last. */
interface Line {
  readonly start: Pt;
  readonly end: Pt;
}

/** The ends of a path's line. */
function lineEnds(d: string): Line | undefined {
  const n = numbersIn(d);
  if (n.length < 4) return undefined;
  return { start: [n[0]!, n[1]!], end: [n.at(-2)!, n.at(-1)!] };
}

/** The line's ends in page coordinates. */
const moved = (line: Line, at: Open): Line => ({
  start: [line.start[0] + at.dx, line.start[1] + at.dy],
  end: [line.end[0] + at.dx, line.end[1] + at.dy],
});

const isMarker = (cls: string): boolean => /(^|\s)marker(\s|$)/.test(cls);

/** Where a path has got to: the point it is at, the polyline it is drawing, the ones it has drawn. */
interface PathState {
  at: Pt;
  current: Pt[];
  readonly layers: Pt[][];
}

/** What each absolute command does with its numbers. Z closes nothing: outlines are closed anyway. */
const COMMANDS: Readonly<Record<string, (n: number[], st: PathState) => void>> = {
  M: (n, st) => {
    finish(st);
    st.at = [n[0]!, n[1]!];
    st.current = [st.at];
  },
  L: (n, st) => lineTo(st, [n[0]!, n[1]!]),
  H: (n, st) => lineTo(st, [n[0]!, st.at[1]]),
  V: (n, st) => lineTo(st, [st.at[0], n[0]!]),
  A: (n, st) => walk(st, arc(st.at, n)),
  C: (n, st) => walk(st, curve(st.at, n)),
  Q: (n, st) => walk(st, curve(st.at, n)),
};

/** Ends the polyline being drawn. */
function finish(st: PathState): void {
  if (st.current.length > 1) st.layers.push(st.current);
}

function lineTo(st: PathState, to: Pt): void {
  walk(st, [to]);
}

/** Adds `points` to the polyline and moves to the last of them. */
function walk(st: PathState, points: readonly Pt[]): void {
  st.current.push(...points);
  st.at = points.at(-1)!;
}

/** A cubic or quadratic curve from `from`, its control points and end in `n`, in 40 steps. */
function curve(from: Pt, n: readonly number[]): Pt[] {
  const ctrl: Pt[] = [from];
  for (let i = 0; i + 1 < n.length; i += 2) ctrl.push([n[i]!, n[i + 1]!]);
  return Array.from({ length: 40 }, (_, k) => bezier(ctrl, (k + 1) / 40));
}

/** A path of absolute M, L, H, V, C, Q, A and Z commands as polylines, one for each `M`. */
function pathLayers(d: string): Pt[][] {
  const st: PathState = { at: [0, 0], current: [], layers: [] };
  for (const [, cmd = '', args = ''] of d.matchAll(/([MLHVCQAZ])([^MLHVCQAZ]*)/g)) {
    COMMANDS[cmd]?.(numbersIn(args), st);
  }
  finish(st);
  return st.layers;
}

/** The point at `u` on the Bezier curve of control points `ctrl` (de Casteljau). */
function bezier(ctrl: readonly Pt[], u: number): Pt {
  let pts = ctrl;
  while (pts.length > 1) {
    pts = pts
      .slice(1)
      .map((q, i): Pt => [(1 - u) * pts[i]![0] + u * q[0], (1 - u) * pts[i]![1] + u * q[1]]);
  }
  return pts[0]!;
}

/** The outlines an element draws in its own coordinates, for the shapes this reader knows. */
function outlinesOf(tag: string, attr: (k: string) => string): Pt[][] {
  if (tag === 'ellipse') {
    const rx = Number(attr('rx'));
    return [ellipseLayer(Number(attr('cx') || 0), Number(attr('cy') || 0), rx, Number(attr('ry')))];
  }
  if (tag === 'path') return pathLayers(attr('d'));
  const layer = layerOf(tag, attr);
  return layer.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])) ? [layer] : [];
}

const ROOT: Open = { dx: 0, dy: 0, node: false, skip: false };

/** The `translate` of a `transform` attribute. */
function translation(transform: string): [number, number] {
  const t = /translate\(([^)]*)\)/.exec(transform);
  const [x = 0, y = 0] = t ? numbersIn(t[1]!) : [];
  return [x, y];
}

/** Whether the element is a node's or group's `<g>`, and whether its shapes are not outlines. */
function kindOf(tag: string, cls: string): { node: boolean; skip: boolean } {
  const group = tag === 'g';
  return { node: group && NODE.test(cls), skip: SKIP.test(tag) || (group && isMarker(cls)) };
}

/** The `data-id` of the edge group an element opens, if it opens one. */
const edgeGroupOf = (tag: string, cls: string, id: string): string | undefined =>
  tag === 'g' && EDGE_GROUP.test(cls) ? id : undefined;

/** The element `tag` with `attr` as drawn inside `up`: where it is and what it belongs to. */
function openedIn(up: Open | undefined, tag: string, attr: (k: string) => string): Open {
  const from = up ?? ROOT;
  const [tx, ty] = translation(attr('transform'));
  const kind = kindOf(tag, attr('class'));
  return {
    dx: from.dx + tx,
    dy: from.dy + ty,
    node: from.node || kind.node,
    skip: from.skip || kind.skip,
    edge: from.edge ?? edgeGroupOf(tag, attr('class'), attr('data-id')),
  };
}

const SHAPES = /^(rect|polygon|circle|ellipse|path)$/;

/** The line an element draws as an edge's, or undefined when it is not an edge's. */
function lineOf(at: Open, tag: string, attr: (k: string) => string): Line | undefined {
  const isLine = EDGE_PATH.test(attr('class')) || at.edge !== undefined;
  return tag === 'path' && isLine ? lineEnds(attr('d')) : undefined;
}

/** What one shape element adds: the line of an edge, or the outlines of a node. */
function readShape(at: Open, tag: string, attr: (k: string) => string, into: DrawnEnds): void {
  if (at.skip || !SHAPES.test(tag)) return;
  if (isMarker(attr('class'))) {
    addTip(into, at, tag, attr);
    return;
  }
  const line = lineOf(at, tag, attr);
  const id = at.edge ?? attr('data-id');
  if (line) addLine(into, id, moved(line, at));
  else if (at.node) addOutlines(into, at, outlinesOf(tag, attr));
}

/** Records the tip of an arrowhead path in an edge group: its first point. */
function addTip(into: DrawnEnds, at: Open, tag: string, attr: (k: string) => string): void {
  const id = at.edge ?? attr('data-id');
  const [x, y] = numbersIn(attr('d'));
  if (tag !== 'path' || id === '' || x === undefined || y === undefined) return;
  into.tips.set(id, [...(into.tips.get(id) ?? []), [x + at.dx, y + at.dy]]);
}

function addLine(into: DrawnEnds, id: string, line: Line): void {
  if (id !== '' && !into.edges.has(id)) into.edges.set(id, line);
}

function addOutlines(into: DrawnEnds, at: Open, layers: readonly Pt[][]): void {
  for (const o of layers) into.outlines.push(o.map((p): Pt => [p[0] + at.dx, p[1] + at.dy]));
}

/** Records where a node's `<g>` sits. */
function noteCentre(at: Open, tag: string, attr: (k: string) => string, into: DrawnEnds): void {
  const id = attr('data-id');
  const first = tag === 'g' && NODE.test(attr('class')) && id !== '' && !into.centres.has(id);
  if (first) into.centres.set(id, [at.dx, at.dy]);
}

/** Reads the outlines and edge ends of `svg`. */
export function drawnEnds(svg: string): DrawnEnds {
  const found: DrawnEnds = { outlines: [], centres: new Map(), tips: new Map(), edges: new Map() };
  const stack: Open[] = [];
  // Attribute values hold no `>`: the writer escapes it.
  for (const m of svg.matchAll(/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g)) {
    const [, closing, tag = '', attrs = '', selfClosing] = m;
    if (closing) {
      stack.pop();
      continue;
    }
    const attr = (k: string): string =>
      new RegExp(`(?:^|\\s)${k}="([^"]*)"`).exec(attrs)?.[1] ?? '';
    const here = openedIn(stack.at(-1), tag, attr);
    noteCentre(here, tag, attr, found);
    readShape(here, tag, attr, found);
    if (!selfClosing) stack.push(here);
  }
  return found;
}

/** How far `p` is from the nearest outline. */
export function distanceToOutlines(outlines: readonly Pt[][], p: Pt): number {
  let best = Infinity;
  for (const o of outlines) best = Math.min(best, against(o, p).dist);
  return best;
}

/** How far an arrowhead's tip may be from the end of its line and still be that line's. */
const TIP_REACH = 12;

/** Where an edge meets its node at `end`: the tip of the arrowhead there, or the line's end. */
function meeting(end: Pt, tips: readonly Pt[] | undefined): Pt {
  let best = end;
  let near = TIP_REACH;
  for (const tip of tips ?? []) {
    const d = Math.hypot(tip[0] - end[0], tip[1] - end[1]);
    if (d < near) [best, near] = [tip, d];
  }
  return best;
}

/**
 * Each edge end's distance to the nearest outline, by `<id>@source` and `<id>@target`: from the
 * tip of the arrowhead at the end, so that a line trimmed for its arrowhead is not read short.
 * `extra` gives outlines of its own for the nodes of the drawing, from where each node sits.
 */
export function endDistances(
  svg: string,
  extra?: (centres: ReadonlyMap<string, Pt>) => Pt[][]
): Map<string, number> {
  const { outlines, centres, tips, edges } = drawnEnds(svg);
  const all = [...outlines, ...(extra?.(centres) ?? [])];
  const out = new Map<string, number>();
  for (const [id, { start, end }] of edges) {
    out.set(`${id}@source`, distanceToOutlines(all, meeting(start, tips.get(id))));
    out.set(`${id}@target`, distanceToOutlines(all, meeting(end, tips.get(id))));
  }
  return out;
}
