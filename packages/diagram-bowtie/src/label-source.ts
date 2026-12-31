import type { LabelSource } from '@mermaid-js/core/text';
import { readLabel, type MarkdownWarningContext } from '@mermaid-js/core/text/markdown-warning';

/** Read supplied labels by the same rule in SVG and text output (D799, D800). */
export function bowtieLabelSource(
  text: string,
  markdown: boolean | undefined,
  ctx: MarkdownWarningContext
): LabelSource {
  return readLabel(text, { markdown: markdown ?? false }, ctx);
}
