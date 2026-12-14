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
  droppedFeatures,
  finish,
  glyphSetOf,
  listWriter,
  textOf,
  writeBoxLabel,
} from '@mermaid-js/shared/ascii';
import {
  prepareClass,
  type ClassBoxView,
  type ClassLayout,
  type ClassRow,
} from './layout/index.ts';
import type { ClassModel } from './parser/model.ts';
import { drawEdges, endLabel, endpoints, markerKey } from './ascii/edges.ts';

function drawClass(canvas: Canvas, glyphs: GlyphSet, box: ClassBoxView, r: CellRect): void {
  drawBox(canvas, glyphs, r);
  const write = listWriter(glyphs);
  const row = (item: ClassRow) => {
    const y = r.y + Math.round(item.y);
    if (item.anchor === 'middle') write(canvas, item.label, r.x + 1, y, r.width - 2);
    else
      item.label.lines.forEach((_, i) =>
        drawText(canvas, r.x + item.x, y + i, textOf(item.label, i))
      );
  };
  if (box.annotation) row(box.annotation);
  row(box.name);
  for (const part of box.compartments) {
    drawRule(canvas, glyphs, r, r.y + Math.round(part.top));
    for (const member of part.rows) row(member);
  }
}

function reportDrops(model: ClassModel, ctx: TextRenderContext): void {
  const dropped = droppedFeatures(
    {
      style: 'colours and styles',
      link: 'links, callbacks and tooltips',
      accessibility: 'accessibility metadata',
      emphasis: 'member emphasis',
    },
    {
      style: ['Style', 'ClassDef', 'CssClass'],
      link: ['Click'],
      accessibility: ['AccTitle', 'AccDescr'],
    }
  );
  for (const node of model.classes) {
    if (node.styles.length || node.classes.some((c) => c !== 'default'))
      dropped.add('style', node.ast);
    if (node.link || node.tooltip || node.haveCallback) dropped.add('link', node.ast);
    for (const member of [...node.attributes, ...node.methods])
      if (member.classifier) dropped.add('emphasis', member.ast);
  }
  for (const warning of dropped.warnings(ctx.ast)) ctx.warn(warning);
}

/** Draw the routed cell graph and its measured class compartments (D931). */
export function ascii(model: ClassModel, layout: ClassLayout, ctx: TextRenderContext): string {
  const view = layout.class ?? prepareClass(model, ctx);
  const glyphs = glyphSetOf(ctx.config);
  const canvas = new Canvas();
  const write = listWriter(glyphs);
  const frames = view.groups.map((g) => ({ id: g.layoutId, label: g.label }));
  const gaps = drawFrames(canvas, glyphs, frames, layout, write);
  const { routes, unresolved } = repairRoutes(view.graph, layout);
  const ends = drawEdges(canvas, glyphs, view.edges, layout, routes);
  clearGaps(canvas, glyphs, gaps);
  const labels = view.edges.flatMap((e) => (e.label ? [{ id: e.layoutId, label: e.label }] : []));
  drawEdgeLabels(canvas, labels, layout, write);
  for (const node of [...view.boxes, ...view.notes, ...view.interfaces]) {
    const box = layout.nodes.get(node.layoutId);
    if (!box) continue;
    const r = cellRect(box);
    if (node.kind === 'class') drawClass(canvas, glyphs, node, r);
    else {
      if (node.kind === 'note') drawBox(canvas, glyphs, r, { form: 'rounded' });
      writeBoxLabel(canvas, node.label, r, write);
    }
  }
  endpoints(canvas, glyphs, ends);
  for (const e of view.edges) {
    const placed = layout.edges.get(e.layoutId);
    endLabel(canvas, glyphs, e.startLabel, placed?.startLabel);
    endLabel(canvas, glyphs, e.endLabel, placed?.endLabel);
  }
  reportDrops(model, ctx);
  const warning = asciiRoute(unresolved, 'relationships');
  if (warning) ctx.warn(warning);
  const drawing = finish(canvas, ctx.title, ctx.config.ascii?.maxWidth, ctx);
  const key = markerKey(view.edges, glyphs);
  return key.length ? [drawing, '', ...key].join('\n') : drawing;
}
