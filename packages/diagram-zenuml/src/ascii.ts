/**
 * ZenUML diagram text output (D100, D108, DESIGN §6.3), a lazily loaded entry
 * (`@mermaid-js/diagram-zenuml/ascii`, manifest key `ascii`) so SVG renders never load it.
 *
 * Draws the same {@link ZenumlLayout} the SVG renderer consumes, computed with the cell
 * measurer and cell profile, using core's text-grid kit.
 */
import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions, cellMeasurer } from '@mermaid-js/core/ascii';
import { cellProfile } from '@mermaid-js/core/layout';
import { glyphSetOf } from '@mermaid-js/shared/ascii';
import { drawZenuml } from './ascii/draw.ts';
import { asciiWarnings } from './ascii/warnings.ts';
import { layoutZenuml, type ZenumlLayout } from './layout/index.ts';
import type { ZenumlModel } from './model.ts';

export type {
  AsciiDroppedFeature,
  AsciiDroppedWarning,
  AsciiShapeWarning,
  AsciiWarning,
} from './ascii/warnings.ts';

/** Lays out a ZenUML diagram in cells using the cell measurer and configured cell padding. */
export function layoutAscii(model: ZenumlModel, ctx: TextRenderContext): ZenumlLayout {
  const { padding } = asciiOptions(ctx.config);
  return layoutZenuml(model, { ...ctx, measurer: cellMeasurer, units: cellProfile(padding) });
}

/**
 * The ZenUML `ascii` hook (DESIGN §12.1): returns the diagram as text with `\n` line ends and
 * no trailing spaces. Re-runs layout in cell units when `layout.units !== 'cell'`.
 */
export function ascii(model: ZenumlModel, layout: ZenumlLayout, ctx: TextRenderContext): string {
  const laid = layout.units === 'cell' ? layout : layoutAscii(model, ctx);
  const { maxWidth } = asciiOptions(ctx.config);
  const glyphs = glyphSetOf(ctx.config);
  const warnings = asciiWarnings(model, laid, { ast: ctx.ast });
  for (const w of warnings) ctx.warn(w);
  return drawZenuml(laid, glyphs, {
    ...(laid.title || ctx.title === undefined ? {} : { title: ctx.title }),
    ...(maxWidth !== undefined ? { maxWidth } : {}),
    ctx,
  });
}
