import type { RenderContext } from '@mermaid-js/core';
import { decodeEntities, Style } from '@mermaid-js/core/text';
import type { FontKey } from '@mermaid-js/core/text';
import { layoutOrgChart } from './layout.ts';
import type { OrgChartLayout } from './layout.ts';
import type { OrgChartModel } from './model.ts';

const PADDING = 20;
const LABEL_GAP = 4;

export interface DiagramLayout {
  readonly chart: OrgChartLayout;
  readonly width: number;
  readonly height: number;
  readonly chartX: number;
  readonly chartY: number;
  readonly fontSize: number;
  readonly labelHeight: number;
  readonly secondaryHeight: number;
  readonly titleHeight: number;
}

export function layoutDiagram(model: OrgChartModel, ctx: RenderContext): DiagramLayout {
  if (!model.root) throw new Error('Cannot lay out an orgchart without a root node.');
  const fontSize = ctx.theme.number('fontSize');
  const font: FontKey = { family: ctx.theme.value('fontFamily'), size: fontSize, weight: 600 };
  const secondary: FontKey = { ...font, size: fontSize * 0.85, weight: 400 };
  const metrics = ctx.measurer.metrics(font);
  const secondaryMetrics = ctx.measurer.metrics(secondary);
  const labelHeight = metrics.ascent + metrics.descent;
  const hasSecondary = model.nodes.some((node) => node.secondaryLabel);
  const secondaryHeight = hasSecondary ? secondaryMetrics.ascent + secondaryMetrics.descent : 0;
  let nodeWidth = 100;
  for (const node of model.nodes) {
    nodeWidth = Math.max(
      nodeWidth,
      ctx.measurer.width(decodeEntities(node.label), font, Style.Bold) + 32
    );
    if (node.secondaryLabel) {
      nodeWidth = Math.max(
        nodeWidth,
        ctx.measurer.width(decodeEntities(node.secondaryLabel), secondary, 0) + 32
      );
    }
  }
  const nodeHeight = labelHeight + (secondaryHeight ? secondaryHeight + LABEL_GAP : 0) + 20;
  const chart = layoutOrgChart(model.root, {
    nodeWidth,
    nodeHeight,
    siblingGap: 24,
    levelGap: 40,
    staffGap: 24,
    staffRowGap: 16,
  });
  const titleFont: FontKey = { ...font, size: 18, weight: 400 };
  const titleWidth = model.title
    ? ctx.measurer.width(decodeEntities(model.title), titleFont, 0)
    : 0;
  const titleMetrics = ctx.measurer.metrics(titleFont);
  const titleHeight = model.title ? titleMetrics.ascent + titleMetrics.descent + 20 : 0;
  const contentWidth = Math.max(chart.width, titleWidth);
  return {
    chart,
    width: contentWidth + PADDING * 2,
    height: chart.height + titleHeight + PADDING * 2,
    chartX: PADDING + (contentWidth - chart.width) / 2,
    chartY: PADDING + titleHeight,
    fontSize,
    labelHeight,
    secondaryHeight,
    titleHeight,
  };
}
