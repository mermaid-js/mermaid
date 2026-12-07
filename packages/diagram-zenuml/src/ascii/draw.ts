// Draws a cell-unit ZenUML layout onto core's text-grid Canvas (DESIGN §6.3, D82, D100):
// groups, dotted lifelines, control-flow fragments, activation bars, refs, dividers,
// messages & self-loops, comments, participant boxes (and implicit starter dot), and
// deferred labels drawn last so lines never overwrite text.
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
import type { MeasuredLabel } from '@mermaid-js/core/text';
import type { MarkdownWarningContext } from '@mermaid-js/core/text/markdown-warning';
import {
  centredTitleLines,
  dirOf,
  drawLineCells,
  finish,
  textOf,
  trimmed,
} from '@mermaid-js/shared/ascii';
import type {
  FragmentLayout,
  MessageLayout,
  ParticipantLayout,
  Rect,
  ZenumlLayout,
} from '../layout/index.ts';
import { symbolForm } from './symbols.ts';

type Cell = Readonly<Point>;

const OPEN_HEAD = { left: '(', right: ')' } as const;
const PAD_X = 4;
const PAD_Y = 2;

function arrowHeadGlyph(glyphs: GlyphSet, kind: 'filled' | 'open', d: Dir): string {
  if (kind === 'filled') return sideOf(glyphs.head, d);
  return d === LEFT ? OPEN_HEAD.left : OPEN_HEAD.right;
}

function horizontalCells(x1: number, x2: number, y: number): Cell[] {
  const count = Math.abs(x2 - x1) + 1;
  const step = x2 >= x1 ? 1 : -1;
  return Array.from({ length: count }, (_, idx) => ({ x: x1 + idx * step, y }));
}

function loopPath(left: number, right: number, top: number, bottom: number): Cell[] {
  const topLeg = horizontalCells(left, right, top);
  const rightLeg = Array.from({ length: bottom - top }, (_, idx) => ({
    x: right,
    y: top + 1 + idx,
  }));
  const bottomLeg = horizontalCells(right - 1, left, bottom);
  return [...topLeg, ...rightLeg, ...bottomLeg];
}

function clear(canvas: Canvas, r: CellRect): void {
  for (let y = r.y; y < r.y + r.height; y++) {
    for (let x = r.x; x < r.x + r.width; x++) canvas.set(x, y, ' ');
  }
}

function onBorder(
  canvas: Canvas,
  x: number,
  y: number,
  text: string,
  left: number,
  right: number
): void {
  if (x - 1 > left) canvas.set(x - 1, y, ' ');
  const end = drawText(canvas, x, y, text);
  if (end < right) canvas.set(end, y, ' ');
}

function labelLines(label: MeasuredLabel): string[] {
  return label.lines.map((_, i) => textOf(label, i));
}

function writeCentred(
  canvas: Canvas,
  lines: readonly string[],
  x: number,
  width: number,
  y: number
): void {
  lines.forEach((line, i) => {
    const col = x + Math.floor((width - cellWidth(line)) / 2);
    drawText(canvas, col, y + i, line);
  });
}

function writeLeft(canvas: Canvas, lines: readonly string[], x: number, y: number): void {
  lines.forEach((line, i) => drawText(canvas, x, y + i, line));
}

function formatMessageLines(m: MessageLayout): string[] {
  const lines = m.label === '' ? [] : labelLines(m.labelBox);
  if (m.sequenceNumber === undefined) return lines;
  if (lines.length === 0) return [`${m.sequenceNumber}.`];
  return [`${m.sequenceNumber}. ${lines[0]!}`, ...lines.slice(1)];
}

function stackedParticipantLines(p: ParticipantLayout): string[] {
  const out: string[] = [];
  if (p.badgeBox) out.push(...labelLines(p.badgeBox));
  if (p.stereotypeBox) out.push(...labelLines(p.stereotypeBox));
  out.push(...labelLines(p.labelBox));
  return out;
}

class Drawing {
  readonly canvas = new Canvas();
  private readonly labels: (() => void)[] = [];
  private readonly columns: ReadonlyMap<string, ParticipantLayout>;
  private readonly dx: number;
  private readonly dy: number;

  constructor(
    private readonly layout: ZenumlLayout,
    private readonly glyphs: GlyphSet
  ) {
    this.columns = new Map(layout.participants.map((p) => [p.id, p]));
    this.dx = Math.max(0, -Math.floor(layout.bounds.x)) + PAD_X;
    this.dy = Math.max(0, -Math.floor(layout.bounds.y)) + PAD_Y;
  }

