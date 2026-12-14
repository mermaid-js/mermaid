// cspell:words Grooff
// Draws a sequence layout computed in cells onto the text grid (D100, D108, D82): participant
// boxes with their lifelines, activation bars as heavy lifelines, fragment frames with the
// keyword tab on the top border and dashed section dividers, message lines with their heads,
// self loops, notes as boxes, and every label last so lines never cut through text.
// Two forms follow mermaid-ascii's sequence renderer (Alexander Grooff, pkg/sequence/charset.go
// at 5a9df15): an activation drawn as the lifeline made heavy, and the async heads `(` and `)`.
// No code is taken from it: this draws v13's own cell layout with core's text-grid kit, whose
// mermaid-ascii port core's THIRD_PARTY_NOTICES lists.
import {
  armOf,
  Canvas,
  cellWidth,
  DOWN,
  drawBox,
  drawText,
  glyphFor,
  LEFT,
  RIGHT,
  sideOf,
  UP,
  type BoxOptions,
  type CellRect,
  type Dir,
  type GlyphSet,
} from '@mermaid-js/core/ascii';
import type { Point } from '@mermaid-js/core/layout';
import { Style, type MeasuredLabel } from '@mermaid-js/core/text';
import { ARROW_HEADS, type ArrowHead } from '../model.ts';
import type {
  MessageLayout,
  ParticipantLayout,
  PlacedLabel,
  Rect,
  SequenceLayout,
} from '../layout/index.ts';
import { symbolForm } from './symbols.ts';
import { drawRun, row, column, stub, clear, openHead } from '@mermaid-js/shared/ascii/sequence';
import { boxOwnership, markRuns, type StyleCells } from '@mermaid-js/shared/ascii/styles';
import { checkStyle } from '@mermaid-js/core/svg';
import { parseColor } from '@mermaid-js/core/theme';
import { textOf, trimmed } from '@mermaid-js/shared/ascii';

/** A head drawn in one cell: v12's marker families, in text. */
type Head = 'arrow' | 'open' | 'cross' | 'top' | 'bottom';

/** The cell each head (`ARROW_HEADS`) is drawn as: a half head is a harpoon, barb up or down. */
const CELL: Readonly<Record<ArrowHead, Head>> = {
  arrow: 'arrow',
  open: 'open',
  cross: 'cross',
  solidTop: 'top',
  stickTop: 'top',
  solidBottom: 'bottom',
  stickBottom: 'bottom',
};
const headOf = (h: ArrowHead | undefined): Head | undefined => (h ? CELL[h] : undefined);

// Heads the glyph sets have no entry for: the async head (as mermaid-ascii draws it) and the
// half heads as harpoons, barb up (`top`) or down (`bottom`); ASCII has only `<` and `>`.

const HARPOON = {
  top: { left: '↼', right: '⇀' },
  bottom: { left: '↽', right: '⇁' },
} as const;

function headGlyph(glyphs: GlyphSet, head: Head, d: Dir): string {
  const side = d === LEFT ? 'left' : 'right';
  switch (head) {
    case 'arrow':
      return sideOf(glyphs.head, d);
    case 'cross':
      return glyphs.cross;
    case 'open':
      return openHead(d);
    case 'top':
    case 'bottom':
      return glyphs.name === 'unicode' ? HARPOON[head][side] : sideOf(glyphs.head, d);
  }
}

type Cell = Readonly<Point>;

/** How the lines of a label sit in its box: `messageAlign` / `noteAlign`, else centred. */
export type Align = 'left' | 'center' | 'right';

function labelLine(
  canvas: Canvas,
  x: number,
  y: number,
  label: MeasuredLabel,
  i: number,
  bold = false
): void {
  drawText(canvas, x, y, textOf(label, i));
  if (canvas.ownership)
    markRuns(
      canvas.ownership.mark.bind(canvas.ownership),
      x,
      y,
      label.lines[i] ?? [],
      Infinity,
      bold ? Style.Bold : 0
    );
}

/** Writes each line of a placed label in the label's width, aligned as `align` says. */
function writeLabel(canvas: Canvas, p: PlacedLabel, align: Align = 'center', bold = false): void {
  const { text } = p;
  text.lines.forEach((_, i) => {
    const line = textOf(text, i);
    const room = p.width - cellWidth(line);
    let x = p.x + Math.floor(room / 2);
    if (align === 'left') x = p.x;
    else if (align === 'right') x = p.x + room;
    labelLine(canvas, x, p.y + i, text, i, bold);
  });
}

