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

/** The ends of a path's line: its first point and its last. */
function lineEnds(d: string): { start: Pt; end: Pt } | undefined {
  const n = numbersIn(d);
  if (n.length < 4) return undefined;
  return { start: [n[0]!, n[1]!], end: [n.at(-2)!, n.at(-1)!] };
}

/** The line's ends in page coordinates. */
const moved = (line: { start: Pt; end: Pt }, at: Open): { start: Pt; end: Pt } => ({
  start: [line.start[0] + at.dx, line.start[1] + at.dy],
  end: [line.end[0] + at.dx, line.end[1] + at.dy],
});

const isMarker = (cls: string): boolean => /(^|\s)marker(\s|$)/.test(cls);

/**
 * A path of absolute M, L, H, V, C, Q, A and Z commands as points, each curve in 40 steps. The
 * path is cut into one polygon per `M`.
 */
function pathLayers(d: string): Pt[][] {
  const layers: Pt[][] = [];
  let at: Pt = [0, 0];
  let current: Pt[] = [];
  for (const [, cmd, args] of d.matchAll(/([MLHVCQAZ])([^MLHVCQAZ]*)/g)) {
    const n = numbersIn(args!);
    if (cmd === 'M') {
      if (current.length > 1) layers.push(current);
      at = [n[0]!, n[1]!];
      current = [at];
    } else if (cmd === 'L') {
      at = [n[0]!, n[1]!];
      current.push(at);
    } else if (cmd === 'H') {
      at = [n[0]!, at[1]];
      current.push(at);
    } else if (cmd === 'V') {
      at = [at[0], n[0]!];
      current.push(at);
    } else if (cmd === 'A') {
      const pts = arc(at, n);
      current.push(...pts);
      at = pts.at(-1)!;
    } else if (cmd === 'C' || cmd === 'Q') {
      const ctrl: Pt[] = [at];
      for (let i = 0; i + 1 < n.length; i += 2) ctrl.push([n[i]!, n[i + 1]!]);
      for (let k = 1; k <= 40; k++) current.push(bezier(ctrl, k / 40));
      at = ctrl.at(-1)!;
    }
  }
  if (current.length > 1) layers.push(current);
  return layers;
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

/** The element `tag` with `attr` as drawn inside `up`: where it is and what it belongs to. */
function openedIn(up: Open | undefined, tag: string, attr: (k: string) => string): Open {
  const cls = attr('class');
  const t = /translate\(([^)]*)\)/.exec(attr('transform'));
  const [tx = 0, ty = 0] = t ? numbersIn(t[1]!) : [];
  const group = tag === 'g';
  return {
    dx: (up?.dx ?? 0) + tx,
    dy: (up?.dy ?? 0) + ty,
    node: (up?.node ?? false) || (group && NODE.test(cls)),
    skip: (up?.skip ?? false) || SKIP.test(tag) || (group && isMarker(cls)),
    edge: up?.edge ?? (group && EDGE_GROUP.test(cls) ? attr('data-id') : undefined),
  };
}

/** What one shape element adds: the line of an edge, or the outlines of a node. */
function readShape(at: Open, tag: string, attr: (k: string) => string, into: DrawnEnds): void {
  if (at.skip || isMarker(attr('class')) || !/^(rect|polygon|circle|ellipse|path)$/.test(tag)) {
    return;
  }
  const isLine = EDGE_PATH.test(attr('class')) || at.edge !== undefined;
  const line = tag === 'path' && isLine ? lineEnds(attr('d')) : undefined;
  const id = at.edge ?? attr('data-id');
  if (line) {
    if (id !== '' && !into.edges.has(id)) into.edges.set(id, moved(line, at));
  } else if (at.node) {
    for (const o of outlinesOf(tag, attr)) {
      into.outlines.push(o.map((p): Pt => [p[0] + at.dx, p[1] + at.dy]));
    }
  }
}

/** Reads the outlines and edge ends of `svg`. */
export function drawnEnds(svg: string): DrawnEnds {
  const found: DrawnEnds = { outlines: [], edges: new Map() };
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

/** Each edge end's distance to the nearest outline, by `<id>@source` and `<id>@target`. */
export function endDistances(svg: string): Map<string, number> {
  const { outlines, edges } = drawnEnds(svg);
  const out = new Map<string, number>();
  for (const [id, { start, end }] of edges) {
    out.set(`${id}@source`, distanceToOutlines(outlines, start));
    out.set(`${id}@target`, distanceToOutlines(outlines, end));
  }
  return out;
}
