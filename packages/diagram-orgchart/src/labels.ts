import type { RenderContext } from '@mermaid-js/core';
import { decodeEntities, layoutLabel } from '@mermaid-js/core/text';
import type { FontKey, MeasuredLabel, StyleBits } from '@mermaid-js/core/text';
import { readLabel } from '@mermaid-js/core/text/markdown-warning';

export interface OrgChartLabel {
  readonly measured: MeasuredLabel;
  readonly plain?: string;
  readonly width: number;
  readonly height: number;
}

export function measureLabel(
  text: string,
  markdown: boolean | undefined,
  font: FontKey,
  style: StyleBits,
  ctx: RenderContext
): OrgChartLabel {
  const source = readLabel(markdown ? text.slice(1, -1) : text, { markdown }, ctx);
  const measured = layoutLabel(source.text, font, Infinity, ctx.measurer, {
    ...source,
    style,
    inline: ctx.inline,
  });
  const run = measured.lines[0]?.[0];
  const plainText = decodeEntities(text);
  const plain =
    measured.lines.length === 1 &&
    measured.lines[0]?.length === 1 &&
    run?.text === plainText &&
    run.style === style &&
    !run.link &&
    run.kind !== 'box'
      ? plainText
      : undefined;
  const metrics = ctx.measurer.metrics(font);
  return {
    measured,
    plain,
    width: plain === undefined ? measured.width : ctx.measurer.width(plain, font, style),
    height: plain === undefined ? measured.height : metrics.ascent + metrics.descent,
  };
}
