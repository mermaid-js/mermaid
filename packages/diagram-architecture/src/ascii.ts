import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions } from '@mermaid-js/core/ascii';
import { asciiRoute, droppedFeatures, glyphSetOf } from '@mermaid-js/shared/ascii';
import type { ArchitectureLayout } from './layout/layout.ts';
import type { ArchitectureModel } from './model.ts';
import { drawArchitecture } from './ascii/draw.ts';
import { geometry } from './ascii/geometry.ts';
import { labelsOf, type Lines } from './ascii/labels.ts';
import { routesOf } from './ascii/routes.ts';

export function ascii(
  model: ArchitectureModel,
  layout: ArchitectureLayout,
  ctx: TextRenderContext
): string {
  const drawingLabels = labelsOf(model, layout, ctx);
  const { labels, edgeLabels } = drawingLabels;
  const { maxWidth, padding } = asciiOptions(ctx.config);
  const normalGap = padding === 'roomy' ? 9 : 5;
  const gap = maxWidth === undefined ? normalGap : 3;
  const scene = geometry(model, layout, labels, gap);
  const { routes, unresolved } = routesOf(scene, layout);
  const warn = asciiRoute(unresolved, 'architecture edges');
  if (warn) ctx.warn(warn);
  const dropped = droppedFeatures(
    {
      icon: 'service and group icons',
      emphasis: 'label formatting',
      accessibility: 'accTitle and accDescr',
    },
    { accessibility: ['AccTitle', 'AccDescr'] }
  );
  const emphasised = (lines?: Lines) =>
    lines?.some((l) =>
      l.some((run) => run.unsupported === true || (!ctx.styleCells && run.style !== undefined))
    );
  for (const n of [...model.groups, ...model.services]) {
    if (n.icon) dropped.add('icon', n.astId);
    if (emphasised(labels.get(n.id))) dropped.add('emphasis', n.astId);
  }
  model.edges.forEach((e, i) => {
    if (emphasised(edgeLabels[i])) dropped.add('emphasis', e.astId);
  });
  for (const w of dropped.warnings(ctx.ast)) ctx.warn(w);
  return drawArchitecture(model, scene, drawingLabels, routes, glyphSetOf(ctx.config), ctx);
}
