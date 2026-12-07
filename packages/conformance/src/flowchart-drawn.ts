// cspell:ignore MLQA MLQAZ
// What a flowchart's SVG draws: each node's outlines and each edge's line ends and arrowhead
// tip, read from the markup `createMermaid().render()` writes. The checks that edge ends lie on
// the outline a node draws use it (`flowchart-shape-ends.spec.ts`, and `tala/mermaid.spec.ts`
// for `layout: tala`, where TALA can grow a node's box, #1480).
import { readFileSync } from 'node:fs';
import { createTheme, DEFAULT_THEME, isThemeName, loadTheme } from '@mermaid-js/core/theme';

export type Pt = readonly [number, number];

const num = (s: string): number[] => s.trim().split(/[ ,]+/).map(Number);

/** The points of an SVG arc (no rotation) from `from`, in 40 steps. */
export function arc(from: Pt, [rx0, ry0, , large, sweep, x, y]: number[]): Pt[] {
  const [hx, hy] = [(from[0] - x!) / 2, (from[1] - y!) / 2];
  const grow = Math.sqrt(Math.max(1, (hx / rx0!) ** 2 + (hy / ry0!) ** 2));
  const [rx, ry] = [rx0! * grow, ry0! * grow];
  const den = rx * rx * hy * hy + ry * ry * hx * hx;
  const k =
    (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / (den || 1)));
  const [cx, cy] = [(k * rx * hy) / ry, (-k * ry * hx) / rx];
  const a0 = Math.atan2((hy - cy) / ry, (hx - cx) / rx);
  let da = Math.atan2((-hy - cy) / ry, (-hx - cx) / rx) - a0;
  if (sweep && da < 0) da += 2 * Math.PI;
  if (!sweep && da > 0) da -= 2 * Math.PI;
  const [mx, my] = [(from[0] + x!) / 2, (from[1] + y!) / 2];
  return Array.from({ length: 40 }, (_, i): Pt => {
    const a = a0 + (da * (i + 1)) / 40;
    return [mx + cx + rx * Math.cos(a), my + cy + ry * Math.sin(a)];
  });
}

/** A path of M, L, Q, A and Z commands as points, each curve in 40 steps. */
export function flatten(d: string): Pt[] {
  const out: Pt[] = [];
  for (const [, cmd, args] of d.matchAll(/([MLQA])([^MLQAZ]*)/g)) {
    const n = num(args!);
    const last = out.at(-1)!;
    if (cmd === 'Q') {
      for (let k = 1; k <= 40; k++) {
        const u = k / 40;
        const b = (i: number): number =>
          (1 - u) ** 2 * last[i]! + 2 * (1 - u) * u * n[i]! + u ** 2 * n[i + 2]!;
        out.push([b(0), b(1)]);
      }
    } else if (cmd === 'A') out.push(...arc(last, n));
    else out.push([n[0]!, n[1]!]);
  }
  return out;
}

/** A rounded rectangle's outline: each corner's quarter arc, clockwise from the top left. */
function rectLayer(x: number, y: number, w: number, h: number, rx: number): Pt[] {
  const r = Math.min(rx, w / 2, h / 2);
  const corners: [number, number, number][] = [
    [x + r, y + r, Math.PI],
    [x + w - r, y + r, -Math.PI / 2],
    [x + w - r, y + h - r, 0],
    [x + r, y + h - r, Math.PI / 2],
  ];
  return corners.flatMap(([cx, cy, a]) =>
    Array.from({ length: 11 }, (_, i): Pt => {
      const b = a + (i * Math.PI) / 20;
      return [cx + r * Math.cos(b), cy + r * Math.sin(b)];
    })
  );
}

const circleLayer = (cx: number, cy: number, r: number): Pt[] =>
  Array.from(
    { length: 80 },
    (_, i): Pt => [cx + r * Math.cos((i * Math.PI) / 40), cy + r * Math.sin((i * Math.PI) / 40)]
  );

/** One outline of a node's markup, in the node's own coordinates. */
export function layerOf(tag: string, attr: (k: string) => string): Pt[] {
  if (tag === 'polygon') {
    const n = num(attr('points'));
    return Array.from({ length: n.length / 2 }, (_, i): Pt => [n[2 * i]!, n[2 * i + 1]!]);
  }
  if (tag === 'rect') {
    const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => Number(attr(k)));
    return rectLayer(x!, y!, w!, h!, Number(attr('rx') || 0));
  }
  if (tag === 'circle') {
    const [cx, cy, r] = ['cx', 'cy', 'r'].map((k) => Number(attr(k) || 0));
    return circleLayer(cx!, cy!, r!);
  }
  return flatten(attr('d'));
}

/** The outlines in a node's markup before its label, in the node's own coordinates. */
export function layersOf(markup: string): Pt[][] {
  const shift: Pt[] = [[0, 0]];
  const layers: Pt[][] = [];
  for (const m of markup.matchAll(/<(\/?)(g|polygon|rect|path|circle)\b([^>]*)>/g)) {
    const [, closing, tag, attrs] = m;
    const [dx, dy] = shift.at(-1)!;
    const attr = (k: string): string => new RegExp(`\\b${k}="([^"]*)"`).exec(attrs!)?.[1] ?? '';
    if (tag === 'g') {
      const t = /translate\(([^)]*)\)/.exec(attr('transform'));
      if (closing) shift.pop();
      else shift.push(t ? [dx + num(t[1]!)[0]!, dy + num(t[1]!)[1]!] : [dx, dy]);
    } else if (!closing) {
      layers.push(layerOf(tag!, attr).map((p): Pt => [p[0] + dx, p[1] + dy]));
    }
  }
  return layers;
}

