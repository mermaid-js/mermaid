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
  prepareTextTitle,
  finish,
  glyphSetOf,
  onFrame,
  tee,
} from '@mermaid-js/shared/ascii';
import { boxOwnership } from '@mermaid-js/shared/ascii/styles';
import type { Point } from '@mermaid-js/core/layout';
import { completeLayout, type CompleteStateLayout, type StateLayout } from './layout/layout.ts';
import { drawNodes, labelWriter } from './ascii/nodes.ts';
import { FramePorts } from './ascii/ports.ts';
import { warningsOf } from './ascii/warnings.ts';
import type { StateModel } from './parser/index.ts';

interface Drawing {
  canvas: Canvas;
  glyphs: GlyphSet;
  layout: CompleteStateLayout;
  write: ReturnType<typeof labelWriter>;
}

function dividers({ canvas, glyphs, layout }: Drawing): void {
  for (const d of layout.dividers) {
    const group = layout.groups.get(d.composite);
    if (!group) continue;
    const box = cellRect(group);
    if (d.x1 === d.x2) {
      const first = Math.max(box.y + 1, Math.round(d.y1));
      const last = Math.min(box.y + box.height - 2, Math.round(d.y2));
      for (let y = first; y <= last; y++) canvas.draw(Math.round(d.x1), y, glyphs.dotted.v);
    } else {
      const first = Math.max(box.x + 1, Math.round(d.x1));
      const last = Math.min(box.x + box.width - 2, Math.round(d.x2));
      for (let x = first; x <= last; x++) canvas.draw(x, Math.round(d.y1), glyphs.dotted.h);
    }
  }
}

function frameGroups({ canvas, glyphs, layout, write }: Drawing): Point[] {
  const { state } = layout;
  const gaps: Point[] = [];
  for (const group of state.groups) {
    if (group.region) continue;
    const box = layout.groups.get(group.id);
    if (box) boxOwnership(canvas, group.style, cellRect(box));
    gaps.push(...drawFrames(canvas, glyphs, [group], layout, write));
  }
  return gaps;
}

/** A transition leaving a composite through its title needs an uninterrupted border port.
 * Seat that title on the first padding row and let the repair router reserve its new cells. */
function clearTitlePorts(layout: CompleteStateLayout): CompleteStateLayout {
  const groups = new Map(layout.groups);
  const titles = new Map(layout.state.groups.map((g) => [g.id, g.label]));
  for (const e of layout.state.edges) {
    const group = groups.get(e.source);
    const edge = layout.edges.get(e.id);
    const port = edge?.points[0];
    const label = titles.get(e.source);
    if (!group || !label || !port || edge.ports.source !== 'top') continue;
    const rect = cellRect({ ...group.title, width: label.width, height: label.height });
    if (rect.y === Math.round(port.y) + 1 && port.x >= rect.x && port.x < rect.x + rect.width)
      groups.set(e.source, { ...group, title: { x: group.title.x, y: group.title.y + 1 } });
  }
  return { ...layout, groups };
}

function repair(layout: CompleteStateLayout, ctx: TextRenderContext) {
  const { state } = layout;
  // Dividers mark concurrency. A transition can run through a region boundary.
  const frames = new Map(layout.groups);
  for (const ids of state.regions.values()) for (const id of ids) frames.delete(id);
  const { routes, unresolved } = repairRoutes(state.graph, { ...layout, groups: frames });
  const ports = new FramePorts();
  for (const edge of state.edges) {
    if (edge.note) continue;
    const route = routes.get(edge.id);
    const placed = layout.edges.get(edge.id);
    if (!placed || !route?.length) continue;
    if (frames.has(edge.source))
      ports.add(edge.id, edge.source, placed.ports.source, false, route[0]!);
    if (frames.has(edge.target))
      ports.add(edge.id, edge.target, placed.ports.target, true, route[route.length - 1]!);
  }
  const warning = asciiRoute([...unresolved, ...ports.contacts()], 'state transitions');
  if (warning) ctx.warn(warning);
  return routes;
}

function transitions({ canvas, glyphs, layout }: Drawing, routes: ReturnType<typeof repair>) {
  const { state } = layout;
  const owners = canvas.ownership;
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
  return ends;
}

export function ascii(model: StateModel, incoming: StateLayout, ctx: TextRenderContext): string {
  const layout = clearTitlePorts(completeLayout(model, incoming, ctx));
  const { state } = layout;
  const canvas = new Canvas(0, 0, ctx.styleCells, ctx.limits.maxLayoutWork);
  const owners = canvas.ownership;
  const glyphs = glyphSetOf(ctx.config);
  const write = labelWriter(state, glyphs, !!owners);
  const drawing = { canvas, glyphs, layout, write };
  const gaps = frameGroups(drawing);
  if (owners) owners.owner = { role: 'border' };
  dividers(drawing);
  const ends = transitions(drawing, repair(layout, ctx));
  clearGaps(canvas, glyphs, gaps);
  drawEdgeLabels(canvas, state.edges, layout, write);
  drawNodes(canvas, glyphs, state, layout, write);
  if (owners) owners.owner = { role: 'connector' };
  for (const end of ends)
    if (!onFrame(layout, end)) tee(canvas, glyphs.tee, glyphs.name === 'unicode', end);
  const title = prepareTextTitle(model.title, ctx, warningsOf(model, state, ctx));
  return finish(canvas, title, ctx.config.ascii?.maxWidth, ctx);
}
