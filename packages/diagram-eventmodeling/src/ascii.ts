import { TextColours } from '@mermaid-js/shared/ascii/labels';
import type { StyledTextRun, TextRenderContext } from '@mermaid-js/core';
import {
  asciiOptions,
  Canvas,
  cellWidth,
  checkCellWork,
  drawBox,
  drawText,
  type GlyphSet,
} from '@mermaid-js/core/ascii';
import { finish, glyphSetOf, warnTextAccessibility } from '@mermaid-js/shared/ascii';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import type { EventModelLayout } from './layout/types.ts';
import type { EventModel, EventModelKind } from './model.ts';

interface Frame {
  ast: string;
  y: number;
  height: number;
  labels: string[];
  kind: EventModelKind;
  lane: number;
}

const linesOf = (label: MeasuredLabel): string[] =>
  label.lines.map(
    (line, i) => ' '.repeat(label.indents[i] ?? 0) + line.map((run) => run.text).join('')
  );

/** A vertical rail per live source. After its last destination another frame may use its column. */
function railsFor(ends: number[]): { rails: number[]; count: number } {
  const active: number[] = [];
  const rails = ends.map((end, i) => {
    if (end < 0) return -1;
    const free = active.findIndex((last) => last < i);
    const slot = free < 0 ? active.length : free;
    active[slot] = end;
    return slot;
  });
  return { rails, count: active.length };
}

const variables = {
  ui: 'emUi',
  cmd: 'emCommand',
  evt: 'emEvent',
  pcr: 'emProcessor',
  rmo: 'emReadModel',
};

function ink(
  role: StyledTextRun['role'] & string,
  series: number,
  foreground?: string,
  background?: string
) {
  return {
    role,
    series,
    ...(foreground || background
      ? { style: { ...(foreground && { foreground }), ...(background && { background }) } }
      : {}),
  };
}

function drawFrames(
  canvas: Canvas,
  frames: Frame[],
  x: number,
  glyphs: GlyphSet,
  colours: TextColours
): void {
  for (const { y, height, labels, lane, kind, ast } of frames) {
    const width = Math.max(...labels.map(cellWidth)) + 4;
    const fill = colours.theme(variables[kind] + 'Fill', ast);
    const stroke = colours.theme(variables[kind] + 'Stroke', ast);
    const foreground = colours.theme('emTextColor', ast);
    if (canvas.ownership) {
      const interior = ink('fill', lane, undefined, fill);
      for (let row = y + 1; row < y + height - 1; row++)
        canvas.ownership.mark(x + 1, row, width - 2, interior);
      canvas.ownership.owner = ink('border', lane, stroke);
    }
    drawBox(canvas, glyphs, { x, y, width, height });
    if (canvas.ownership) canvas.ownership.owner = ink('label', lane, foreground, fill);
    labels.forEach((text, i) => drawText(canvas, x + 2, y + 1 + i, text));
  }
}

function tap(
  canvas: Canvas,
  from: number,
  to: number,
  y: number,
  glyphs: GlyphSet,
  mode: 'out' | 'in' | 'inferred'
): void {
  const crossing = glyphs.name === 'ascii' ? '#' : '╪';
  const stroke = mode === 'inferred' ? glyphs.dotted.h : glyphs.solid.h;
  for (let x = from + 1; x < to; x++) {
    canvas.set(x, y, canvas.get(x, y) === glyphs.solid.v ? crossing : stroke);
  }
  canvas.set(to, y, glyphs.tee.left);
  if (mode !== 'out') canvas.set(to - 1, y, glyphs.head.right);
}

export function ascii(model: EventModel, layout: EventModelLayout, ctx: TextRenderContext): string {
  warnTextAccessibility(model, ctx);
  const glyphs = glyphSetOf(ctx.config);
  const { maxWidth, padding } = asciiOptions(ctx.config);
  const incoming = model.frames.map(() => [] as number[]);
  const last = model.frames.map(() => -1);
  layout.relations.forEach((rel, i) => {
    incoming[rel.target]!.push(i);
    last[rel.source] = Math.max(last[rel.source]!, rel.target);
  });
  const { rails, count } = railsFor(last);
  const pitch = maxWidth === undefined && padding === 'roomy' ? 3 : 2;
  const left = count ? count * pitch + 1 : 0;
  let y = 0;
  let width = 0;
  const frames = layout.boxes.map((box) => {
    const frame = model.frames[box.frame]!;
    const labels = [
      frame.id + ' ' + frame.keyword + ' ' + frame.name,
      ...linesOf(layout.lanes[box.lane]!.label.text),
      ...(box.data ? linesOf(box.data.text) : []),
    ];
    width = Math.max(width, ...labels.map(cellWidth));
    const height = Math.max(labels.length, 1 + incoming[box.frame]!.length) + 2;
    const item = { y, height, labels, kind: box.kind, lane: box.lane, ast: frame.astId };
    y += height + 1;
    return item;
  });
  checkCellWork((left + width + 4) * Math.max(0, y - 1), ctx.limits.maxLayoutWork);
  const canvas = new Canvas(0, 0, ctx.styleCells, ctx.limits.maxLayoutWork);
  const colours = new TextColours(ctx);
  drawFrames(canvas, frames, left, glyphs, colours);
  let foreground: string | undefined;
  for (const relation of layout.relations)
    foreground = colours.theme('emRelationStroke', relation.astId);
  colours.finish();
  if (canvas.ownership) {
    canvas.ownership.owner = { role: 'connector', ...(foreground && { style: { foreground } }) };
  }
  const endpoints = new Map<number, number>();
  incoming.forEach((edges, i) =>
    edges.forEach((edge, j) => endpoints.set(edge, frames[i]!.y + 2 + j))
  );
  const bottom = new Map<number, number>();
  layout.relations.forEach((r, i) =>
    bottom.set(r.source, Math.max(bottom.get(r.source) ?? 0, endpoints.get(i)!))
  );
  for (const [source, end] of bottom) {
    const x = rails[source]! * pitch;
    for (let row = frames[source]!.y + 2; row < end; row++) canvas.set(x, row, glyphs.solid.v);
  }
  for (const [source] of bottom) {
    const x = rails[source]! * pitch;
    const row = frames[source]!.y + 1;
    canvas.set(x, row, glyphs.solid.tl);
    tap(canvas, x, left, row, glyphs, 'out');
  }
  layout.relations.forEach((r, i) => {
    const row = endpoints.get(i)!;
    const x = rails[r.source]! * pitch;
    canvas.set(x, row, row === bottom.get(r.source) ? glyphs.solid.bl : glyphs.tee.right);
    tap(canvas, x, left, row, glyphs, r.inferred ? 'inferred' : 'in');
  });
  return finish(canvas, ctx.title, maxWidth, ctx);
}
