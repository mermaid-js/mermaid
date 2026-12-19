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
import type { MeasuredLabel } from '@mermaid-js/core/text';
import type { DiagramLayout } from './diagram-layout.ts';
import type { OrgChartLayout } from './layout.ts';
import type { OrgChartModel } from './model.ts';

function lineWidth(line: MeasuredLabel['lines'][number]): number {
  return cellWidth(line.map((run) => run.text).join(''));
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
  labels: DiagramLayout['labels']
): void {
  for (const { node, x, y, width: nodeWidth, height: nodeHeight } of chart.nodes) {
    const box = {
      x: Math.round(x) + chartX,
      y: y + titleRows,
      width: nodeWidth + 1,
      height: nodeHeight + 1,
    };
    drawBox(canvas, glyphs, box);
    const label = labels.get(node.id)!;
    const primary = label.primary.measured;
    const secondary = label.secondary?.measured;
    const rows = primary.lines.length + (secondary?.lines.length ?? 0);
    const labelY = box.y + Math.ceil((nodeHeight - rows) / 2);
    drawCentered(canvas, primary, box.x, labelY, nodeWidth + 1);
    if (secondary)
      drawCentered(canvas, secondary, box.x, labelY + primary.lines.length, nodeWidth + 1);
  }
}

export function ascii(model: OrgChartModel, layout: DiagramLayout, ctx: TextRenderContext): string {
  const { charset } = asciiOptions(ctx.config);
  const glyphs = charset === 'unicode' ? unicode : asciiGlyphs;
  const { chart, chartX, chartY, width, height, labels } = layout;
  const title = layout.title?.measured;
  const canvas = new Canvas(width, height, ctx.styleCells, ctx.limits.maxLayoutWork);
  if (title) drawCentered(canvas, title, 0, 0, width);
  drawConnectors(canvas, glyphs, chart, chartX, chartY);
  drawNodes(canvas, glyphs, chart, chartX, chartY, labels);
  warnLostLabelStyles(
    ctx,
    title,
    model.nodes.flatMap((node) => {
      const label = labels.get(node.id)!;
      return [
        { label: label.primary.measured, ast: node.ast },
        { label: label.secondary?.measured, ast: node.ast },
      ];
    })
  );
  canvas.ownership?.finish(0, 0, []);
  return canvas.toString();
}
