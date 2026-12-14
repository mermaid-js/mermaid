import type { TextRenderContext } from '@mermaid-js/core';
// Draws a usecase diagram laid out in cells onto the text grid (D478, DESIGN §6.3): boundary
// frames with the title on the top border, relationship and note lines (include, extend and note
// lines dotted), their labels, then the nodes: actors as a three-line figure with the labels
// under it, use cases as boxes whose label rows read `( label )` (`[ label ]` for rect), the
// oval's corners rounded, notes as boxes and JSON tables as
// key/value boxes; then each end's marker (a generalization's `▷`, `|>` in the `ascii`
// charset), tees where a line leaves a box, and the front-matter title on the first line.
import {
  armOf,
  Canvas,
  DOWN,
  drawBox,
  drawText,
  DX,
  DY,
  glyphFor,
  INTO,
  LEFT,
  RIGHT,
  sideOf,
  UP,
  type CellRect,
  type Dir,
  type GlyphSet,
  type Sides,
} from '@mermaid-js/core/ascii';
import type { LayoutModel, Point, Side } from '@mermaid-js/core/layout';
import type {
  ActorView,
  JsonTableView,
  MarkerType,
  UsecaseEdgeView,
  UsecaseNodeView,
  UsecasePrepared,
  UseCaseView,
} from '../layout/prepare.ts';
import {
  cellRect,
  cellsOf,
  drawLineCells,
  groupTitleRect,
  drawRule,
  finish,
  tee,
  writeLabel as plainLabel,
} from '@mermaid-js/shared/ascii';
import type { MarkdownWarningContext } from '@mermaid-js/core/text/markdown-warning';

import type { CheckedStyle } from '@mermaid-js/core/svg';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import { boxOwnership, labelOwnership, ownerFor } from '@mermaid-js/shared/ascii/styles';

function writeLabel(
  canvas: Canvas,
  label: MeasuredLabel,
  x: number,
  y: number,
  width: number,
  bullet?: string
): void {
  plainLabel(canvas, label, x, y, width, bullet);
  if (canvas instanceof Shifted && canvas.ownership)
    labelOwnership(canvas, label, x + canvas.dx, y + canvas.dy, width, { style: canvas.checked });
}

/** The actor's figure (D478), the same in both charsets. */
const FIGURE = [' O ', '/|\\', '/ \\'] as const;

/** What usecase draws differently in each charset (D478), beside core's glyph set. */
interface UsecaseGlyphs {
  /**
   * A generalization's head, by the direction it points: the hollow triangle, or core's
   * arrowhead with a bar before it, across the line (`|>`), in the stroke the line runs in.
   */
  readonly triangle?: Sides;
  /** A Markdown list's bullet as written; undefined keeps the label's own. */
  readonly bullet?: string;
}

const USECASE_GLYPHS: Readonly<Record<GlyphSet['name'], UsecaseGlyphs>> = {
  unicode: { triangle: { up: '△', down: '▽', left: '◁', right: '▷' } },
  ascii: { bullet: '-' },
};

interface End {
  /** The layout node the line ends at. */
  node: string;
  /** The end cell, next to the node. */
  cell: Point;
  /** The cell before it on the line, unless that is the other end's. */
  before?: Point;
  /** Direction from the end cell into its node. */
  into: Dir;
  marker: MarkerType;
  owner?: NonNullable<Canvas['ownership']>['owner'];
  dotted: boolean;
}

function drawLine(
  canvas: Canvas,
  glyphs: GlyphSet,
  e: UsecaseEdgeView,
  route: readonly Point[],
  ports: { source: Side; target: Side },
  ends: End[]
): void {
  const cells = cellsOf(route);
  if (cells.length === 0) return;
  const dotted = e.dotted ? glyphs.dotted : undefined;
  const last = cells.length - 1;
  const into = { source: INTO[ports.source], target: INTO[ports.target] };
  drawLineCells(canvas, glyphs, cells, into.source, into.target, { dotted });
  // The cell before the end, where a two-cell head (`|>`) puts its bar: not the other end's.
  const end = (i: number, step: number, d: Dir, node: string, marker: MarkerType): End => {
    const b = cells[i + 2 * step] ? cells[i + step] : undefined;
    const cell = cells[i]!;
    return {
      node,
      cell,
      into: d,
      marker,
      ...(canvas.ownership && { owner: canvas.ownership.owner }),
      dotted: e.dotted,
      ...(b ? { before: b } : {}),
    };
  };
  ends.push(end(0, 1, into.source, e.source, e.markers.start));
  ends.push(end(last, -1, into.target, e.target, e.markers.end));
}

