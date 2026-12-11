/**
 * `@mermaid-js/diagram-treemap/testing`: what the conformance gates read and the runtime entry
 * does not export (as pie's and radar's): v12's Langium token names, the token stream and its
 * trivia set, the layout invariants, `classStyles` (for the v12 parity snapshot's `styles`) and
 * the test context. They live outside the runtime entry, so the chunk mermaid loads for a
 * treemap render stays small (D217).
 */
export { LANGIUM_NAMES, TREEMAP_TRIVIA, TreemapTokenKind, treemapTokens } from './parser/index.ts';
export type { TreemapToken } from './parser/index.ts';
export { treemapLayoutViolations } from './layout/invariants.ts';
export { classStyles } from './model.ts';
export { treemapTestContext, treemapTestTheme } from './test-context.ts';
export { TREEMAP_CONFIG_INVALID } from './config.ts';
export { renderTreemap } from './render/index.ts';
export type { TreemapRenderContext } from './render/index.ts';
export {
  detectTreemap,
  parseTreemap,
  TREEMAP_CLASSDEF_NEXT_LINE,
  TREEMAP_INVALID_VALUE,
  TREEMAP_ROWS_ON_ONE_LINE,
  TREEMAP_TRAILING_BLANK,
} from './parser/index.ts';
export type * from './parser/ast.ts';
export type { TreemapParseOptions, TreemapParseResult } from './parser/index.ts';
export { treemapValueFormat } from './format/index.ts';
export { layoutTreemap } from './layout/index.ts';
export { TREEMAP_METRICS } from './layout/metrics.ts';
export type * from './layout/types.ts';
export type { TreemapLayoutContext } from './layout/index.ts';
export type { TreemapClass, TreemapModel, TreemapNode } from './model.ts';
