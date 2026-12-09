/**
 * `@mermaid-js/diagram-treeview/testing`: what the conformance gates read and a render never
 * does (as treemap's and wardley's): v12's Langium token names, the token stream, the box pass
 * and the trivia set (#571); the layout invariants and the test context (#573). They live
 * outside the runtime entry, so the chunk mermaid loads for a treeView render stays small
 * (D217).
 */
export {
  LANGIUM_NAMES,
  TREEVIEW_TRIVIA,
  TreeViewTokenKind,
  treeViewLex,
  treeViewTokens,
  treeViewView,
} from './parser/index.ts';
export type {
  BoxError,
  BoxPass,
  BoxRewrite,
  TreeViewToken,
  TreeViewTokens,
  TreeViewView,
} from './parser/index.ts';
export { treeViewLayoutViolations } from './layout/invariants.ts';
export { treeViewTestContext, treeViewTestTheme } from './test-context.ts';
export { TREEVIEW_CONFIG_INVALID } from './config.ts';
export { ICON_NOT_RENDERED, renderTreeView } from './render/index.ts';
export type { TreeViewRenderContext } from './render/index.ts';
export {
  detectTreeView,
  parseTreeView,
  TREEVIEW_ANNOTATION_NEXT_LINE,
  TREEVIEW_NAME_READ_AS_TITLE,
  TREEVIEW_NODES_ON_ONE_LINE,
  TREEVIEW_TRAILING_BLANK,
} from './parser/index.ts';
export type * from './parser/ast.ts';
export type { TreeViewParseOptions, TreeViewParseResult } from './parser/index.ts';
export type { TreeViewModel, TreeViewNode } from './model.ts';
export { resolveIcon } from './icons.ts';
export type { TreeViewIconOptions } from './icons.ts';
export { layoutTreeView, TREEVIEW_METRICS } from './layout/index.ts';
export type { TreeViewLayoutContext, TreeViewMetrics } from './layout/index.ts';
export type * from './layout/types.ts';