/** The glyph an end's marker puts in its cell, if any. */
function markerGlyph(glyphs: GlyphSet, end: End): string | undefined {
  switch (end.marker) {
    case 'point':
      return sideOf(glyphs.head, end.into);
    case 'circle':
      return glyphs.circle;
    case 'cross':
      return glyphs.cross;
    case 'extension':
      return sideOf(USECASE_GLYPHS[glyphs.name].triangle ?? glyphs.head, end.into);
    case 'none':
      return undefined;
  }
}

/**
 * An end's marker. In the `ascii` charset a generalization is `|>` (`<|`; `-` over `v`, `^`
 * over `-` across a vertical line): the bar goes in the cell before the head, where the line
 * runs straight into it.
 */
function drawMarker(canvas: Canvas, glyphs: GlyphSet, end: End): void {
  const head = markerGlyph(glyphs, end);
  if (!head) return;
  canvas.set(end.cell.x, end.cell.y, head);
  const b = end.before;
  if (end.marker !== 'extension' || USECASE_GLYPHS[glyphs.name].triangle || !b) return;
  if (b.x + DX[end.into] !== end.cell.x || b.y + DY[end.into] !== end.cell.y) return;
  // Across the line: a bar of the stroke that runs the other way.
  canvas.set(b.x, b.y, end.into === LEFT || end.into === RIGHT ? glyphs.solid.v : glyphs.solid.h);
}

/**
 * The border glyph where a line leaves a box: a tee with its stem towards the line. A use case's
 * `(` or `)` (`[`, `]`) stays: the line ends next to it.
 */
function leave(canvas: Canvas, glyphs: GlyphSet, end: End): void {
  const was = canvas.get(end.cell.x + DX[end.into], end.cell.y + DY[end.into]);
  if (!'()[]'.includes(was)) tee(canvas, glyphs.tee, glyphs.name === 'unicode', end);
}

/**
 * An end beside an actor, across: an actor has no border, and its box is as wide as its widest
 * label, so the line runs on through the blank cells of its row up to the figure or the label it
 * meets, and the end (its marker) moves there. A row with nothing drawn in the box keeps the end.
 */
function runOnToActor(canvas: Canvas, glyphs: GlyphSet, end: End, r: CellRect): End {
  if (end.into !== LEFT && end.into !== RIGHT) return end;
  const { y } = end.cell;
  let blank = true;
  for (let x = r.x; x < r.x + r.width && blank; x++) blank = canvas.get(x, y) === ' ';
  if (blank) return end;
  const dx = DX[end.into];
  const glyph = end.dotted ? glyphs.dotted.h : glyphs.solid.h;
  let cell = end.cell;
  let before = end.before;
  while (canvas.get(cell.x + dx, y) === ' ') {
    before = cell;
    cell = { x: cell.x + dx, y };
    canvas.set(cell.x, y, glyph);
  }
  return { ...end, cell, ...(before ? { before } : {}) };
}

/** Where a node's measured block starts in its laid-out box (D140: a grown box keeps it centred). */
const offsetIn = (r: CellRect, v: UsecaseNodeView): Point => ({
  x: r.x + Math.floor((r.width - v.width) / 2),
  y: r.y + Math.floor((r.height - v.height) / 2),
});

/** The figure, then the stereotype and the name under it, each centred on the box. */
function drawActor(canvas: Canvas, glyphs: GlyphSet, v: ActorView, r: CellRect): void {
  const at = offsetIn(r, v);
  // Rounded as the engine rounds a lone end on the box's middle.
  const figure = r.x + Math.round((r.width - FIGURE[0].length) / 2);
  const owners = canvas.ownership;
  const stroke = owners?.owner;
  const interior = owners && ownerFor('fill', v.style);
  FIGURE.forEach((row, i) => {
    for (let col = 0; col < row.length; col++) {
      const glyph = row[col]!;
      if (owners && stroke && interior) owners.owner = glyph === ' ' ? interior : stroke;
      canvas.set(figure + col, at.y + v.glyphTop + i, glyph);
    }
  });
  if (v.stereotype)
    writeLabel(
      canvas,
      v.stereotype,
      r.x,
      at.y + v.stereotypeTop,
      r.width,
      USECASE_GLYPHS[glyphs.name].bullet
    );
  writeLabel(canvas, v.label, r.x, at.y + v.labelTop, r.width, USECASE_GLYPHS[glyphs.name].bullet);
}

/**
 * A use case: a box, rounded for an oval, whose label rows read `( label )` (`[ label ]` for a
 * rect); the stereotype over the label, the block centred inside.
 */
