import type { TextRenderContext } from '@mermaid-js/core';
import {
  Canvas,
  INTO,
  opposite,
  repairRoutes,
  sideOf,
  type GlyphSet,
} from '@mermaid-js/core/ascii';
import {
  asciiRoute,
  cellRect,
  cellsOf,
  clearGaps,
  drawEdgeLabels,
  drawFrames,
  drawLineCells,
  finish,
  glyphSetOf,
  onFrame,
  tee,
} from '@mermaid-js/shared/ascii';
import { boxOwnership } from '@mermaid-js/shared/ascii/styles';
import type { Point } from '@mermaid-js/core/layout';
import { completeLayout, type CompleteStateLayout, type StateLayout } from './layout/layout.ts';
import { drawNodes, labelWriter } from './ascii/nodes.ts';
import { warningsOf } from './ascii/warnings.ts';
import type { StateModel } from './parser/index.ts';

function dividers(canvas: Canvas, glyphs: GlyphSet, layout: CompleteStateLayout): void {
  for (const d of layout.dividers) {
    const group = layout.groups.get(d.composite);
    if (!group) continue;
    const box = cellRect(group);
    const vertical = d.x1 === d.x2;
    const min = vertical ? box.y : box.x;
    const span = vertical ? box.height : box.width;
    const a = Math.max(min + 1, Math.round(vertical ? d.y1 : d.x1));
    const b = Math.min(min + span - 2, Math.round(vertical ? d.y2 : d.x2));
    for (let p = a; p <= b; p++)
      canvas.draw(
        vertical ? Math.round(d.x1) : p,
        vertical ? p : Math.round(d.y1),
        vertical ? glyphs.dotted.v : glyphs.dotted.h
      );
  }
}

export function ascii(model: StateModel, incoming: StateLayout, ctx: TextRenderContext): string {
  const layout = completeLayout(model, incoming, ctx);
  const { state } = layout;
  const canvas = new Canvas(0, 0, ctx.styleCells);
  const owners = canvas.ownership;
  const glyphs = glyphSetOf(ctx.config);
  const write = labelWriter(state, glyphs, !!owners);
  const gaps: Point[] = [];
  for (const group of state.groups) {
    if (group.region) continue;
    const box = layout.groups.get(group.id);
    if (box) boxOwnership(canvas, group.style, cellRect(box));
    gaps.push(...drawFrames(canvas, glyphs, [group], layout, write));
  }
  if (owners) owners.owner = { role: 'border' };
  dividers(canvas, glyphs, layout);
  // Dividers mark concurrency. A transition can run through a region boundary.
  const frames = new Map(layout.groups);
  for (const ids of state.regions.values()) for (const id of ids) frames.delete(id);
  const { routes, unresolved } = repairRoutes(state.graph, { ...layout, groups: frames });
  const warning = asciiRoute(unresolved, 'state transitions');
  if (warning) ctx.warn(warning);
  const ends = [];
  if (owners) owners.owner = { role: 'connector' };
  for (const e of state.edges) {
    const placed = layout.edges.get(e.id);
    const cells = cellsOf(routes.get(e.id) ?? []);
    if (!placed || !cells.length) continue;
    const start = { at: e.source, cell: cells[0]!, into: INTO[placed.ports.source] };
    const end = { at: e.target, cell: cells[cells.length - 1]!, into: INTO[placed.ports.target] };
    drawLineCells(
      canvas,
      glyphs,
      cells,
      start.into,
      end.into,
      e.note ? { dotted: glyphs.dotted } : {}
    );
    ends.push(start);
    if (e.note) ends.push(end);
    else
      canvas.set(
        end.cell.x,
        end.cell.y,
        sideOf(glyphs.head, onFrame(layout, end) ? opposite(end.into) : end.into)
      );
  }
  clearGaps(canvas, glyphs, gaps);
  drawEdgeLabels(canvas, state.edges, layout, write);
  drawNodes(canvas, glyphs, state, layout, write);
  if (owners) owners.owner = { role: 'connector' };
  for (const end of ends)
    if (!onFrame(layout, end)) tee(canvas, glyphs.tee, glyphs.name === 'unicode', end);
  warningsOf(model, state, ctx);
  return finish(canvas, model.title, ctx.config.ascii?.maxWidth, ctx);
}
