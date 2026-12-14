import { boxOwnership } from '@mermaid-js/shared/ascii/styles';
import { ownLabel } from './labels.ts';
import type { TextRenderContext } from '@mermaid-js/core';
// Draws the block text grid (D449): composite frames outermost first with their label on the
// top border (`┌─ Group ─┐`), leaf boxes in their shape's text form, block arrows as boxes with
// an arrowhead on each pointing side, then the edges as stepped lines (`route.ts`) with tees
// where they leave a box and their arrowheads, circles or crosses next to it, and last the edge
// labels, on their own line where it runs straight and has room, else on free cells beside it,
// never on a frame or a box (pitfall 20). Lines and tees are the shared text kit's
// (`drawLineCells`, `tee`), over core's glyphs (pitfall 21).
import {
  Canvas,
  cellWidth,
  drawBox,
  drawText,
  DOWN,
  LEFT,
  RIGHT,
  sideOf,
  UP,
  type BoxOptions,
  type CellRect,
  type Dir,
  type GlyphSet,
} from '@mermaid-js/core/ascii';
import { boxForm, drawLineCells, tee, trimmed } from '@mermaid-js/shared/ascii';
import type { AstId } from '@mermaid-js/core/parser-kit';
import type { InlineSpans, MeasuredLabel } from '@mermaid-js/core/text';
import type { BlockLabelContext } from '../labels.ts';
import type { BlockArrowType, BlockModel, BlockType } from '../model.ts';
import type { ArrowSide } from '../shapes/block-arrow.ts';
import {
  type GridOptions,
  blockTextGrid,
  cut,
  textLabel,
  type BlockText,
  type TextBox,
} from './grid.ts';
import { BLOCK_TEXT_METRICS, type TextSpacing } from './metrics.ts';
import type { Point } from '../shapes/outline.ts';
import { Board, route, Use, type EndSpec, type Route, type UseOf } from './route.ts';

/** The flowchart shape whose text form each block type takes, for those that have one (D82). */
const TEXT_SHAPE: Partial<Record<BlockType, string>> = {
  na: 'rect',
  square: 'rect',
  round: 'rounded',
  circle: 'circle',
  stadium: 'stadium',
  diamond: 'diam',
  hexagon: 'hex',
  subroutine: 'fr-rect',
  cylinder: 'cyl',
};

/** The text form of a block type, or undefined when it has none. */
const textForm = (type: BlockType, g: GlyphSet): BoxOptions | undefined => {
  const shape = TEXT_SHAPE[type];
  return shape === undefined ? undefined : boxForm(shape, g);
};

/** Whether `type` has a text form of its own; the others are plain boxes (`ASCII_SHAPE`). */
export const hasTextForm = (type: BlockType): boolean =>
  type === 'block_arrow' || type === 'composite' || TEXT_SHAPE[type] !== undefined;

/** The direction of each side a block arrow points to. */
const SIDE_DIR: Readonly<Record<ArrowSide, Dir>> = { up: UP, right: RIGHT, down: DOWN, left: LEFT };

/** The box side of each direction (`Dir`: up, right, down, left). */
const MARK_SIDE = ['top', 'right', 'bottom', 'left'] as const;

/** The sides a self-loop is tried on, in order: two sides next to each other, then one. */
const LOOP_SIDES: readonly (readonly [Dir, Dir])[] = [
  [UP, RIGHT],
  [RIGHT, DOWN],
  [DOWN, LEFT],
  [LEFT, UP],
  [UP, DOWN],
  [RIGHT, LEFT],
  [UP, UP],
  [DOWN, DOWN],
  [LEFT, LEFT],
  [RIGHT, RIGHT],
];

function formOf(box: TextBox, g: GlyphSet): BoxOptions {
  if (box.type === 'block_arrow') {
    const marks: NonNullable<BoxOptions['marks']> = {};
    for (const side of box.directions ?? []) {
      const d = SIDE_DIR[side];
      marks[MARK_SIDE[d]] = sideOf(g.head, d);
    }
    return { marks };
  }
  return textForm(box.type, g) ?? {};
}

/** The cells of `r`'s side marks (where no line may leave the box). */
function markCells(r: CellRect, o: BoxOptions): Point[] {
  const midX = r.x + Math.floor((r.width - 1) / 2);
  const midY = r.y + Math.floor((r.height - 1) / 2);
  const m = o.marks ?? {};
  const out: Point[] = [];
  if (m.top) out.push({ x: midX, y: r.y });
  if (m.bottom) out.push({ x: midX, y: r.y + r.height - 1 });
  if (m.left) out.push({ x: r.x, y: midY });
  if (m.right) out.push({ x: r.x + r.width - 1, y: midY });
  return out;
}

