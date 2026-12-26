/**
 * The ishikawa diagram's text output (#586, D498, D320), a separate lazily loaded entry
 * (`@mermaid-js/diagram-ishikawa/ascii`, manifest key `ascii`) so SVG renders never load it.
 *
 * It draws from `IshikawaModel`, not from the layout: the outline is the model's tree, and the
 * fishbone's geometry has no text form (D498). Each label goes through core's label layout in
 * cells and is written as plain text, as the SVG's `<title>` is (`labels.ts`): entities decoded,
 * markup gone, a `<br>` a space. Styled rows preserve bold and italic. Plain text groups their losses under
 * `ASCII_DROPPED` (D82). Math and icons are shown as written, with core's own warnings.
 */
import type { TextRenderContext } from '@mermaid-js/core';
import { cellMeasurer } from '@mermaid-js/core/ascii';
import { layoutLabel, type LabelOptions, type MeasuredLabel } from '@mermaid-js/core/text';
import { drawOutline } from './ascii/outline.ts';
import { ishikawaLabelSource } from './label-source.ts';
import { plainTitle } from './labels.ts';
import type { IshikawaCause, IshikawaModel } from './model.ts';
import { losesEmphasis } from '@mermaid-js/shared/ascii/styles';
import { asciiDropped, glyphSetOf } from '@mermaid-js/shared/ascii';
import type { AsciiDroppedWarning as SharedAsciiDroppedWarning } from '@mermaid-js/shared/ascii';

/** What the hook reads of core's `TextRenderContext`. */
export type IshikawaAsciiContext = Pick<TextRenderContext, 'config' | 'warn' | 'styleCells'> &
  Partial<Pick<TextRenderContext, 'inline'>>;

/** Inline label formatting omitted by text output (D82). */
export type AsciiDroppedWarning = SharedAsciiDroppedWarning<'emphasis'>;

/** The cell measurer ignores the font: one key for every label. */
const FONT = { family: '', size: 1, weight: 400 } as const;

/**
 * The ishikawa `ascii` hook (DESIGN §12.1): the outline as text, `\n` line ends, no trailing
 * spaces, never cropped (the API adds `ASCII_TOO_WIDE`, R-ASCII-8). The layout is not read. An
 * empty body (no effect) is its front-matter title alone, or the empty string with no title, as
 * the SVG draws nothing.
 */
export function ascii(model: IshikawaModel, _layout: unknown, ctx: IshikawaAsciiContext): string {
  const { effect } = model;
  const title = plainTitle(model.title);
  if (!effect) {
    if (title) ctx.styleCells?.(0, 0, Infinity, { role: 'label' });
    return title ?? '';
  }
  const glyphs = glyphSetOf(ctx.config);
  const options: LabelOptions = ctx.inline ? { inline: ctx.inline } : {};
  const dropped: string[] = [];
  const measure = (text: string, ast: string): MeasuredLabel => {
    const source = ishikawaLabelSource(text, ctx);
    const label = layoutLabel(source.text, FONT, Infinity, cellMeasurer, {
      ...options,
      ...source,
    });
    if (losesEmphasis(label, Boolean(ctx.styleCells))) dropped.push(ast);
    return label;
  };
  const head = measure(effect.text, effect.ast);
  const text = drawOutline(
    head,
    model.causes,
    (c: IshikawaCause) => measure(c.text, c.ast),
    glyphs,
    title,
    ctx.styleCells
  );
  if (dropped.length > 0)
    ctx.warn(asciiDropped('emphasis', dropped, 'support for some inline label styles'));
  return text;
}