function drawUseCase(canvas: Canvas, glyphs: GlyphSet, v: UseCaseView, r: CellRect): void {
  const rect = v.shape === 'rect';
  drawBox(canvas, glyphs, r, rect ? {} : { form: 'rounded' });
  const top = r.y + Math.floor((r.height - v.block.height) / 2);
  const right = r.x + r.width - 1;
  for (let y = top; y < top + Math.max(v.block.height, 1); y++) {
    canvas.set(r.x, y, rect ? '[' : '(');
    canvas.set(right, y, rect ? ']' : ')');
  }
  let y = top;
  if (v.stereotype) {
    writeLabel(canvas, v.stereotype, r.x + 1, y, r.width - 2, USECASE_GLYPHS[glyphs.name].bullet);
    y += v.stereotype.height + v.stereotypeGap;
  }
  writeLabel(canvas, v.label, r.x + 1, y, r.width - 2, USECASE_GLYPHS[glyphs.name].bullet);
}

/**
 * A key/value box (as ER's tables): the id centred in the title band, a rule under it, a
 * divider between the key and the value column and one row per key, cell text `pad` cells in.
 */
function drawJson(
  canvas: Canvas,
  glyphs: GlyphSet,
  v: JsonTableView,
  r: CellRect,
  pad: number
): void {
  drawBox(canvas, glyphs, r);
  const bottom = r.y + r.height - 1;
  const top = r.y + Math.floor((r.height - v.height) / 2);
  const titleTop = top + v.border + Math.floor((v.titleHeight - v.title.height) / 2);
  writeLabel(canvas, v.title, r.x + 1, titleTop, r.width - 2, USECASE_GLYPHS[glyphs.name].bullet);
  if (v.rows.length === 0) return;
  const rule = top + v.border + v.titleHeight;
  // Stubs merged into what is drawn: the sides become tees, the divider crosses the rule.
  drawRule(canvas, glyphs, r, rule);
  const divider = r.x + v.border + v.keyWidth;
  for (let y = rule; y <= bottom; y++) {
    const arms = (y > rule ? armOf(UP, 1) : 0) | (y < bottom ? armOf(DOWN, 1) : 0);
    canvas.draw(divider, y, glyphFor(arms, glyphs)!);
  }
  for (const row of v.rows) {
    const y = top + row.top + Math.floor((row.height - Math.max(row.key.height, 1)) / 2);
    row.key.lines.forEach((runs, i) =>
      drawText(canvas, r.x + v.border + pad, y + i, runs.map((t) => t.text).join(''))
    );
    row.value.lines.forEach((runs, i) =>
      drawText(canvas, divider + 1 + pad, y + i, runs.map((t) => t.text).join(''))
    );
  }
}

function drawNode(
  canvas: Canvas,
  glyphs: GlyphSet,
  v: UsecaseNodeView,
  r: CellRect,
  pad: number
): void {
  switch (v.kind) {
    case 'actor':
      return drawActor(canvas, glyphs, v, r);
    case 'usecase':
      return drawUseCase(canvas, glyphs, v, r);
    case 'json':
      return drawJson(canvas, glyphs, v, r, pad);
    case 'note': {
      drawBox(canvas, glyphs, r);
      const top = r.y + Math.floor((r.height - v.label.height) / 2);
      return writeLabel(
        canvas,
        v.label,
        r.x + 1,
        top,
        r.width - 2,
        USECASE_GLYPHS[glyphs.name].bullet
      );
    }
  }
}

/**
 * A canvas shifted by (dx, dy): the layout may put a self-loop or its label left of or above
 * cell 0, which `Canvas` drops. `draw` goes through `get` and `set`, so it shifts once.
 */
class Shifted extends Canvas {
  constructor(
    readonly dx: number,
    readonly dy: number,
    styleCells?: TextRenderContext['styleCells']
  ) {
    super(0, 0, styleCells);
  }

  checked: CheckedStyle | undefined;

  box(style: CheckedStyle, rect: CellRect): void {
    if (!this.ownership) return;
    this.checked = style;
    boxOwnership(this, style, { ...rect, x: rect.x + this.dx, y: rect.y + this.dy });
    this.ownership.label = ownerFor('label', style);
  }

  override get(x: number, y: number): string {
    return super.get(x + this.dx, y + this.dy);
  }

  override set(x: number, y: number, grapheme: string, width = 1): void {
    super.set(x + this.dx, y + this.dy, grapheme, width);
  }
}