/** The distance from `p` to the polygon's edge, and whether `p` is inside it. */
export function against(poly: Pt[], p: Pt): { dist: number; inside: boolean } {
  let dist = Infinity;
  let inside = false;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
    const k = Math.max(
      0,
      Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (ex * ex + ey * ey || 1))
    );
    dist = Math.min(dist, Math.hypot(p[0] - a[0] - k * ex, p[1] - a[1] - k * ey));
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < a[0] + ((p[1] - a[1]) / (b[1] - a[1])) * ex)
      inside = !inside;
  }
  return { dist, inside };
}

/** How far `p` is from the outer outline of the layers: from one, and not inside another. */
export function offOutline(layers: Pt[][], p: Pt): number {
  const hits = layers.map((l) => against(l, p));
  const onOne = Math.min(...hits.map((h) => h.dist));
  const buried = Math.max(0, ...hits.map((h) => (h.inside ? h.dist : 0)));
  return Math.max(onOne, buried);
}

export interface Drawn {
  readonly nodes: Map<string, { at: Pt; layers: Pt[][] }>;
  /** `tip` is the arrowhead at the line's end, `startTip` the one at its start. */
  readonly edges: { from: string; to: string; start: Pt; end: Pt; tip?: Pt; startTip?: Pt }[];
}

const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** A flowchart's nodes (position, outlines) and edges (line ends, arrowhead tip), as drawn. */
export function drawnOf(svg: string): Drawn {
  const nodes: Drawn['nodes'] = new Map();
  for (const n of svg.matchAll(
    /<g class="node [^"]*" data-id="([^"]+)"[^>]*transform="translate\(([^)]*)\)">([\s\S]*?)(?=<text|<g class="node |<\/g><\/g>)/g
  )) {
    const [x, y] = num(n[2]!);
    nodes.set(n[1]!, { at: [x!, y!], layers: layersOf(n[3]!) });
  }
  const edges: Drawn['edges'] = [];
  for (const e of svg.matchAll(
    /<g class="edge [^"]*" data-id="[^"]*" data-ast="e:([^&"]+)&gt;([^"]+)">(.*?)<\/g>/g
  )) {
    const line = flatten(/<path d="([^"]*)"/.exec(e[3]!)![1]!);
    const [start, end] = [line[0]!, line.at(-1)!];
    // Each head: its tip (the path's first point) and the middle of its other points, its base.
    // Only arrowheads (one closed triangle); a cross or a circle head sits on the line's end, so
    // the reader measures from there.
    const heads = [...e[3]!.matchAll(/class="marker" d="M([^"M]*Z)"/g)].map((m) => {
      const n = m[1]!
        .split(/[LZ]/)
        .filter((x) => x.trim() !== '')
        .map(num);
      const rest = n.slice(1);
      const base: Pt = rest.length
        ? [
            rest.reduce((sum, q) => sum + q[0]!, 0) / rest.length,
            rest.reduce((sum, q) => sum + q[1]!, 0) / rest.length,
          ]
        : [n[0]![0]!, n[0]![1]!];
      return { tip: [n[0]![0]!, n[0]![1]!] as Pt, base };
    });
    // A head belongs to the end of the line its base sits at (a self-loop's ends are close).
    const atEnd = heads.find((h) => dist(h.base, end) <= dist(h.base, start))?.tip;
    const atStart = heads.find((h) => h.tip !== atEnd)?.tip;
    edges.push({ from: e[1]!, to: e[2]!, start, end, tip: atEnd, startTip: atStart });
  }
  return { nodes, edges };
}

/** The gap the theme named in `text` keeps between an arrowhead and the outline. */
export async function arrowheadGapOf(text: string): Promise<number> {
  const named = /\btheme:\s*["']?(\w+)/.exec(text)?.[1];
  const theme = named && isThemeName(named) ? named : DEFAULT_THEME;
  return createTheme(await loadTheme(theme)).number('arrowheadGap');
}

/** {@link arrowheadGapOf} the fixture at `path`. */
export const gapOf = (path: string): Promise<number> => arrowheadGapOf(readFileSync(path, 'utf8'));

/**
 * Where an edge meets its source (`atSource`) or its target: the arrowhead's tip there, `gap` on
 * along the line's last stretch, or the line's end where it has no head.
 */
export function endAt(e: Drawn['edges'][number], gap: number, atSource: boolean): Pt {
  const [line, tip] = atSource ? [e.start, e.startTip] : [e.end, e.tip];
  if (!tip) return line;
  const [dx, dy] = [tip[0] - line[0], tip[1] - line[1]];
  const len = Math.hypot(dx, dy);
  return [tip[0] + (gap * dx) / len, tip[1] + (gap * dy) / len];
}

/**
 * How far the end of `e` at its source (`atSource`) or target lies from the outline that node
 * draws; undefined for an end at a group.
 */
export function endOffOutline(
  drawn: Drawn,
  e: Drawn['edges'][number],
  gap: number,
  atSource: boolean
): number | undefined {
  const node = drawn.nodes.get(atSource ? e.from : e.to);
  if (!node) return undefined;
  const p = endAt(e, gap, atSource);
  return offOutline(node.layers, [p[0] - node.at[0], p[1] - node.at[1]]);
}