const shift = (r: CellRect, by: number): CellRect => ({ ...r, x: r.x + by, y: r.y + by });

/** Where a frame's title sits on its top border, with the blank either side. */
function titleOf(r: CellRect, title: string): { x: number; width: number } | undefined {
  const w = cellWidth(title);
  if (w === 0) return undefined;
  return { x: r.x + Math.floor((r.width - w) / 2), width: w };
}

export interface BlockDrawOptions {
  readonly styleOf?: GridOptions['styleOf'];
  readonly styleCells?: TextRenderContext['styleCells'];
  readonly glyphs: GlyphSet;
  readonly spacing: TextSpacing;
  readonly maxWidth?: number;
  readonly inline?: InlineSpans;
  /** The render the labels are read for: its config, and where the label warning goes. */
  readonly labels?: BlockLabelContext;
}

export interface BlockDrawing {
  readonly text: string;
  /** The grid as drawn, in the text's cells before the margin is trimmed. */
  readonly grid: BlockText;
  /** Each drawn edge's route, by AST id, in grid cells (as `grid`'s boxes). */
  readonly routes: ReadonlyMap<AstId, Route>;
  /** Where grid cell (0, 0) is in `text`: the text's column and line (either may be negative). */
  readonly origin: Point;
  /** Edges no route was found for (`ASCII_ROUTE`). */
  readonly forced: readonly AstId[];
}

function ancestors(boxes: readonly TextBox[], i: number): Set<number> {
  const out = new Set<number>();
  for (let p = boxes[i]!.parent; p !== undefined; p = boxes[p]!.parent) out.add(p);
  return out;
}

function markerOf(type: BlockArrowType, into: Dir, g: GlyphSet): string | undefined {
  if (type === 'arrow_point') return sideOf(g.head, into);
  if (type === 'arrow_circle') return g.circle;
  if (type === 'arrow_cross') return g.cross;
  return undefined;
}

/** What every drawing step shares: the glyphs, the canvas, the router's board, the boxes. */
interface Scene {
  readonly glyphs: GlyphSet;
  readonly canvas: Canvas;
  readonly board: Board;
  readonly grid: BlockText;
  /** The boxes' rectangles on the board (the grid's, shifted by the margin around it). */
  readonly rects: readonly CellRect[];
  /** Per box, the border cells no line may meet: a block arrow's heads, a frame's title. */
  readonly marks: readonly Set<number>[];
}

/** A routed edge: the model's edge, its index among the model's edges, its route. */
interface Routed {
  readonly edge: BlockModel['edges'][number];
  readonly index: number;
  readonly route: Route;
}

/** A frame, its title on the top border with a blank either side. */
function drawFrame(sc: Scene, box: TextBox, i: number): void {
  const r = sc.rects[i]!;
  boxOwnership(sc.canvas, box.style, r);
  drawBox(sc.canvas, sc.glyphs, r);
  const label = box.lines[0] ?? '';
  const title = titleOf(r, label);
  sc.board.frame(r, title ? { x: title.x - 1, width: title.width + 2 } : undefined);
  if (!title) return;
  // No line meets a frame at its title.
  for (let x = title.x - 1; x <= title.x + title.width; x++) sc.marks[i]!.add(sc.board.at(x, r.y));
  sc.canvas.set(title.x - 1, r.y, ' ');
  drawText(sc.canvas, title.x, r.y, label);
  ownLabel(sc.canvas, { x: title.x, y: r.y, width: title.width }, box.runs, box.style);
  sc.canvas.set(title.x + title.width, r.y, ' ');
}

/** A leaf box in its shape's text form, its label centred. */
function drawLeaf(sc: Scene, box: TextBox, i: number) {
  const r = sc.rects[i]!;
  const form = formOf(box, sc.glyphs);
  boxOwnership(sc.canvas, box.style, r);
  drawBox(sc.canvas, sc.glyphs, r, form);
  sc.board.wall(r);
  // A line may leave a diamond or a hexagon at a side mark, the tee replacing it (as
  // flowchart's), never a block arrow at its arrowhead.
  if (box.type === 'block_arrow')
    for (const p of markCells(r, form)) sc.marks[i]!.add(sc.board.at(p.x, p.y));
  const inner = r.width - 2;
  const top = r.y + 1 + Math.floor((r.height - 2 - box.lines.length) / 2);
  box.lines.forEach((line, k) => {
    const width = cellWidth(line);
    const x = r.x + 1 + Math.floor((inner - width) / 2);
    drawText(sc.canvas, x, top + k, line);
    if (sc.canvas.ownership)
      ownLabel(sc.canvas, { x, y: top + k, width }, box.runs?.slice(k, k + 1), box.style);
  });
}