/** How far the drawing reaches left of and above cell 0: frames, nodes, lines and labels. */
function overhang(
  prepared: UsecasePrepared,
  layout: LayoutModel,
  routes: ReadonlyMap<string, readonly Point[]>
): Point {
  let x = 0;
  let y = 0;
  const see = (r: CellRect): void => {
    x = Math.min(x, r.x);
    y = Math.min(y, r.y);
  };
  for (const b of [...layout.nodes.values(), ...layout.groups.values()]) see(cellRect(b));
  for (const route of routes.values()) for (const p of route) see({ ...p, width: 1, height: 1 });
  for (const e of prepared.edges) {
    const at = layout.edges.get(e.id)?.label;
    if (!at || e.kind !== 'relation' || !e.label) continue;
    const r = cellRect({ ...at, width: e.label.width, height: Math.max(e.label.height, 1) });
    see({ ...r, x: r.x - 1 });
  }
  return { x: -x, y: -y };
}

function drawRelationLabels(
  canvas: Shifted,
  prepared: UsecasePrepared,
  layout: LayoutModel,
  glyphs: GlyphSet
): void {
  for (const e of prepared.edges) {
    const at = layout.edges.get(e.id)?.label;
    const label = e.kind === 'relation' ? e.label : undefined;
    if (!at || !label || label.width === 0) continue;
    const r = cellRect({ ...at, width: label.width, height: Math.max(label.height, 1) });
    if (canvas.ownership && e.kind === 'relation') {
      canvas.checked = e.style;
      canvas.ownership.label = ownerFor('label', e.style);
    }
    // The patch around the text is the edge's own (repair keeps other lines out of it).
    for (let y = r.y; y < r.y + r.height; y++)
      for (let x = r.x - 1; x <= r.x + r.width; x++) canvas.set(x, y, ' ');
    writeLabel(canvas, label, r.x, r.y, r.width, USECASE_GLYPHS[glyphs.name].bullet);
  }
}

export interface DrawOptions {
  /** The front-matter title, printed centred on the first lines. */
  readonly title?: string;
  /** `ascii.maxWidth`: a longer title wraps to it (or to the drawing, when that is wider). */
  readonly maxWidth?: number;
  /** The render context, for the title's label rule and warning (#1406). */
  readonly ctx?: MarkdownWarningContext & Pick<TextRenderContext, 'styleCells'>;
  /** Cells between a table cell's divider and its text (the profile's `nodePad.x`). */
  readonly pad: number;
}

/**
 * Draws a cell layout. `routes` are the repaired routes in cell indices (corners only).
 * Returns the text: `\n` line ends, no trailing spaces, the empty margin trimmed.
 */
export function drawUsecase(
  prepared: UsecasePrepared,
  layout: LayoutModel,
  routes: ReadonlyMap<string, readonly Point[]>,
  glyphs: GlyphSet,
  options: DrawOptions
): string {
  const shift = overhang(prepared, layout, routes);
  const canvas = new Shifted(shift.x, shift.y, options.ctx?.styleCells);

  // A space either side of a title, where the border is still plain (`┌─ one ───┐`).
  const gaps: Point[] = [];
  for (const g of prepared.boundaries) {
    const box = layout.groups.get(g.id);
    if (!box) continue;
    canvas.box(g.style, cellRect(box));
    drawBox(canvas, glyphs, cellRect(box));
    if (g.label.width === 0) continue;
    const at = groupTitleRect(box.title, g.label);
    writeLabel(canvas, g.label, at.x, at.y, at.width, USECASE_GLYPHS[glyphs.name].bullet);
    gaps.push({ x: at.x - 1, y: at.y }, { x: at.x + at.width, y: at.y });
  }

  const ends: End[] = [];
  for (const e of prepared.edges) {
    const placed = layout.edges.get(e.id);
    const route = routes.get(e.id);
    if (!placed || !route) continue;
    if (canvas.ownership)
      canvas.ownership.owner = ownerFor('connector', e.kind === 'relation' ? e.style : undefined);
    drawLine(canvas, glyphs, e, route, placed.ports, ends);
  }
  for (const { x, y } of gaps) if (canvas.get(x, y) === glyphs.solid.h) canvas.set(x, y, ' ');

  drawRelationLabels(canvas, prepared, layout, glyphs);
  for (const v of prepared.nodes.values()) {
    const box = layout.nodes.get(v.id);
    if (!box) continue;
    const rect = cellRect(box);
    canvas.box(v.style, rect);
    drawNode(canvas, glyphs, v, rect, options.pad);
  }

  // An actor has no border for a line to leave through; the other nodes have one.
  for (const placed of ends) {
    if (canvas.ownership && placed.owner) canvas.ownership.owner = placed.owner;
    const box = layout.nodes.get(placed.node);
    const actor = prepared.nodes.get(placed.node)?.kind === 'actor';
    const end = actor && box ? runOnToActor(canvas, glyphs, placed, cellRect(box)) : placed;
    if (end.marker !== 'none') drawMarker(canvas, glyphs, end);
    else if (!actor) leave(canvas, glyphs, end);
  }

  return finish(canvas, options.title, options.maxWidth, options.ctx);
}
