import type { TextRenderContext } from '@mermaid-js/core';
import {
  Canvas,
  drawBox,
  drawText,
  repairRoutes,
  type CellRect,
  type GlyphSet,
} from '@mermaid-js/core/ascii';
import {
  asciiRoute,
  cellRect,
  clearGaps,
  drawEdgeLabels,
  drawFrames,
  drawRule,
  type LabelWriter,
  prepareTextTitle,
  finish,
  glyphSetOf,
  listWriter,
  textOf,
  trimmed,
  writeBoxLabel,
} from '@mermaid-js/shared/ascii';
import {
  prepareClass,
  type ClassBoxView,
  type ClassLayout,
  type ClassPrepared,
  type ClassRow,
} from './layout/index.ts';
import type { ClassModel } from './parser/model.ts';
import { styleCache } from './styles.ts';
import { boxOwnership, labelOwnership } from '@mermaid-js/shared/ascii/styles';
import type { CheckedStyle } from '@mermaid-js/core/svg';
import { warningsOf } from './ascii/warnings.ts';
import { crossingKey, drawEdges, endLabel, endpoints, markerKey } from './ascii/edges.ts';

function drawClass(
  canvas: Canvas,
  glyphs: GlyphSet,
  box: ClassBoxView,
  r: CellRect,
  style?: CheckedStyle
): void {
  boxOwnership(canvas, style, r);
  drawBox(canvas, glyphs, r);
  const write = listWriter(glyphs);
  const row = (item: ClassRow) => {
    const y = r.y + Math.round(item.y);
    if (item.anchor === 'middle') {
      write(canvas, item.label, r.x + 1, y, r.width - 2);
      labelOwnership(canvas, item.label, r.x + 1, y, r.width - 2, { style, base: item.style });
    } else {
      item.label.lines.forEach((_, i) =>
        drawText(canvas, r.x + item.x, y + i, textOf(item.label, i))
      );
      labelOwnership(canvas, item.label, r.x + item.x, y, r.width, { style, leftAligned: true });
    }
  };
  if (box.annotation) row(box.annotation);
  row(box.name);
  for (const part of box.compartments) {
    drawRule(canvas, glyphs, r, r.y + Math.round(part.top));
    for (const member of part.rows) row(member);
  }
}

function drawNodes(
  canvas: Canvas,
  glyphs: GlyphSet,
  view: ClassPrepared,
  layout: ClassLayout,
  write: LabelWriter,
  styleOf?: ReturnType<typeof styleCache>
): void {
  for (const node of [...view.boxes, ...view.notes, ...view.interfaces]) {
    const box = layout.nodes.get(node.layoutId);
    if (!box) continue;
    const r = cellRect(box);
    if (node.kind === 'class') drawClass(canvas, glyphs, node, r, styleOf?.(node.node));
    else {
      if (node.kind === 'note') {
        boxOwnership(canvas, undefined, r);
        drawBox(canvas, glyphs, r, { form: 'rounded' });
      }
      writeBoxLabel(canvas, node.label, r, write);
    }
  }
}

/** Draw the routed cell graph and its measured class compartments (D931). */
export function ascii(model: ClassModel, layout: ClassLayout, ctx: TextRenderContext): string {
  const view = layout.class ?? prepareClass(model, ctx);
  const glyphs = glyphSetOf(ctx.config);
  const canvas = new Canvas(0, 0, ctx.styleCells, ctx.limits.maxLayoutWork);
  const owners = canvas.ownership;
  const styleOf = styleCache(model, ctx);
  const plainWrite = listWriter(glyphs);
  const write: LabelWriter = owners
    ? (target, label, x, y, width) => {
        plainWrite(target, label, x, y, width);
        labelOwnership(target, label, x, y, width);
      }
    : plainWrite;
  const frames = view.groups.map((g) => ({ id: g.layoutId, label: g.label }));
  const gaps = drawFrames(canvas, glyphs, frames, layout, write);
  const { routes, unresolved } = repairRoutes(view.graph, layout);
  if (owners) owners.owner = { role: 'connector' };
  const { ends, crossings } = drawEdges(canvas, glyphs, view.edges, layout, routes);
  clearGaps(canvas, glyphs, gaps);
  const labels = view.edges.flatMap((e) => (e.label ? [{ id: e.layoutId, label: e.label }] : []));
  drawEdgeLabels(canvas, labels, layout, write);
  drawNodes(canvas, glyphs, view, layout, write, owners ? styleOf : undefined);
  if (owners) owners.owner = { role: 'connector' };
  endpoints(canvas, glyphs, ends);
  for (const e of view.edges) {
    const placed = layout.edges.get(e.layoutId);
    endLabel(canvas, write, e.startLabel, placed?.startLabel);
    endLabel(canvas, write, e.endLabel, placed?.endLabel);
  }
  const title = prepareTextTitle(ctx.title, ctx, warningsOf(model, view, ctx, styleOf));
  const warning = asciiRoute(unresolved, 'relationships');
  if (warning) ctx.warn(warning);
  const drawing = finish(canvas, title, ctx.config.ascii?.maxWidth, ctx);
  const key = markerKey(view.edges, glyphs);
  if (crossings.length) {
    const body = trimmed(canvas);
    const heading = drawing.split('\n').length - body.text.split('\n').length;
    key.push(...crossingKey(crossings, glyphs, body.left, body.top - heading));
  }
  if (ctx.styleCells && key.length) {
    const start = drawing.split('\n').length + 1;
    key.forEach((entry, i) => {
      const symbol = entry.indexOf(' ');
      ctx.styleCells!(0, start + i, symbol, { role: 'connector' });
      ctx.styleCells!(symbol + 1, start + i, Infinity, { role: 'label' });
    });
  }
  return key.length ? [drawing, '', ...key].join('\n') : drawing;
}
