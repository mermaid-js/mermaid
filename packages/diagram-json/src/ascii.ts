/**
 * The JSON diagram's text output (#1532, D76, DESIGN §6.3), a separate lazily loaded entry
 * (`@mermaid-js/diagram-json/ascii`, manifest key `ascii`) so SVG renders never load it.
 *
 * The boxes are measured again with the cell table (`ascii/metrics.ts`) and the cell measurer
 * and laid out on the grid (`LayoutGraph.grid`) by the same engine. Each box is a frame with
 * its header and aligned rows; each edge leaves from its row on the frame's side in LR and RL
 * (`ascii/route.ts`). Highlights have no text form (D842).
 */
import type { TextRenderContext } from '@mermaid-js/core';
import { cellProfile } from '@mermaid-js/core/layout';
import { asciiOptions, cellMeasurer } from '@mermaid-js/core/ascii';
import { glyphSetOf } from '@mermaid-js/shared/ascii';
import { cellMetrics } from './ascii/metrics.ts';
import { partiallyStyled } from '@mermaid-js/shared/ascii/styles';
import { drawJson } from './ascii/draw.ts';
import { cellDrawing } from './ascii/route.ts';
import { asciiWarnings } from './ascii/warnings.ts';
import { layoutJson, type JsonLayout } from './layout/layout.ts';
import type { JsonModel } from './model.ts';

export type { AsciiDroppedFeature, AsciiDroppedWarning, AsciiWarning } from './ascii/warnings.ts';

/**
 * The JSON `ascii` hook (DESIGN §12.1): the drawing as text, `\n` line ends, no trailing
 * spaces, never cropped. The pipeline's layout was measured with the px table, so the model is
 * laid out again in cells, under `ctx.units` (the cell profile; `ascii.padding`'s profile for a
 * caller outside the pipeline). Warns once per feature kind it drops (D82).
 */
export function ascii(
  model: JsonModel,
  _layout: JsonLayout | undefined,
  ctx: TextRenderContext
): string {
  const units = ctx.units.id === 'cell' ? ctx.units : cellProfile(asciiOptions(ctx.config).padding);
  const laid = layoutJson(model, { ...ctx, measurer: cellMeasurer }, cellMetrics(units));
  const json = laid.json!;
  const drawing = cellDrawing(json, laid, model.direction);
  const droppedAliases: string[] = [];
  for (const box of json.boxes) {
    for (const r of box.rows) {
      if (r.row.aliases && r.row.aliases.length > 0) droppedAliases.push(r.row.ast);
    }
  }
  const partial = ctx.styleCells
    ? json.boxes.flatMap((box) =>
        [box, ...box.rows].flatMap((item) =>
          item.style && partiallyStyled(item.style, false)
            ? ['id' in item ? item.id : item.row.ast]
            : []
        )
      )
    : undefined;
  for (const w of asciiWarnings(model, drawing.routes.size > 0, ctx.ast, droppedAliases, partial))
    ctx.warn(w);
  return drawJson(json, drawing, glyphSetOf(ctx.config), ctx.styleCells);
}
