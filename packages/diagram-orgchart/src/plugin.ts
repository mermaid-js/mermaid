import type { DiagramParseContext, DiagramPlugin, RenderContext } from '@mermaid-js/core';
import { resolveLimits } from '@mermaid-js/core/limits';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { layoutDiagram } from './diagram-layout.ts';
import type { DiagramLayout } from './diagram-layout.ts';
import { orgchartConfigDefaults } from './generated/config-defaults.ts';
import type { OrgChartModel } from './model.ts';
import { detectOrgChart } from './parser/detect.ts';
import { parseOrgChart } from './parser/parser.ts';
import { renderOrgChart } from './render.ts';

export const orgchart = {
  id: 'orgchart',
  formats: ['svg', 'ascii'] as const,
  layoutKind: 'custom' as const,
  configDefaults: { ...orgchartConfigDefaults },
  detector: (text: string): boolean => detectOrgChart(text),
  parse: (text: string, ctx: DiagramParseContext) => {
    const limits = ctx.limits ?? resolveLimits(ctx.config);
    return parseOrgChart(text, {
      preprocessed: ctx.preprocessed,
      maxNodes: limits.maxNodes,
      maxEdges: limits.maxEdges,
      maxDepth: limits.maxDepth,
    });
  },
  labels: (model: OrgChartModel) => [
    ...(model.title ? [model.title] : []),
    ...model.nodes.flatMap((node) =>
      node.secondaryLabel ? [node.label, node.secondaryLabel] : [node.label]
    ),
  ],
  layout: (model: OrgChartModel, ctx: RenderContext): DiagramLayout => layoutDiagram(model, ctx),
  render: (model: OrgChartModel, layout: DiagramLayout, ctx: RenderContext, w: SvgWriter): void =>
    renderOrgChart(model, layout, ctx, w),
} satisfies DiagramPlugin<OrgChartModel, DiagramLayout>;
