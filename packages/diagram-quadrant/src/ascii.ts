import { TextColours } from '@mermaid-js/shared/ascii/labels';
import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions, cellWidth } from '@mermaid-js/core/ascii';
import { layoutLabel } from '@mermaid-js/core/text';
import { readLabel } from '@mermaid-js/core/text/markdown-warning';
import { glyphSetOf, warnTextAccessibility } from '@mermaid-js/shared/ascii';
import {
  chartLabel,
  ChartGrid,
  ChartEmphasis,
  type ChartLabel,
} from '@mermaid-js/shared/ascii/chart';
import type { QuadrantLayout, QuadrantLayoutPoint, QuadrantTextAnchor } from './layout/types.ts';
import type { QuadrantModel, QuadrantPoint } from './model.ts';
import { drawFrame, position, type Frame } from './ascii/geometry.ts';

function label(anchor: QuadrantTextAnchor, ctx: TextRenderContext, asciiOnly = false): ChartLabel {
  const { text, markdown, trailingArrow } = anchor.label;
  const source = readLabel(
    asciiOnly && trailingArrow ? text.slice(0, -1) + '-->' : text,
    { markdown },
    ctx
  );
  const font = { family: 'monospace', size: 1, weight: 400 };
  return chartLabel(
    layoutLabel(source.text, font, Infinity, ctx.measurer, {
      ...source,
      ...(ctx.inline && { inline: ctx.inline }),
    })
  );
}

interface PaintContext {
  ctx: TextRenderContext;
  colours: TextColours;
}

interface Occupant {
  readonly point: QuadrantLayoutPoint;
  readonly source: QuadrantPoint;
  readonly index: number;
}

interface Cell {
  x: number;
  y: number;
  occupants: Occupant[];
}

function groups(model: QuadrantModel, layout: QuadrantLayout, f: Frame): Iterable<Cell> {
  const source = new Map(model.points.map((p, index) => [p.ast, { source: p, index }]));
  const cells = new Map<string, Cell>();
  for (const point of layout.points) {
    const data = source.get(point.ast)!;
    const pos = position(f, Number(data.source.x), Number(data.source.y));
    const key = `${pos.x},${pos.y}`;
    const group = cells.get(key) ?? { ...pos, occupants: [] };
    group.occupants.push({ point, ...data });
    cells.set(key, group);
  }
  return cells.values();
}

function pointColor(item: Occupant, colours: TextColours): string | undefined {
  const { fill, ast } = item.point;
  return fill === undefined ? colours.theme('quadrantPointFill', ast) : colours.literal(fill, ast);
}

function droppedStyle(item: Occupant, model: QuadrantModel): boolean {
  const shape = item.source.styles;
  const cls = model.classes.get(item.source.className ?? '')?.styles;
  return (
    (shape.radius ?? cls?.radius) !== undefined ||
    item.point.stroke !== undefined ||
    item.point.strokeWidth > 0
  );
}

function drawKey(
  grid: ChartGrid,
  group: Cell,
  at: { start: number; y: number },
  model: QuadrantModel,
  ctx: TextRenderContext,
  colours: TextColours
): void {
  const { start, y } = at;
  let col = start;
  for (const item of group.occupants) {
    if (item !== group.occupants[0]) {
      grid.write(col, y, ' / ', 'label');
      col += 3;
    }
    const pointLabel = label(item.point.text, ctx);
    const name = `${pointLabel.text} (${item.source.x}, ${item.source.y})`;
    const color = pointColor(item, colours);
    grid.write(
      col,
      y,
      { ...pointLabel, text: name },
      'label',
      item.index,
      color ? { foreground: color } : undefined
    );
    col += cellWidth(name);
    if (droppedStyle(item, model)) colours.lose(item.point.ast);
  }
}

function pointBackground(f: Frame, cell: Cell, backgrounds: readonly (string | undefined)[]) {
  const centre = f.halfWidth + 1;
  if (cell.x === centre || cell.y === f.mid) return undefined;
  if (cell.y < f.mid) return backgrounds[cell.x > centre ? 0 : 1];
  return backgrounds[cell.x < centre ? 2 : 3];
}

function pointGroups(
  grid: ChartGrid,
  model: QuadrantModel,
  layout: QuadrantLayout,
  f: Frame,
  firstRow: number,
  { ctx, colours, backgrounds }: PaintContext & { backgrounds: readonly (string | undefined)[] }
): void {
  let y = firstRow;
  let key = 0;
  for (const group of groups(model, layout, f)) {
    const marker = String(++key);
    const first = group.occupants[0]!;
    const ink = pointColor(first, colours);
    const foreground = ink ? { foreground: ink } : undefined;
    const background = pointBackground(f, group, backgrounds);
    grid.write(group.x, group.y, marker, 'series', first.index, {
      ...foreground,
      ...(background && { background }),
    });
    grid.write(0, y, marker, 'series', first.index, foreground);
    drawKey(grid, group, { start: marker.length + 2, y }, model, ctx, colours);
    y++;
  }
}

