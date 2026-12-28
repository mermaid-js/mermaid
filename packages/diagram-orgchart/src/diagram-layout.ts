import type { RenderContext } from '@mermaid-js/core';
import { Style } from '@mermaid-js/core/text';
import type { FontKey, MeasuredLabel } from '@mermaid-js/core/text';
import { measureLabel } from './labels.ts';
import type { OrgChartLabel } from './labels.ts';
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
  readonly labels: ReadonlyMap<string, { primary: OrgChartLabel; secondary?: OrgChartLabel }>;
  readonly title?: OrgChartLabel;
}

function cellLabelWidth(label: MeasuredLabel, font: FontKey, ctx: RenderContext): number {
  return Math.max(
    0,
    ...label.lines.map((line) => ctx.measurer.width(line.map((run) => run.text).join(''), font, 0))
  );
}

function layoutCells(model: OrgChartModel, ctx: RenderContext): DiagramLayout {
  if (!model.root) throw new Error('Cannot lay out an orgchart without a root node.');
  const fontSize = ctx.theme.number('fontSize');
  const font: FontKey = { family: ctx.theme.value('fontFamily'), size: fontSize, weight: 400 };
  const roomy = ctx.units.builder.nodePad.y > 0;
  const labels = new Map<string, { primary: OrgChartLabel; secondary?: OrgChartLabel }>();
  let labelWidth = 0;
  let hasSecondary = false;
  let contentRows = 1;
  for (const node of model.nodes) {
    const primary = measureLabel(node.label, node.labelMarkdown, font, 0, ctx);
    const secondary = node.secondaryLabel
      ? measureLabel(node.secondaryLabel, node.secondaryLabelMarkdown, font, 0, ctx)
      : undefined;
    labels.set(node.id, { primary, secondary });
    labelWidth = Math.max(
      labelWidth,
      cellLabelWidth(primary.measured, font, ctx),
      secondary ? cellLabelWidth(secondary.measured, font, ctx) : 0
    );
    hasSecondary ||= secondary !== undefined;
    contentRows = Math.max(
      contentRows,
      primary.measured.lines.length + (secondary?.measured.lines.length ?? 0)
    );
  }
  // Even spans keep box centres and staff attachment rows on cells.
  const nodeWidth = Math.ceil((labelWidth + 2 * (roomy ? 2 : 1) + 1) / 2) * 2;
  const nodeHeight = Math.max(contentRows + 1, hasSecondary ? 4 : 2) + (roomy ? 2 : 0);
  const chart = layoutOrgChart(model.root, {
    nodeWidth,
    nodeHeight,
    siblingGap: roomy ? 6 : 4,
    levelGap: 4,
    staffGap: 4,
    staffRowGap: 2,
  });
  const title = model.title ? measureLabel(model.title, false, font, 0, ctx) : undefined;
  const titleHeight = title ? title.measured.lines.length + 1 : 0;
  const width = Math.max(
    Math.ceil(chart.width) + 1,
    title ? cellLabelWidth(title.measured, font, ctx) : 0
  );
  return {
    chart,
    width,
    height: chart.height + titleHeight + 1,
    chartX: Math.floor((width - chart.width - 1) / 2),
    chartY: titleHeight,
    fontSize,
    labelHeight: contentRows,
    secondaryHeight: 0,
    titleHeight,
    labels,
    title,
  };
}

export function layoutDiagram(model: OrgChartModel, ctx: RenderContext): DiagramLayout {
  if (ctx.units.id === 'cell') return layoutCells(model, ctx);
  if (!model.root) throw new Error('Cannot lay out an orgchart without a root node.');
  const fontSize = ctx.theme.number('fontSize');
  const font: FontKey = { family: ctx.theme.value('fontFamily'), size: fontSize, weight: 600 };
  const secondary: FontKey = { ...font, size: fontSize * 0.85, weight: 400 };
  let labelHeight = 0;
  let secondaryHeight = 0;
  const labels = new Map<string, { primary: OrgChartLabel; secondary?: OrgChartLabel }>();
  let nodeWidth = 100;
  for (const node of model.nodes) {
    const primary = measureLabel(node.label, node.labelMarkdown, font, Style.Bold, ctx);
    const sub = node.secondaryLabel
      ? measureLabel(node.secondaryLabel, node.secondaryLabelMarkdown, secondary, 0, ctx)
      : undefined;
    labels.set(node.id, { primary, secondary: sub });
    nodeWidth = Math.max(nodeWidth, primary.width + 32, (sub?.width ?? 0) + 32);
    labelHeight = Math.max(labelHeight, primary.height);
    secondaryHeight = Math.max(secondaryHeight, sub?.height ?? 0);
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
  const title = model.title ? measureLabel(model.title, false, titleFont, 0, ctx) : undefined;
  const titleHeight = title ? title.height + 20 : 0;
  const contentWidth = Math.max(chart.width, title?.width ?? 0);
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
    labels,
    title,
  };
}
