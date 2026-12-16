import type { RenderContext } from '@mermaid-js/core';
import { translate } from '@mermaid-js/core/svg';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { decodeEntities } from '@mermaid-js/core/text';
import { openSvgRoot } from '@mermaid-js/shared/svg/document';
import { useMaxWidth } from '@mermaid-js/shared/config/readers';
import type { DiagramLayout } from './diagram-layout.ts';
import type { PositionedNode } from './layout.ts';
import type { OrgChartModel } from './model.ts';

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
  w.open('text', {
    class: 'orgchart-label',
    x: x + width / 2,
    y: labelTop + labelHeight / 2,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    'font-size': layout.fontSize,
    'font-weight': 'bold',
    fill: ctx.theme.color(node.kind === 'staff' ? 'secondaryTextColor' : 'primaryTextColor'),
  });
  w.text(decodeEntities(node.label));
  w.close();
  if (node.secondaryLabel) {
    w.open('text', {
      class: 'orgchart-secondary-label',
      x: x + width / 2,
      y: labelTop + labelHeight + gap + secondaryHeight / 2,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      'font-size': layout.fontSize * 0.85,
      fill: ctx.theme.color(node.kind === 'staff' ? 'secondaryTextColor' : 'primaryTextColor'),
    });
    w.text(decodeEntities(node.secondaryLabel));
    w.close();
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
  if (model.title) {
    w.open('text', {
      class: 'orgchart-title',
      x: layout.width / 2,
      y: 20 + (layout.titleHeight - 20) / 2,
      'font-size': 18,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      fill: text,
    });
    w.text(decodeEntities(model.title));
    w.close();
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