/** Writes a label's lines centred in a row band `x … x + width − 1`, from row `y`. */
function writeCentred(
  canvas: Canvas,
  label: MeasuredLabel,
  x: number,
  width: number,
  y: number,
  bold = false
) {
  label.lines.forEach((_, i) => {
    const line = textOf(label, i);
    labelLine(canvas, x + Math.floor((width - cellWidth(line)) / 2), y + i, label, i, bold);
  });
}

/** The first column from which `length` cells of row `y` up to `to` are plain border. */
function plainRun(
  canvas: Canvas,
  glyphs: GlyphSet,
  from: number,
  to: number,
  y: number,
  length: number
): number | undefined {
  let run = 0;
  for (let x = from; x <= to; x++) {
    run = canvas.get(x, y) === glyphs.solid.h ? run + 1 : 0;
    if (run === length) return x - length + 1;
  }
  return undefined;
}

/**
 * Writes `text` on a frame's top border from column `x`, with a space either side
 * (`┌─ text ──┐`) where that leaves the corners `left` and `right` standing.
 */
function onBorder(canvas: Canvas, x: number, y: number, text: string, left: number, right: number) {
  if (x - 1 > left) canvas.set(x - 1, y, ' ');
  const end = drawText(canvas, x, y, text);
  if (end < right) canvas.set(end, y, ' ');
}

class Drawing {
  readonly canvas: Canvas;
  private readonly labels: (() => void)[] = [];
  private readonly columns: ReadonlyMap<string, ParticipantLayout>;
  // Layout coordinates may be negative (a box's margin left of the first column).
  private readonly dx: number;
  private readonly dy: number;

  constructor(
    private readonly layout: SequenceLayout,
    private readonly glyphs: GlyphSet,
    private readonly align: { readonly message: Align; readonly note: Align },
    private readonly options: DrawOptions
  ) {
    this.canvas = new Canvas(0, 0, options.styleCells);
    this.columns = new Map(layout.participants.map((p) => [p.id, p]));
    this.dx = -layout.bounds.x;
    this.dy = -layout.bounds.y;
  }
  private rect(r: Rect): CellRect {
    return { x: r.x + this.dx, y: r.y + this.dy, width: r.width, height: r.height };
  }
  private at(p: PlacedLabel): PlacedLabel {
    return { ...p, x: p.x + this.dx, y: p.y + this.dy };
  }

  draw(): Canvas {
    this.boxes();
    this.highlights();
    if (this.canvas.ownership) this.canvas.ownership.owner = { role: 'connector' };
    this.lifelines();
    if (this.canvas.ownership) this.canvas.ownership.owner = { role: 'border' };
    this.fragments();
    if (this.canvas.ownership) this.canvas.ownership.owner = { role: 'connector' };
    this.activations();
    for (const m of this.layout.messages) this.message(m);
    if (this.canvas.ownership) this.canvas.ownership.owner = { role: 'border' };
    this.notes();
    this.participants();
    const { title } = this.layout;
    if (title) this.labels.push(() => writeLabel(this.canvas, this.at(title)));
    for (const label of this.labels) label();
    return this.canvas;
  }

  private highlights(): void {
    const owners = this.canvas.ownership;
    if (!owners) return;
    for (const rect of this.layout.rects) {
      if (!parseColor(rect.color)) continue;
      const r = this.rect(rect);
      for (let y = r.y; y < r.y + r.height; y++)
        owners.mark(r.x, y, r.width, { role: 'fill', style: { background: rect.color } });
    }
  }

  private boxes(): void {
    for (const b of this.layout.boxes) {
      const r = this.rect(b);
      if (this.canvas.ownership)
        boxOwnership(
          this.canvas,
          b.color && parseColor(b.color) ? checkStyle(['fill:' + b.color]) : undefined,
          r
        );
      drawBox(this.canvas, this.glyphs, r);
      if (b.label) {
        const label = this.at(b.label);
        const right = r.x + r.width - 1;
        // Centred in the box as drawn, which may be narrower than the label's own room.
        const first = textOf(label.text, 0);
        const x = Math.max(r.x + 1, r.x + Math.floor((r.width - cellWidth(first)) / 2));
        this.labels.push(() => {
          onBorder(this.canvas, x, r.y, first, r.x, right);
          if (this.canvas.ownership)
            markRuns(
              this.canvas.ownership.mark.bind(this.canvas.ownership),
              x,
              r.y,
              label.text.lines[0] ?? []
            );
        });
        for (let i = 1; i < label.text.lines.length; i++)
          this.labels.push(() => labelLine(this.canvas, label.x, label.y + i, label.text, i));
      }
    }
  }

  private lifelines(): void {
    const { canvas, glyphs } = this;
    for (const p of this.layout.participants) {
      const x = p.lifeline.x + this.dx;
      for (let y = p.lifeline.y1 + this.dy; y < p.lifeline.y2 + this.dy; y++)
        canvas.draw(x, y, glyphs.dotted.v);
    }
  }

