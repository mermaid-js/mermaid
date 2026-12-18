import type { TextRenderContext } from '@mermaid-js/core';
import {
  ascii as asciiGlyphs,
  asciiOptions,
  Canvas,
  cellWidth,
  drawBox,
  unicode,
} from '@mermaid-js/core/ascii';
import type { GlyphSet } from '@mermaid-js/core/ascii';
import { cellsOf, dirOf, drawLineCells } from '@mermaid-js/shared/ascii';
import { drawLabelLine, warnLostLabelStyles } from '@mermaid-js/shared/ascii/labels';
import type { FontKey, MeasuredLabel } from '@mermaid-js/core/text';
import { layoutOrgChart } from './layout.ts';
import type { OrgChartLayout } from './layout.ts';
import type { OrgChartModel } from './model.ts';
import { measureLabel } from './labels.ts';

interface TextLabels {
  readonly primary: MeasuredLabel;
  readonly secondary?: MeasuredLabel;
}

function lineWidth(line: MeasuredLabel['lines'][number]): number {
  return cellWidth(line.map((run) => run.text).join(''));
}

function widthOf(label: MeasuredLabel): number {
  return Math.max(0, ...label.lines.map(lineWidth));
}

function drawCentered(
  canvas: Canvas,
  label: MeasuredLabel,
  x: number,
  y: number,
  width: number
): void {
  label.lines.forEach((line, index) =>
    drawLabelLine(canvas, x + Math.floor((width - lineWidth(line)) / 2), y + index, line, {
      mark: canvas.ownership?.mark.bind(canvas.ownership),
    })
  );
}

function drawConnectors(
  canvas: Canvas,
  glyphs: GlyphSet,
  chart: OrgChartLayout,
  chartX: number,
  titleRows: number
): void {
  for (const connector of chart.connectors) {
    for (const [x1, y1, x2, y2] of connector.segments) {
      const start = { x: Math.round(x1) + chartX, y: Math.round(y1) + titleRows };
      const end = { x: Math.round(x2) + chartX, y: Math.round(y2) + titleRows };
      if (start.x === end.x && start.y === end.y) continue;
      drawLineCells(canvas, glyphs, cellsOf([start, end]), dirOf(start, end), dirOf(end, start));
    }
  }
}

function drawNodes(
  canvas: Canvas,
  glyphs: GlyphSet,
  chart: OrgChartLayout,
  chartX: number,
  titleRows: number,
  size: { width: number; height: number; labels: ReadonlyMap<string, TextLabels> }
): void {
  const { width: nodeWidth, height: nodeHeight } = size;
  for (const { node, x, y } of chart.nodes) {
    const box = {
      x: Math.round(x) + chartX,
      y: y + titleRows,
      width: nodeWidth + 1,
      height: nodeHeight + 1,
    };
    drawBox(canvas, glyphs, box);
    const { primary, secondary } = size.labels.get(node.id)!;
    const rows = primary.lines.length + (secondary?.lines.length ?? 0);
    const labelY = box.y + Math.ceil((nodeHeight - rows) / 2);
    drawCentered(canvas, primary, box.x, labelY, nodeWidth + 1);
    if (secondary)
      drawCentered(canvas, secondary, box.x, labelY + primary.lines.length, nodeWidth + 1);
  }
}

function measureNodeLabels(model: OrgChartModel, font: FontKey, ctx: TextRenderContext) {
  const labels = new Map<string, TextLabels>();
  let labelWidth = 0;
  let hasSecondary = false;
  let contentRows = 1;
  for (const node of model.nodes) {
    const primary = measureLabel(node.label, node.labelMarkdown, font, 0, ctx).measured;
    const secondary = node.secondaryLabel
      ? measureLabel(node.secondaryLabel, node.secondaryLabelMarkdown, font, 0, ctx).measured
      : undefined;
    labels.set(node.id, { primary, secondary });
    labelWidth = Math.max(labelWidth, widthOf(primary), secondary ? widthOf(secondary) : 0);
    hasSecondary ||= secondary !== undefined;
    contentRows = Math.max(contentRows, primary.lines.length + (secondary?.lines.length ?? 0));
  }
  return { labels, labelWidth, hasSecondary, contentRows };
}

export function ascii(model: OrgChartModel, _layout: unknown, ctx: TextRenderContext): string {
  if (!model.root) throw new Error('Cannot draw an orgchart without a root node.');
  const { charset, padding } = asciiOptions(ctx.config);
  const glyphs = charset === 'unicode' ? unicode : asciiGlyphs;
  const horizontalPadding = padding === 'roomy' ? 2 : 1;
  const font = {
    family: ctx.theme.value('fontFamily'),
    size: ctx.theme.number('fontSize'),
    weight: 400,
  };
  const { labels, labelWidth, hasSecondary, contentRows } = measureNodeLabels(model, font, ctx);
  // Even border-to-border spans keep box centres and staff attachment rows on cells.
  const nodeWidth = Math.ceil((labelWidth + 2 * horizontalPadding + 1) / 2) * 2;
  const nodeHeight =
    Math.max(contentRows + 1, hasSecondary ? 4 : 2) + (padding === 'roomy' ? 2 : 0);
  const chart = layoutOrgChart(model.root, {
    nodeWidth,
    nodeHeight,
    siblingGap: padding === 'roomy' ? 6 : 4,
    levelGap: 4,
    staffGap: 4,
    staffRowGap: 2,
  });
  const title = model.title ? measureLabel(model.title, false, font, 0, ctx).measured : undefined;
  const titleRows = title ? title.lines.length + 1 : 0;
  const width = Math.max(Math.ceil(chart.width) + 1, title ? widthOf(title) : 0);
  const chartX = Math.floor((width - chart.width - 1) / 2);
  const canvas = new Canvas(
    width,
    chart.height + titleRows + 1,
    ctx.styleCells,
    ctx.limits.maxLayoutWork
  );
  if (title) drawCentered(canvas, title, 0, 0, width);
  drawConnectors(canvas, glyphs, chart, chartX, titleRows);
  drawNodes(canvas, glyphs, chart, chartX, titleRows, {
    width: nodeWidth,
    height: nodeHeight,
    labels,
  });
  warnLostLabelStyles(
    ctx,
    title,
    model.nodes.flatMap((node) => {
      const label = labels.get(node.id)!;
      return [
        { label: label.primary, ast: node.ast },
        { label: label.secondary, ast: node.ast },
      ];
    })
  );
  canvas.ownership?.finish(0, 0, []);
  return canvas.toString();
}