  private cx(x: number): number {
    return Math.round(x) + this.dx;
  }

  private cy(y: number): number {
    return Math.round(y) + this.dy;
  }

  private rect(r: Rect): CellRect {
    return {
      x: this.cx(r.x),
      y: this.cy(r.y),
      width: Math.max(0, Math.round(r.width)),
      height: Math.max(0, Math.round(r.height)),
    };
  }

  private stroke(cells: readonly Cell[], dashed: boolean): void {
    const count = cells.length;
    if (count === 0) return;
    const startDir = count > 1 ? dirOf(cells[1]!, cells[0]!) : LEFT;
    const endDir = count > 1 ? dirOf(cells[count - 2]!, cells[count - 1]!) : RIGHT;
    drawLineCells(
      this.canvas,
      this.glyphs,
      cells,
      startDir,
      endDir,
      dashed ? { dotted: this.glyphs.dotted } : undefined
    );
  }

  private joinArm(x: number, y: number, dir: Dir): void {
    if (this.canvas.get(x, y) === ' ') return;
    const arm = glyphFor(armOf(dir, 1), this.glyphs);
    if (arm !== undefined) this.canvas.draw(x, y, arm);
  }

  private findBorderGap(y: number, left: number, right: number, need: number): number | undefined {
    const horizontal = this.glyphs.solid.h;
    let spanStart = left;
    for (let col = left; col <= right; col++) {
      if (this.canvas.get(col, y) !== horizontal) {
        spanStart = col + 1;
        continue;
      }
      if (col - spanStart + 1 >= need) return spanStart;
    }
    return undefined;
  }

  private drawSectionRule(left: number, right: number, y: number): void {
    const innerLeft = left + 1;
    const innerRight = right - 1;
    if (innerLeft <= innerRight) {
      this.stroke(horizontalCells(innerLeft, innerRight, y), true);
    }
    this.joinArm(left, y, RIGHT);
    this.joinArm(right, y, LEFT);
  }

  draw(): Canvas {
    this.groups();
    this.lifelines();
    this.fragments();
    this.activations();
    this.refs();
    this.dividers();
    for (const m of this.layout.messages) this.message(m);
    this.comments();
    this.participants();
    for (const label of this.labels) label();
    return this.canvas;
  }

  private groups(): void {
    const { canvas, glyphs } = this;
    for (const g of this.layout.groups) {
      const r = this.rect(g.rect);
      drawBox(canvas, glyphs, r);
      if (!g.labelBox) continue;
      const lines = labelLines(g.labelBox);
      const first = lines[0] ?? '';
      const right = r.x + r.width - 1;
      const x = Math.max(r.x + 1, r.x + Math.floor((r.width - cellWidth(first)) / 2));
      this.labels.push(() => {
        onBorder(canvas, x, r.y, first, r.x, right);
        if (lines.length > 1) writeCentred(canvas, lines.slice(1), r.x + 1, r.width - 2, r.y + 1);
      });
    }
  }

  private lifelines(): void {
    const { canvas, glyphs } = this;
    for (const p of this.layout.participants) {
      const x = this.cx(p.centerX);
      const startY = p.isImplicitStarter
        ? this.cy(p.topY) + Math.floor(p.height / 2) + 1
        : this.cy(p.lifelineTopY);
      const endY = this.cy(p.bottomY);
      for (let y = startY; y < endY; y++) canvas.draw(x, y, glyphs.dotted.v);
    }
  }

  private fragments(): void {
    for (const f of this.layout.fragments) this.fragment(f);
  }

  private fragment(f: FragmentLayout): void {
    const { canvas, glyphs } = this;
    const base = this.rect(f.rect);
    const r: CellRect = {
      x: base.x,
      y: base.y,
      width: Math.max(3, base.width + 1),
      height: Math.max(3, base.height + 1),
    };
    drawBox(canvas, glyphs, r);
    const right = r.x + r.width - 1;

    for (const s of f.sections) {
      const y = this.cy(s.y);
      this.drawSectionRule(r.x, right, y);
      if (s.labelBox) {
        const lines = labelLines(s.labelBox);
        this.labels.push(() => writeLeft(canvas, lines, r.x + 2, y + 1));
      }
    }

    const guardLines = f.guardBox ? labelLines(f.guardBox) : [];
    const header = guardLines[0] ? `${f.tabLabel} ${guardLines[0]}` : f.tabLabel;
    this.labels.push(() => {
      const w = cellWidth(header);
      const at = this.findBorderGap(r.y, r.x + 1, right - 1, w + 2);
      const hx = at !== undefined ? at + 1 : Math.max(r.x + 1, Math.min(r.x + 2, right - w));
      onBorder(canvas, hx, r.y, header, r.x, right);
      if (guardLines.length > 1) writeLeft(canvas, guardLines.slice(1), hx, r.y + 1);
    });
  }

