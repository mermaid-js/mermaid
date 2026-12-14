// The block text drawing with its warnings, from core's `ascii` options: what the `ascii` hook
// writes out, and what the conformance specs read (`./testing`: the grid, the routes).
import type { TextRenderContext } from '@mermaid-js/core';
import { ascii as asciiGlyphs, asciiOptions, unicode } from '@mermaid-js/core/ascii';
import { blockStyles } from '../styles.ts';
import type { BlockModel } from '../model.ts';
import { drawBlock, type BlockDrawing } from './draw.ts';
import { BLOCK_TEXT_METRICS } from './metrics.ts';
import { asciiWarnings, type AsciiWarning } from './warnings.ts';

/** What the hook reads of core's `TextRenderContext`. */
export type BlockAsciiContext = Pick<TextRenderContext, 'config' | 'warn'> &
  Partial<Pick<TextRenderContext, 'ast' | 'inline' | 'styleCells'>>;

/** The drawing and the grid it was drawn from (the conformance specs read the grid). */
export function drawBlockText(
  model: BlockModel,
  ctx: BlockAsciiContext
): BlockDrawing & { readonly warnings: readonly AsciiWarning[] } {
  const { charset, padding, maxWidth } = asciiOptions(ctx.config);
  const styleOf = ctx.styleCells ? blockStyles(model, ctx.warn) : undefined;
  const drawn = drawBlock(model, {
    styleOf,
    glyphs: charset === 'ascii' ? asciiGlyphs : unicode,
    spacing: BLOCK_TEXT_METRICS.spacing[padding],
    ...(maxWidth !== undefined ? { maxWidth } : {}),
    ...(ctx.inline ? { inline: ctx.inline } : {}),
    styleCells: ctx.styleCells,
    labels: ctx,
  });
  const labels = { styleOf, labels: ctx, ...(ctx.inline ? { inline: ctx.inline } : {}) };
  const warnings = asciiWarnings(model, drawn.grid, drawn.forced, ctx.ast, labels);
  return { ...drawn, warnings };
}