/** Routes every edge whose ends are drawn, in model order. */
function routeEdges(sc: Scene, model: BlockModel): { routed: Routed[]; forced: AstId[] } {
  const index = new Map(sc.grid.boxes.map((b, i) => [b.id, i]));
  const forced: AstId[] = [];
  const routed: Routed[] = [];
  model.edges.forEach((e, k) => {
    const s = index.get(e.start);
    const t = index.get(e.end);
    if (s === undefined || t === undefined) return;
    const loop = s === t;
    const end = (i: number, other: number, sides?: readonly Dir[]): EndSpec => ({
      rect: sc.rects[i]!,
      inside: !loop && ancestors(sc.grid.boxes, other).has(i),
      marks: sc.marks[i]!,
      ...(sides ? { sides } : {}),
    });
    // A self-loop leaves one side and comes back into the next one round, top and right first.
    const tries: [EndSpec, EndSpec][] = loop
      ? LOOP_SIDES.map(([a, b]) => [end(s, t, [a]), end(t, s, [b])])
      : [[end(s, t), end(t, s)]];
    const r = route(sc.board, k, tries);
    if (r.forced) forced.push(e.ast);
    if (r.cells.length > 0) routed.push({ edge: e, index: k, route: r });
  });
  return { routed, forced };
}

/** One edge's line, its tees and its end markers. */
function drawLine(sc: Scene, { edge: e, route: r }: Routed): void {
  const { canvas, glyphs } = sc;
  const weight = e.thickness === 'thick' ? 2 : 1;
  const dotted = e.pattern === 'dotted' ? glyphs.dotted : undefined;
  drawLineCells(canvas, glyphs, r.cells, r.startInto, r.endInto, { dotted, weight });
  // A tee where the line meets a border, unless a marker sits at that end.
  const merge = glyphs.name === 'unicode';
  const last = r.cells.length - 1;
  const first = r.cells[0]!;
  const end = r.cells[last]!;
  const startMark = markerOf(e.arrowTypeStart, r.startInto, glyphs);
  const endMark = markerOf(e.arrowTypeEnd, r.endInto, glyphs);
  if (startMark && last > 0) canvas.set(first.x, first.y, startMark);
  else tee(canvas, glyphs.tee, merge, { cell: first, into: r.startInto }, weight);
  if (endMark) canvas.set(end.x, end.y, endMark);
  else tee(canvas, glyphs.tee, merge, { cell: end, into: r.endInto }, weight);
}

/** A candidate place for a label: its first cell and how far it is from the line's middle. */
interface Spot {
  readonly x: number;
  readonly y: number;
  readonly d: number;
}

/**
 * Edge labels, after every line: on the line where it runs straight with room, else on free
 * cells beside it, never on a frame, a box, another line or another label (pitfall 20).
 */
class Labels {
  private readonly labelled: Uint8Array;

  constructor(private readonly sc: Scene) {
    this.labelled = new Uint8Array(sc.board.width * sc.board.height);
  }

  /** A cell nothing is drawn on or reserved for. */
  private free(x: number, y: number): boolean {
    const { board, canvas } = this.sc;
    if (!board.inside(x, y)) return x >= 0 && y >= 0 && canvas.get(x, y) === ' ';
    const i = board.at(x, y);
    return board.empty(i) && this.labelled[i] === 0 && canvas.get(x, y) === ' ';
  }

  /** A cell of edge `k`'s own straight run (`use`), not under a label. */
  private own(x: number, y: number, k: number, use: UseOf): boolean {
    const { board } = this.sc;
    if (!board.inside(x, y)) return false;
    const i = board.at(x, y);
    return board.runOf(i, k, use) && this.labelled[i] === 0;
  }

  /** Whether `width` cells from `x` on row `y`, and a blank either side, are free but `skip`. */
  private fits(x: number, y: number, width: number, skip?: number): boolean {
    for (let j = x - 1; j <= x + width; j++) if (j !== skip && !this.free(j, y)) return false;
    return true;
  }

  /** On a straight run across: the text and a blank either side over the line. */
  private across(r: Route, k: number, width: number, mid: number, offer: (s: Spot) => void) {
    const cells = r.cells;
    for (let i = 1; i < cells.length - 1; ) {
      const c = cells[i]!;
      let j = i;
      while (j < cells.length - 1 && cells[j]!.y === c.y && this.own(cells[j]!.x, c.y, k, Use.H))
        j++;
      const n = j - i;
      if (n >= width + 2) {
        const left = Math.min(c.x, cells[j - 1]!.x);
        offer({
          x: left + 1 + Math.floor((n - width - 2) / 2),
          y: c.y,
          d: Math.abs((i + j - 1) / 2 - mid),
        });
      }
      i = Math.max(j, i + 1);
    }
  }