  // A bar is the lifeline drawn heavy from its first row to its last: a bar on a bar is one
  // column to the right, as v12 offsets it.
  private activations(): void {
    const heavy = glyphFor(armOf(UP, 2) | armOf(DOWN, 2), this.glyphs)!;
    for (const a of this.layout.activations) {
      const x = a.x + a.width - 1 + this.dx;
      // Only the lifeline turns heavy: a frame border the bar starts or ends on stays.
      for (let y = a.y + this.dy; y <= a.y + a.height + this.dy; y++) {
        const here = this.canvas.get(x, y);
        if (here === ' ' || here === this.glyphs.dotted.v || here === heavy)
          this.canvas.set(x, y, heavy);
      }
    }
  }

  private fragments(): void {
    const { canvas, glyphs } = this;
    for (const f of this.layout.fragments) {
      // A frame's edges are lines between cells: its border takes the cells on them, so the
      // last row and column it holds (a message line, a lifeline) stay inside.
      const r = { ...this.rect(f), width: f.width + 1, height: f.height + 1 };
      drawBox(canvas, glyphs, r);
      const right = r.x + r.width - 1;
      for (const s of f.sections) {
        const y = s.y + this.dy;
        if (r.width > 2) drawRun(canvas, glyphs, row(r.x + 1, right - 1, y), true);
        stub(canvas, glyphs, r.x, y, RIGHT);
        stub(canvas, glyphs, right, y, LEFT);
        if (s.label) {
          const label = this.at(s.label);
          this.labels.push(() => writeLabel(canvas, label));
        }
      }
      const tab = this.at(f.tab);
      // The keyword goes on the first stretch of plain border it fits, so the lifeline
      // crossings (`┼`) stay; on none, right after the corner.
      const keyword = textOf(tab.text, 0);
      this.labels.push(() => {
        const at = plainRun(canvas, glyphs, r.x + 1, right - 1, r.y, cellWidth(keyword) + 2);
        const x = (at ?? r.x + 1) + 1;
        onBorder(canvas, x, r.y, keyword, r.x, right);
        canvas.ownership?.mark(x, r.y, cellWidth(keyword), { role: 'label' });
      });
      if (f.title) {
        const title = this.at(f.title);
        this.labels.push(() => writeLabel(canvas, title));
      }
    }
  }

  private message(m: MessageLayout): void {
    if (m.self) this.selfLoop(m, m.self);
    else this.line(m);
    // The layout put the sequence number in front of the label (`1. Hello`).
    if (m.label) {
      const label = this.at(m.label);
      this.labels.push(() =>
        writeLabel(this.canvas, label, this.align.message, this.options.weights?.message)
      );
    }
  }

  /** A self message: out along its row, down, and back to the lifeline. */
  private selfLoop(m: MessageLayout, self: NonNullable<MessageLayout['self']>): void {
    const { canvas, glyphs } = this;
    const y = m.y + this.dy;
    const startX = m.startX + this.dx;
    const end = headOf(ARROW_HEADS[m.arrow].end);
    const start = headOf(ARROW_HEADS[m.arrow].start);
    const right = self.right + this.dx;
    const bottom = self.bottom + this.dy;
    const lifeline = (this.columns.get(m.from)?.lifeline.x ?? m.startX - 1) + this.dx;
    // A central circle sits on the lifeline; the loop leaves from the cell next to it.
    const first = m.central ? lifeline + 1 : startX;
    const cells: Cell[] = [...row(first, right, y)];
    for (let j = y + 1; j <= bottom; j++) cells.push({ x: right, y: j });
    cells.push(...row(right - 1, first, bottom));
    drawRun(canvas, glyphs, cells, m.arrow.includes('dotted'));
    // `A()->>A` leaves from a circle, `A->>()A` comes back to one (mermaid-ascii: both rows).
    const fromCircle = m.central === 'from' || m.central === 'both';
    const toCircle = m.central === 'to' || m.central === 'both';
    if (fromCircle) canvas.set(lifeline, y, glyphs.circle);
    else stub(canvas, glyphs, first - 1, y, RIGHT);
    if (toCircle) canvas.set(lifeline, bottom, glyphs.circle);
    if (end) canvas.set(first, bottom, headGlyph(glyphs, end, LEFT));
    if (start) canvas.set(first, y, headGlyph(glyphs, start, LEFT));
  }

