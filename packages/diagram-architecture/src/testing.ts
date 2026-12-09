/**
 * `@mermaid-js/diagram-architecture/testing`: what the conformance gates read and a render never
 * does (as wardley's, #487): v12's Langium token names, the token stream and its trivia set,
 * and the layout invariants the corpus specs check (#607). They live outside the runtime entry,
 * so the chunk mermaid loads for an architecture render stays small (D217).
 */
export {
  ARCHITECTURE_TRIVIA,
  ArchitectureTokenKind,
  architectureTokens,
  LANGIUM_NAMES,
} from './parser/index.ts';
export type { ArchitectureToken } from './parser/index.ts';
export {
  architectureLayoutProblems,
  facingInLine,
  layoutBytes,
  OPPOSITE_SIDE,
  portLines,
} from './layout/invariants.ts';
export {
  renderArchitectureForTest,
  TEST_VERSION,
  type RenderArchitectureOptions,
  type RenderedArchitecture,
} from './render/harness.ts';
export { architectureIcons, architectureLabels } from './icons.ts';
export { renderArchitecture } from './render/render.ts';
export type { ArchitectureRenderContext } from './render/context.ts';
export { ICON_NOT_RENDERED } from './render/assets.ts';
export {
  ARCHITECTURE_ARROW_SHRUNK,
  ARCHITECTURE_EDGE_NOT_DRAWN,
  ARCHITECTURE_ALIGN_MEMBER,
  ARCHITECTURE_ALIGN_REPEAT,
  ARCHITECTURE_ALIGN_SHORT,
  ARCHITECTURE_CONFIG_IGNORED,
  ARCHITECTURE_DUPLICATE_ID,
  ARCHITECTURE_GROUP_EDGE_END,
  ARCHITECTURE_GROUP_EDGE_SAME_GROUP,
  ARCHITECTURE_GROUP_EDGE_UNGROUPED,
  ARCHITECTURE_PARENT_NOT_GROUP,
  ARCHITECTURE_PLACEMENT_IGNORED,
  ARCHITECTURE_SELF_PARENT,
  ARCHITECTURE_SETTINGS_IGNORED,
  ARCHITECTURE_UNKNOWN_ID,
  ARCHITECTURE_UNKNOWN_PARENT,
} from './codes.ts';
export { detectArchitecture, parseArchitecture } from './parser/index.ts';
export type * from './parser/ast.ts';
export { layoutArchitecture, type ArchitectureLayout } from './layout/layout.ts';
export { prepareArchitecture } from './layout/prepare.ts';
export type {
  ArchitectureEdgeView,
  ArchitectureGroupView,
  ArchitectureNodeView,
  ArchitecturePrepared,
} from './layout/prepare.ts';
export type { ArchitectureLayoutContext } from './layout/context.ts';
export {
  ARCHITECTURE_METRICS,
  architectureSizes,
  type ArchitectureLabelFont,
  type ArchitectureSizes,
} from './layout/metrics.ts';
export type { ArchitectureParseOptions, ArchitectureParseResult } from './parser/index.ts';
export type {
  ArchitectureAlignment,
  ArchitectureEdge,
  ArchitectureGroup,
  ArchitectureJunction,
  ArchitectureModel,
  ArchitectureService,
  ArchitectureSide,
} from './model.ts';
