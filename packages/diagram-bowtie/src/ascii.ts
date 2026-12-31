import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions, Canvas, cellWidth } from '@mermaid-js/core/ascii';
import { layoutLabel, type MeasuredLabel } from '@mermaid-js/core/text';
import { warnTextAccessibility } from '@mermaid-js/shared/ascii';
import {
  drawMeasuredLabel,
  drawOwnedText,
  TextColours,
  textInk,
  warnLostLabelStyles,
} from '@mermaid-js/shared/ascii/labels';
import { bowtieLabelSource } from './label-source.ts';
import type { BowtieModel, BowtiePath } from './model.ts';

const FONT = { family: '', size: 1, weight: 400 } as const;

interface Drawing {
  readonly canvas: Canvas;
  readonly ctx: TextRenderContext;
  readonly colours: TextColours;
  readonly fields: { label: MeasuredLabel; ast: string }[];
  readonly wrap: number;
  row: number;
}

function measure(
  text: string,
  markdown: boolean | undefined,
  ctx: TextRenderContext,
  width: number
): MeasuredLabel {
  const source = bowtieLabelSource(text, markdown, ctx);
  return layoutLabel(source.text, FONT, width, ctx.measurer, {
    ...source,
    ...(ctx.inline && { inline: ctx.inline }),
    keepWords: true,
  });
}

function drawNodes(model: BowtieModel, drawing: Drawing): void {
  const { canvas, ctx, colours, fields, wrap } = drawing;
  drawOwnedText(canvas, 0, drawing.row++, 'Nodes', { role: 'label' });
  for (const node of model.nodes) {
    const style = textInk(
      colours.theme('textColor', node.ast),
      colours.theme('primaryColor', node.ast)
    ).style;
    drawOwnedText(canvas, 0, drawing.row++, `${node.kind} ${node.id}`, {
      role: 'label',
      style: { ...style, bold: true },
    });
    const label = measure(node.label, node.markdown, ctx, wrap);
    fields.push({ label, ast: node.ast });
    drawing.row += drawMeasuredLabel(canvas, label, 2, drawing.row, undefined, style);
  }
}

function drawPath(path: BowtiePath, index: number, drawing: Drawing): void {
  const { canvas, ctx, colours } = drawing;
  const label = textInk(colours.theme('textColor', path.ast));
  const connector = textInk(colours.theme('lineColor', path.ast));
  drawOwnedText(canvas, 0, drawing.row++, `${path.kind} [${path.ast}]`, {
    role: 'label',
    series: index,
    ...label,
  });
  const arrow = asciiOptions(ctx.config).charset === 'ascii' ? ' -> ' : ' → ';
  let column = 2;
  for (const [i, id] of path.nodes.entries()) {
    if (i > 0) {
      drawOwnedText(canvas, column, drawing.row, arrow, {
        role: 'connector',
        series: index,
        ...connector,
      });
      column += cellWidth(arrow);
    }
    drawOwnedText(canvas, column, drawing.row, id, { role: 'label', series: index, ...label });
    column += cellWidth(id);
  }
  drawing.row++;
}

/** A typed inventory and keyed paths retain the reading task without implying new connections. */
export function ascii(model: BowtieModel, _layout: unknown, ctx: TextRenderContext): string {
  const { maxWidth } = asciiOptions(ctx.config);
  const width = maxWidth ?? Infinity;
  const titleText = model.title ?? ctx.title;
  const title = titleText ? measure(titleText, model.titleMarkdown, ctx, width) : undefined;
  const drawing: Drawing = {
    canvas: new Canvas(0, 0, ctx.styleCells, ctx.limits.maxLayoutWork),
    ctx,
    colours: new TextColours(ctx),
    fields: [],
    wrap: Math.max(1, width - 2),
    row: title ? title.lines.length + 1 : 0,
  };
  drawNodes(model, drawing);
  drawOwnedText(drawing.canvas, 0, ++drawing.row, 'Supplied paths', { role: 'label' });
  drawing.row++;
  model.paths.forEach((path, index) => drawPath(path, index, drawing));
  if (title) {
    const x = Math.max(0, Math.floor((drawing.canvas.columns - title.width) / 2));
    drawMeasuredLabel(drawing.canvas, title, x, 0);
  }
  warnLostLabelStyles(ctx, title, drawing.fields);
  warnTextAccessibility(model, ctx);
  drawing.colours.finish();
  drawing.canvas.ownership?.finish(0, 0, []);
  return drawing.canvas.toString();
}
