import type { RenderContext } from '@mermaid-js/core';
import { translate } from '@mermaid-js/core/svg';
import type { Attrs, SvgWriter } from '@mermaid-js/core/svg';
import { openSvgRoot } from '@mermaid-js/shared/svg/document';
import { useMaxWidth } from '@mermaid-js/shared/config/readers';
import type { DiagramLayout } from './diagram-layout.ts';
import type { PositionedNode } from './layout.ts';
import type { OrgChartModel } from './model.ts';
import type { OrgChartLabel } from './labels.ts';

function drawLabel(w: SvgWriter, label: OrgChartLabel, x: number, y: number, attrs: Attrs): void {
  if (label.plain === undefined) {
    w.label(label.measured, x, y, attrs);
    return;
  }
  w.open('text', {
    ...attrs,
    x,
    y,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
  });
  w.text(label.plain);
  w.close();
}

function drawNode(
  entry: PositionedNode,
  layout: DiagramLayout,
  ctx: RenderContext,
  w: SvgWriter
): void {
  const { node, x, y, width, height } = entry;
  const labelHeight = layout.labelHeight;
  const secondaryHeight = node.secondaryLabel ? layout.secondaryHeight : 0;
  const gap = secondaryHeight ? 4 : 0;
  const labelTop = y + (height - labelHeight - secondaryHeight - gap) / 2;
  const labels = layout.labels.get(node.id)!;
  w.open('g', {
    class: `orgchart-node orgchart-node-${node.kind}`,
    id: `${ctx.idPrefix}-${node.id}`,
    'data-id': node.id,
    'data-ast': node.ast,
  });
  w.outline('node', 'rect', {
    x,
    y,
    width,
    height,
    rx: 4,
    ry: 4,
    fill: ctx.theme.color(node.kind === 'staff' ? 'secondaryColor' : 'primaryColor'),
    stroke: ctx.theme.color('primaryBorderColor'),
    'stroke-width': 1,
  });
  drawLabel(w, labels.primary, x + width / 2, labelTop + labelHeight / 2, {
    class: 'orgchart-label',
    'font-size': layout.fontSize,
    'font-weight': 'bold',
    fill: ctx.theme.color(node.kind === 'staff' ? 'secondaryTextColor' : 'primaryTextColor'),
  });
  if (labels.secondary) {
    drawLabel(
      w,
      labels.secondary,
      x + width / 2,
      labelTop + labelHeight + gap + secondaryHeight / 2,
      {
        class: 'orgchart-secondary-label',
        'font-size': layout.fontSize * 0.85,
        fill: ctx.theme.color(node.kind === 'staff' ? 'secondaryTextColor' : 'primaryTextColor'),
      }
    );
  }
  w.close();
}

export function renderOrgChart(
  model: OrgChartModel,
  layout: DiagramLayout,
  ctx: RenderContext,
  w: SvgWriter
): void {
  const line = ctx.theme.color('lineColor');
  const text = ctx.theme.color('primaryTextColor');
  ctx.theme.color('secondaryColor');
  ctx.theme.color('secondaryTextColor');
  ctx.theme.color('primaryColor');
  ctx.theme.color('primaryBorderColor');
  openSvgRoot(w, ctx, {
    name: 'orgchart',
    viewBox: { width: layout.width, height: layout.height },
    maxWidth: useMaxWidth(ctx.config.orgchart?.useMaxWidth),
    title: model.accTitle,
    desc: model.accDescr,
    attrs: { 'font-family': ctx.theme.font() },
  });
  if (layout.title) {
    drawLabel(w, layout.title, layout.width / 2, 20 + (layout.titleHeight - 20) / 2, {
      class: 'orgchart-title',
      'font-size': 18,
      fill: text,
    });
  }
  w.open('g', { class: 'orgchart', transform: translate(layout.chartX, layout.chartY) });
  for (const connector of layout.chart.connectors) {
    for (const [x1, y1, x2, y2] of connector.segments) {
      w.outline('edge', 'line', {
        class: `orgchart-connector orgchart-connector-${connector.kind}`,
        x1,
        y1,
        x2,
        y2,
        stroke: line,
        'stroke-width': connector.kind === 'staff' ? 1.5 : 2,
      });
    }
  }
  for (const entry of layout.chart.nodes) drawNode(entry, layout, ctx, w);
  w.close();
  w.close();
}