export function ascii(
  model: QuadrantModel,
  layout: QuadrantLayout,
  ctx: TextRenderContext
): string {
  warnTextAccessibility(model, ctx);
  const grid = new ChartGrid(ctx.styleCells, ctx.limits.maxLayoutWork);
  const { charset, maxWidth = 65 } = asciiOptions(ctx.config);
  const emphasis = new ChartEmphasis(ctx);
  const colours = new TextColours(ctx);
  const read = (anchor: QuadrantTextAnchor, id?: string) => {
    const value = label(anchor, ctx, charset === 'ascii');
    emphasis.check(id, value.measured);
    return value;
  };
  const usedClasses = new Set(model.points.map((point) => point.className));
  for (const [name, cls] of model.classes) if (!usedClasses.has(name)) colours.lose(cls.ast);
  const names = layout.quadrants.map((q) => {
    const value = read(q.text, q.ast);
    return value.text ? value : { text: 'Q' + q.quadrant };
  });
  for (const p of layout.points) read(p.text, p.ast);

  const endpoints = new Map(
    layout.axisLabels.map((a) => [a.axis + '-' + a.end, read(a.text, a.ast)])
  );
  const digits = String(Math.max(1, layout.points.length)).length;
  const halfWidth = Math.max(
    digits * 3,
    Math.min(Math.max(14, ...names.map((n) => cellWidth(n.text))), Math.floor((maxWidth - 3) / 2))
  );
  let y = 0;
  if (layout.title) grid.write(0, y++, read(layout.title, layout.title.ast), 'label');
  const upper = endpoints.get('y-end');
  if (upper?.text) grid.write(0, y++, upper, 'axis');
  const f: Frame = { top: y, mid: y + 6, bottom: y + 12, halfWidth, digits };
  const notes: { prefix: string; value: ChartLabel }[] = [];
  drawFrame(grid, f, glyphSetOf(ctx.config));
  const backgrounds = drawNames(grid, layout, names, f, notes, { ctx, colours });
  y = f.bottom + 1;
  const lower = endpoints.get('y-start');
  if (lower?.text) grid.write(0, y++, lower, 'axis');
  const start = endpoints.get('x-start') ?? { text: '' };
  const end = endpoints.get('x-end') ?? { text: '' };
  if (start.text || end.text) {
    grid.write(0, y, start, 'axis');
    grid.write(
      Math.max(cellWidth(start.text) + 1, halfWidth * 2 + 3 - cellWidth(end.text)),
      y++,
      end,
      'axis'
    );
  }
  for (const note of notes) {
    grid.write(0, y, note.prefix, 'label');
    grid.write(note.prefix.length, y++, note.value, 'label');
  }
  pointGroups(grid, model, layout, f, y + 1, { ctx, colours, backgrounds });
  colours.finish();
  emphasis.finish();
  return grid.toString();
}

function drawNames(
  grid: ChartGrid,
  layout: QuadrantLayout,
  names: ChartLabel[],
  f: Frame,
  notes: { prefix: string; value: ChartLabel }[],
  { ctx, colours }: PaintContext
): (string | undefined)[] {
  const backgrounds: (string | undefined)[] = [];
  for (const q of layout.quadrants) {
    const right = q.quadrant === 1 || q.quadrant === 4;
    const lower = q.quadrant >= 3;
    const x = right ? f.halfWidth + 2 : 1;
    const top = lower ? f.mid + 1 : f.top + 1;
    let name = names[q.quadrant - 1]!;
    if (cellWidth(name.text) > f.halfWidth) {
      notes.push({ prefix: `Q${q.quadrant}  `, value: name });
      name = { text: `Q${q.quadrant}` };
    }
    const background = colours.theme(`quadrant${q.quadrant}Fill`, q.ast);
    backgrounds[q.quadrant - 1] = background;
    const foreground = colours.theme(`quadrant${q.quadrant}TextFill`, q.ast);
    fillQuadrant(ctx, x, top, f.halfWidth, background);
    grid.write(x, top, name, 'label', undefined, {
      ...(foreground && { foreground }),
      ...(background && { background }),
    });
  }
  return backgrounds;
}

function fillQuadrant(
  ctx: TextRenderContext,
  x: number,
  top: number,
  width: number,
  background: string | undefined
): void {
  if (!background || !ctx.styleCells) return;
  for (let y = top; y < top + 5; y++)
    ctx.styleCells(x, y, width, { role: 'fill', style: { background } });
}
