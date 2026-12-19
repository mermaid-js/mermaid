import type { DiagramPlugin } from '@mermaid-js/core';
import type { MindmapModel } from './model.ts';
import type { MindmapLayout } from './layout/layout.ts';
/**
 * Test-only entry (`@mermaid-js/diagram-mindmap/testing`): the layout checks the package's specs
 * and the parser-produced corpus spec in conformance share, and the renderer's harness.
 */
export { mindmapProblems, treeProblems } from './layout/invariants.ts';
export { renderMindmapForTest, TEST_VERSION } from './render/harness.ts';
export type { RenderedMindmap, RenderMindmapOptions } from './render/harness.ts';
export {
  detectMindmap,
  JISON_NAMES,
  MindmapTokenKind,
  mindmapTokens,
  parseMindmap,
} from './parser/index.ts';
export type {
  MindmapParseOptions,
  MindmapParseResult,
  MindmapToken,
  MindmapDecoration,
  MindmapNodeNode,
  MindmapDocument,
} from './parser/index.ts';
export { MINDMAP_SECTIONS, mindmapSections } from './model.ts';
export type {
  MindmapShape,
  MindmapColorBy,
  MindmapIcon,
  MindmapNode,
  MindmapModel,
} from './model.ts';
export { mindmapIconName, mindmapIcons } from './icons.ts';
export { layoutMindmap } from './layout/layout.ts';
export type { MindmapLayout } from './layout/layout.ts';
export type { MindmapLayoutContext } from './layout/context.ts';
export { MINDMAP_CONFIG_IGNORED, prepareMindmap } from './layout/prepare.ts';
export type {
  MindmapEdgeView,
  MindmapIconSlot,
  MindmapNodeView,
  MindmapPrepared,
} from './layout/prepare.ts';
export { cloudOutline } from '@mermaid-js/shared/shapes/outline';
export { bangOutline } from './layout/outline.ts';
export type { Outline, OutlineArc } from '@mermaid-js/shared/shapes/outline';
export { renderMindmap } from './render/render.ts';
export type { MindmapRenderContext } from './render/context.ts';
export { ICON_NOT_RENDERED } from './render/assets.ts';
export type MindmapPlugin = DiagramPlugin<MindmapModel, MindmapLayout>;
