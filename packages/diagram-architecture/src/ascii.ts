import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions, checkCellWork } from '@mermaid-js/core/ascii';
import { asciiRoute, droppedFeatures, glyphSetOf } from '@mermaid-js/shared/ascii';
import { architectureLayoutEngine } from './layout/engine.ts';
import { layoutArchitecture, type ArchitectureLayout } from './layout/layout.ts';
import { prepareArchitecture } from './layout/prepare.ts';
import type { ArchitectureModel } from './model.ts';
import { drawArchitecture } from './ascii/draw.ts';
import { geometry, sceneOf } from './ascii/geometry.ts';
import { labelsOf, type Labels, type Lines } from './ascii/labels.ts';
import { routesOf, seedRoutes } from './ascii/routes.ts';

export interface ArchitectureCellLayout extends ArchitectureLayout {
  readonly cellLabels?: Labels;
}

export function layoutCells(
  model: ArchitectureModel,
  ctx: TextRenderContext
): ArchitectureCellLayout {
  // Compass supplies the final cell positions even when a config layer names an SVG engine.
  const engine = architectureLayoutEngine.default;
  const layout = layoutArchitecture(
    model,
    ctx.config.layout === engine ? ctx : { ...ctx, config: { ...ctx.config, layout: engine } }
  );
  const drawingLabels = labelsOf(model, layout, ctx);
  const { maxWidth, padding } = asciiOptions(ctx.config);
  const normalGap = padding === 'roomy' ? 9 : 5;
  const gap = maxWidth === undefined ? normalGap : 3;
  const scene = geometry(model, layout, drawingLabels.labels, gap);
  seedRoutes(scene, layout);
  return { ...layout, ...scene.placement, cellLabels: drawingLabels };
}

export function ascii(
  model: ArchitectureModel,
  laid: Omit<ArchitectureCellLayout, 'architecture'> &
    Partial<Pick<ArchitectureCellLayout, 'architecture'>>,
  ctx: TextRenderContext
): string {
  // A graph extension can return a fresh LayoutModel containing only the public fields.
  const layout = {
    ...laid,
    architecture:
      laid.architecture ?? prepareArchitecture(model, { ...ctx, warn: () => undefined }),
  };
  const drawingLabels = laid.cellLabels ?? labelsOf(model, layout, ctx);
  const { labels, edgeLabels } = drawingLabels;
  const scene = sceneOf(model, layout);
  checkCellWork(Math.round(layout.width) * Math.round(layout.height), ctx.limits.maxLayoutWork);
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
