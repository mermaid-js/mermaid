import type { DiagramPlugin } from '@mermaid-js/core';
import type { QuadrantModel } from './model.ts';
import type { QuadrantLayout } from './layout/index.ts';
/**
 * `@mermaid-js/diagram-quadrant/testing`: what the conformance gates read and a render never
 * does: the layout invariants. A workspace-only subpath, left out of the build and the tarball
 * (#816).
 */
export { quadrantLayoutViolations } from './layout/invariants.ts';
export type * from './model.ts';
export * from './parser/index.ts';
export { layoutQuadrant } from './layout/index.ts';
export type {
  QuadrantLayoutConfig,
  QuadrantTextAnchor,
  QuadrantRect,
  QuadrantBorder,
  QuadrantAxisLabel,
  QuadrantLayoutPoint,
  QuadrantLayout,
} from './layout/index.ts';
export { quadrantChartConfigDefaults } from './generated/config-defaults.ts';
export { quadrantLabels } from './labels.ts';
export { renderQuadrant, type QuadrantRenderContext } from './render/index.ts';
export type QuadrantPlugin = DiagramPlugin<QuadrantModel, QuadrantLayout>;