  /** A message between two lifelines, with its heads and central circles. */
  private line(m: MessageLayout): void {
    const { canvas, glyphs } = this;
    const y = m.y + this.dy;
    const startX = m.startX + this.dx;
    const stopX = m.stopX + this.dx;
    const dotted = m.arrow.includes('dotted');
    const end = headOf(ARROW_HEADS[m.arrow].end);
    const start = headOf(ARROW_HEADS[m.arrow].start);
    const d = stopX >= startX ? RIGHT : LEFT;
    const step = d === RIGHT ? 1 : -1;
    const from = this.columns.get(m.from);
    const to = this.columns.get(m.to);
    const fromCircle = m.central === 'from' || m.central === 'both';
    const toCircle = m.central === 'to' || m.central === 'both';
    // A circle sits on the lifeline, so the line runs from the cell next to it.
    const first = fromCircle && from ? from.lifeline.x + this.dx + step : startX;
    drawRun(canvas, glyphs, row(first, stopX, y), dotted);
    if (!fromCircle) stub(canvas, glyphs, first - step, y, d);
    if (end) canvas.set(stopX, y, headGlyph(glyphs, end, d));
    if (start) canvas.set(first, y, headGlyph(glyphs, start, d === RIGHT ? LEFT : RIGHT));
    if (fromCircle && from) canvas.set(from.lifeline.x + this.dx, y, glyphs.circle);
    if (toCircle && to) canvas.set(to.lifeline.x + this.dx, y, glyphs.circle);
  }

  private notes(): void {
    const { canvas, glyphs } = this;
    for (const n of this.layout.notes) {
      const r = this.rect(n);
      clear(canvas, r);
      boxOwnership(canvas, undefined, r);
      drawBox(canvas, glyphs, r);
      // A box side the note spans is drawn through it (the layout keeps the text clear).
      for (const b of this.layout.boxes) {
        const box = this.rect(b);
        for (const x of [box.x, box.x + box.width - 1])
          if (x > r.x && x < r.x + r.width - 1)
            drawRun(canvas, glyphs, column(x, r.y, r.y + r.height - 1), false);
      }
      const label = this.at(n.label);
      this.labels.push(() =>
        writeLabel(canvas, label, this.align.note, this.options.weights?.note)
      );
    }
  }

  private participants(): void {
    const { canvas, glyphs } = this;
    for (const p of this.layout.participants) {
      const options: BoxOptions = symbolForm(p.kind) ?? {};
      const x = p.x + this.dx;
      const lifeline = p.lifeline.x + this.dx;
      const box = (top: number, joint: Dir): void => {
        const r = { x, y: top, width: p.width, height: p.height };
        clear(canvas, r);
        boxOwnership(canvas, undefined, r);
        drawBox(canvas, glyphs, r, options);
        const border = joint === DOWN ? top + p.height - 1 : top;
        const outside = joint === DOWN ? border + 1 : border - 1;
        if (canvas.get(lifeline, outside) !== ' ')
          canvas.draw(lifeline, border, glyphFor(armOf(joint, 1), glyphs)!);
        const rows = p.label.lines.length;
        writeCentred(
          canvas,
          p.label,
          x,
          p.width,
          top + p.labelY - Math.floor(rows / 2),
          this.options.weights?.actor
        );
      };
      box(p.top + this.dy, DOWN);
      if (p.bottom !== undefined) box(p.bottom + this.dy, UP);
    }
  }
}

export interface DrawOptions {
  readonly styleCells?: StyleCells;
  readonly weights?: { actor: boolean; message: boolean; note: boolean };
  /** The front-matter title, for a diagram with no `title` statement of its own. */
  readonly title?: string;
  readonly messageAlign?: Align;
  readonly noteAlign?: Align;
}

/**
 * Draws a sequence layout in cells. Returns the text: `\n` line ends, no trailing spaces, the
 * empty margin around the drawing trimmed, and `title` (the front-matter title, when the
 * diagram has no `title` statement of its own) centred on the first line.
 */
export function drawSequence(
  layout: SequenceLayout,
  glyphs: GlyphSet,
  options: DrawOptions = {}
): string {
  const align = { message: options.messageAlign ?? 'center', note: options.noteAlign ?? 'center' };
  const canvas = new Drawing(layout, glyphs, align, options).draw();
  const body = trimmed(canvas);
  const title = options.title;
  const lines = body.text === '' ? [] : body.text.split('\n');
  const heading: string[] = [];
  const text = title?.trim();
  if (text) {
    const width = Math.max(0, ...lines.map(cellWidth));
    const out = new Canvas();
    drawText(out, Math.max(0, Math.floor((width - cellWidth(text)) / 2)), 0, text);
    heading.push(out.toString(), '');
    lines.unshift(...heading);
  }
  canvas.ownership?.finish(body.left, body.top, heading);
  return lines.join('\n');
}