  /** Across a straight run down: the text over the line, on free cells either side. */
  private down(r: Route, k: number, width: number, mid: number, offer: (s: Spot) => void) {
    for (let i = 1; i < r.cells.length - 1; i++) {
      const c = r.cells[i]!;
      if (!this.own(c.x, c.y, k, Use.V)) continue;
      const x = c.x - Math.floor((width - 1) / 2);
      if (this.fits(x, c.y, width, c.x)) offer({ x, y: c.y, d: Math.abs(i - mid) + 0.5 });
    }
  }

  /** Beside the line: the nearest free run of cells to its middle. */
  private beside(m: Point, width: number, offer: (s: Spot) => void): void {
    const R = BLOCK_TEXT_METRICS.labelReach;
    for (let y = m.y - R; y <= m.y + R; y++)
      for (let x = m.x - R - width; x <= m.x + R; x++)
        if (this.fits(x, y, width))
          offer({ x, y, d: 1000 + Math.abs(y - m.y) + Math.abs(x + width / 2 - m.x) });
  }

  place({ index: k, route: r }: Routed, text: string, runs?: MeasuredLabel['lines']): void {
    const width = cellWidth(text);
    if (width === 0) return;
    const mid = (r.cells.length - 1) / 2;
    let best: Spot | undefined;
    const offer = (s: Spot): void => {
      if (!best || s.d < best.d) best = s;
    };
    this.across(r, k, width, mid, offer);
    this.down(r, k, width, mid, offer);
    const m = r.cells[Math.floor(mid)]!;
    if (!best) this.beside(m, width, offer);
    // Nothing near: past the drawing's right edge, on the line's middle row.
    const at = best ?? { x: Math.max(this.sc.canvas.columns, this.sc.board.width) + 1, y: m.y };
    const { canvas, board } = this.sc;
    for (let j = at.x - 1; j <= at.x + width; j++) {
      canvas.set(j, at.y, ' ');
      if (board.inside(j, at.y)) this.labelled[board.at(j, at.y)] = 1;
    }
    drawText(canvas, at.x, at.y, text);
    ownLabel(canvas, { ...at, width }, runs);
  }
}

/**
 * The blank cells around the drawing that lines may go round it in: `around`, and `perEdge`
 * more per lane, a lane per edge up to `edges` lanes or the edges' square root, whichever is
 * more (each line round the outside takes a lane; a lane for every edge would make the board,
 * and each search that spans it, grow with the square of the edges).
 */
function margin(edges: number): number {
  const M = BLOCK_TEXT_METRICS;
  return M.around + M.perEdge * Math.min(edges, Math.max(M.edges, Math.ceil(Math.sqrt(edges))));
}

/** Draws `model` on the text grid. */
export function drawBlock(model: BlockModel, options: BlockDrawOptions): BlockDrawing {
  const { glyphs, spacing } = options;
  const mark = glyphs.name === 'unicode' ? '…' : '~';
  const grid = blockTextGrid(model, {
    spacing,
    mark,
    styleOf: options.styleOf,
    ...(options.maxWidth !== undefined ? { maxWidth: options.maxWidth } : {}),
    ...(options.inline ? { inline: options.inline } : {}),
    ...(options.labels ? { labels: options.labels } : {}),
  });
  const M = BLOCK_TEXT_METRICS;
  const A = margin(model.edges.length);
  const sc: Scene = {
    glyphs,
    canvas: new Canvas(0, 0, options.styleCells),
    board: new Board(grid.width + 2 * A, grid.height + 2 * A),
    grid,
    rects: grid.boxes.map((b) => shift(b.rect, A)),
    marks: grid.boxes.map(() => new Set<number>()),
  };
  // Pre-order: each frame before what is inside it.
  grid.boxes.forEach((box, i) => (box.frame ? drawFrame(sc, box, i) : drawLeaf(sc, box, i)));
  const { routed, forced } = routeEdges(sc, model);
  if (sc.canvas.ownership) sc.canvas.ownership.owner = { role: 'connector' };
  for (const edge of routed) drawLine(sc, edge);
  const labels = new Labels(sc);
  for (const edge of routed) {
    if (edge.edge.label === '') continue;
    const label = textLabel(edge.edge, options);
    labels.place(edge, cut(label.lines.join(' '), M.labelCap, mark, true), label.runs);
  }

  const { text, top, left } = trimmed(sc.canvas);
  sc.canvas.ownership?.finish(left, top, []);
  const back = (p: Point): Point => ({ x: p.x - A, y: p.y - A });
  const routes = new Map<AstId, Route>(
    routed.map(({ edge, route: r }) => [edge.ast, { ...r, cells: r.cells.map(back) }])
  );
  return { text, grid, routes, origin: { x: A - left, y: A - top }, forced };
}
