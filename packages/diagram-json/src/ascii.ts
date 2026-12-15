/**
 * The JSON diagram's text output (#1532, D76, DESIGN §6.3), a separate lazily loaded entry
 * (`@mermaid-js/diagram-json/ascii`, manifest key `ascii`) so SVG renders never load it.
 *
 * The normal layout measures boxes using the cell profile and cell measurer
 * and lays them out on the grid (`LayoutGraph.grid`) by the same engine. Each box is a frame with
 * its header and aligned rows; each edge leaves from its row on the frame's side in LR and RL
 * (`ascii/route.ts`). Highlights have no text form (D842).
 */
import type { TextRenderContext } from '@mermaid-js/core';
import { cellProfile } from '@mermaid-js/core/layout';
import { asciiOptions, cellMeasurer } from '@mermaid-js/core/ascii';
import { glyphSetOf } from '@mermaid-js/shared/ascii';
import { cellMetrics } from './layout/metrics.ts';
import { styleSources } from '@mermaid-js/shared/ascii/style-sources';
import { drawJson } from './ascii/draw.ts';
import { placeRowPorts, placedDrawing, type CellLayout } from './ascii/route.ts';
import { asciiWarnings } from './ascii/warnings.ts';
import { layoutJson, prepareJson, type BoxView } from './layout/layout.ts';
import type { JsonModel } from './model.ts';

export type { AsciiDroppedFeature, AsciiDroppedWarning, AsciiWarning } from './ascii/warnings.ts';

/** Restore only the measured views if a postLayout extension returned the public graph fields. */
function complete(model: JsonModel, incoming: CellLayout | undefined, ctx: TextRenderContext) {
  if (incoming?.rowPortsPlaced && incoming.json) return { laid: incoming, json: incoming.json };
  const units = ctx.units.id === 'cell' ? ctx.units : cellProfile(asciiOptions(ctx.config).padding);
  const metrics = cellMetrics(units);
  const cellContext = { ...ctx, units, measurer: cellMeasurer };
  if (incoming && !incoming.json)
    return {
      laid: incoming,
      json: prepareJson(model, { ...cellContext, warn: () => undefined }, metrics),
    };
  // A direct call may pass a pixel placement or omit placement entirely.
  const layout =
    incoming?.json?.graph.grid === undefined ? layoutJson(model, cellContext, metrics) : incoming;
  return { laid: placeRowPorts(model, layout), json: layout.json! };
}

/** Draw the final cell layout after row ports and rank gaps have been fixed (D86, D931). */
export function ascii(
  model: JsonModel,
  incoming: CellLayout | undefined,
  ctx: TextRenderContext
): string {
  const { laid, json } = complete(model, incoming, ctx);
  const drawing = placedDrawing(laid, json, model.direction);
  const droppedAliases: string[] = [];
  for (const box of json.boxes) {
    for (const r of box.rows) {
      if (r.row.aliases && r.row.aliases.length > 0) droppedAliases.push(r.row.ast);
    }
  }
  const partial = ctx.styleCells ? partialStyles(model, json.boxes, ctx.ast) : undefined;
  for (const w of asciiWarnings(model, drawing.routes.size > 0, ctx.ast, droppedAliases, partial))
    ctx.warn(w);
  return drawJson(json, drawing, glyphSetOf(ctx.config), ctx);
}

function partialStyles(
  model: JsonModel,
  boxes: readonly BoxView[],
  ast: TextRenderContext['ast']
): string[] {
  const sources = styleSources(ast, 'append');
  const classes = new Map(model.styled.map((s) => [s.ast, s.classes]));
  const ids: string[] = [];
  for (const box of boxes) {
    if (box.style)
      ids.push(...sources(box.id, box.id, ['default', ...(classes.get(box.id) ?? [])], box.style));
    for (const { row, style } of box.rows) {
      if (style) ids.push(...sources(row.ast, row.ast, classes.get(row.ast) ?? [], style));
    }
  }
  return ids;
}

/** The cell layout returned by the diagram's ordinary layout method before postLayout. */
export function layoutCells(model: JsonModel, ctx: TextRenderContext): CellLayout {
  return placeRowPorts(model, layoutJson(model, ctx));
}