  private activations(): void {
    const heavy = glyphFor(armOf(UP, 2) | armOf(DOWN, 2), this.glyphs)!;
    for (const a of this.layout.activations) {
      const x = this.cx(a.rect.x + a.rect.width - 1);
      const y1 = this.cy(a.rect.y);
      const y2 = this.cy(a.rect.y + a.rect.height);
      for (let y = y1; y <= y2; y++) {
        const here = this.canvas.get(x, y);
        if (here === ' ' || here === this.glyphs.dotted.v || here === heavy) {
          this.canvas.set(x, y, heavy);
        }
      }
    }
  }

  private refs(): void {
    const { canvas, glyphs } = this;
    for (const ref of this.layout.refs) {
      const r = this.rect(ref.rect);
      clear(canvas, r);
      drawBox(canvas, glyphs, r);
      const right = r.x + r.width - 1;
      const lines = labelLines(ref.labelBox);
      this.labels.push(() => {
        const tx = Math.max(r.x + 1, Math.min(r.x + 2, right - 3));
        onBorder(canvas, tx, r.y, 'ref', r.x, right);
        writeCentred(canvas, lines, r.x + 1, Math.max(1, r.width - 2), r.y + 1);
      });
    }
  }

  private dividers(): void {
    const { canvas, glyphs } = this;
    for (const d of this.layout.dividers) {
      const y = this.cy(d.y);
      const x1 = this.cx(d.x1);
      const x2 = this.cx(d.x2);
      for (let x = x1; x <= x2; x++) canvas.draw(x, y, glyphs.double.h);
      const midX = Math.round((x1 + x2) / 2);
      const topY = this.cy(d.labelRect.y);
      const lines = labelLines(d.labelBox);
      this.labels.push(() => {
        lines.forEach((line, i) => {
          const padded = ` ${line} `;
          drawText(
            canvas,
            Math.max(x1, midX - Math.floor(cellWidth(padded) / 2)),
            topY + i,
            padded
          );
        });
      });
    }
  }

  private message(m: MessageLayout): void {
    const minLabelX = m.selfLoop ? this.selfLoop(m, m.selfLoop) : 0;
    if (!m.selfLoop) this.horizontalMessage(m);

    const lines = formatMessageLines(m);
    if (lines.length === 0) return;
    const centerX = m.labelX + this.dx;
    const topY = this.cy(m.labelY - m.labelBox.height / 2);
    this.labels.push(() => {
      lines.forEach((line, i) => {
        const x = Math.max(minLabelX, Math.floor(centerX - cellWidth(line) / 2));
        drawText(this.canvas, x, topY + i, line);
      });
    });
  }

  private selfLoop(m: MessageLayout, loop: NonNullable<MessageLayout['selfLoop']>): number {
    const { canvas, glyphs } = this;
    const y = this.cy(m.y);
    const fromCol = this.columns.get(m.from);
    const startX = this.cx(m.fromX);
    const lifelineX = fromCol ? this.cx(fromCol.centerX) : startX - 1;
    const first = startX === lifelineX ? startX + 1 : startX;
    const right = Math.max(first + 1, this.cx(loop.right));
    const bottom = Math.max(y + 1, this.cy(loop.bottom));

    this.stroke(loopPath(first, right, y, bottom), m.dashed);
    this.joinArm(first - 1, y, RIGHT);
    canvas.set(first, bottom, arrowHeadGlyph(glyphs, m.arrowHead, LEFT));
    return first;
  }

  private horizontalMessage(m: MessageLayout): void {
    const { canvas, glyphs } = this;
    const y = this.cy(m.y);
    const fromCol = this.columns.get(m.from);
    const toCol = this.columns.get(m.to);
    const rawFrom = this.cx(m.fromX);
    const rawTo = this.cx(m.toX);
    const ltr = rawTo >= rawFrom;
    const d = ltr ? RIGHT : LEFT;
    const step = ltr ? 1 : -1;

    let first = fromCol && rawFrom === this.cx(fromCol.centerX) ? rawFrom + step : rawFrom;
    const last = this.targetStopX(m, toCol, rawTo, ltr, step);
    if ((ltr && first > last) || (!ltr && first < last)) first = last;

    this.stroke(horizontalCells(first, last, y), m.dashed);
    this.joinArm(first - step, y, d);
    canvas.set(last, y, arrowHeadGlyph(glyphs, m.arrowHead, d));
  }

  private targetStopX(
    m: MessageLayout,
    toCol: ParticipantLayout | undefined,
    rawTo: number,
    ltr: boolean,
    step: number
  ): number {
    if (
      m.kind === 'create' &&
      toCol?.createdY !== undefined &&
      m.y >= toCol.topY &&
      m.y < toCol.topY + toCol.height
    ) {
      return ltr ? this.cx(toCol.x) - 1 : this.cx(toCol.x + toCol.width);
    }
    if (toCol && rawTo === this.cx(toCol.centerX)) return rawTo - step;
    return rawTo;
  }

  private comments(): void {
    const { canvas, glyphs } = this;
    for (const c of this.layout.comments) {
      const r = this.rect(c.rect);
      clear(canvas, r);
      drawBox(canvas, glyphs, r);
      const lines = labelLines(c.labelBox);
      this.labels.push(() =>
        writeCentred(canvas, lines, r.x + 1, Math.max(1, r.width - 2), r.y + 1)
      );
    }
  }

  private participants(): void {
    const { canvas, glyphs } = this;
    for (const p of this.layout.participants) {
      if (p.isImplicitStarter) {
        const dot = glyphs.name === 'unicode' ? '●' : '*';
        canvas.set(this.cx(p.centerX), this.cy(p.topY) + Math.floor(p.height / 2), dot);
        continue;
      }
      this.participantBox(p, this.cy(p.topY), DOWN);
      if (this.layout.mirrorActors) this.participantBox(p, this.cy(p.bottomY), UP);
    }
  }

  private participantBox(p: ParticipantLayout, top: number, joint: Dir): void {
    const { canvas, glyphs } = this;
    const x = this.cx(p.x);
    const width = Math.max(3, Math.round(p.width));
    const height = Math.max(3, Math.round(p.height));
    const r: CellRect = { x, y: top, width, height };
    const options: BoxOptions = symbolForm(p.kind) ?? {};
    clear(canvas, r);
    drawBox(canvas, glyphs, r, options);

    const lifeline = this.cx(p.centerX);
    const border = joint === DOWN ? top + height - 1 : top;
    const outside = joint === DOWN ? border + 1 : border - 1;
    if (canvas.get(lifeline, outside) !== ' ') {
      const arm = glyphFor(armOf(joint, 1), glyphs);
      if (arm) canvas.draw(lifeline, border, arm);
    }

    const lines = stackedParticipantLines(p);
    const startY = top + 1 + Math.max(0, Math.floor((height - 2 - lines.length) / 2));
    writeCentred(canvas, lines, x + 1, width - 2, startY);
  }
}

export interface DrawOptions {
  /** Front-matter title, used when the diagram has no `title` statement of its own. */
  readonly title?: string;
  readonly maxWidth?: number;
  readonly ctx?: MarkdownWarningContext;
}

/**
 * Draws a cell-unit {@link ZenumlLayout} onto a text grid. Returns trimmed lines joined by `\n`,
 * with no trailing spaces and any title centred on top.
 */
export function drawZenuml(
  layout: ZenumlLayout,
  glyphs: GlyphSet,
  options: DrawOptions = {}
): string {
  const canvas = new Drawing(layout, glyphs).draw();
  if (layout.title) {
    const body = trimmed(canvas).text;
    const lines = body === '' ? [] : body.split('\n');
    const titleLines = labelLines(layout.title.box).filter((l) => l !== '');
    if (titleLines.length > 0) {
      const width = Math.max(0, ...lines.map(cellWidth));
      lines.unshift(...centredTitleLines(titleLines, width, options.maxWidth));
    }
    return lines.join('\n');
  }
  return finish(canvas, options.title, options.maxWidth, options.ctx);
}
