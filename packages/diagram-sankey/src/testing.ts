/**
 * `@mermaid-js/diagram-sankey/testing`: what the conformance gates read and a render never does
 * (as pie's, #325): v12's jison terminal names, the token stream, the layout invariants, the
 * test context and the render harness (the plugin's own seam, which takes a model, a measurer
 * and the tree writer, as the public API does not). They live outside the runtime entry, so the
 * chunk mermaid loads for every sankey render stays small (D217).
 */
export { JISON_NAMES, SankeyTokenKind, sankeyTokens } from './parser/index.ts';
export type { SankeyToken } from './parser/index.ts';
export { sankeyLayoutViolations } from './layout/invariants.ts';
export { sankeyTestContext, sankeyTestTheme } from './test-context.ts';
export { renderSankeyForTest, TEST_VERSION } from './render/harness.ts';
export type { RenderedSankey, RenderSankeyOptions } from './render/harness.ts';
export { renderSankey, type SankeyRenderContext } from './render/render.ts';
export { detectSankey, parseSankey } from './parser/index.ts';
export type {
  SankeyDocument,
  SankeyField,
  SankeyLinkNode,
  SankeyNodeNode,
  SankeyParseOptions,
  SankeyParseResult,
} from './parser/index.ts';
export type * from './model.ts';
export { layoutSankey } from './layout/index.ts';
export type {
  LinkPaint,
  SankeyAlignment,
  SankeyLabel,
  SankeyLabelStyle,
  SankeyLayout,
  SankeyLayoutContext,
  SankeyLinkLayout,
  SankeyLinkPath,
  SankeyNodeLayout,
} from './layout/index.ts';
export {
  SANKEY_COLOR_INVALID,
  SANKEY_CONFIG_INVALID,
  SANKEY_CYCLE,
  SANKEY_INVALID_VALUE,
  SANKEY_VALUE_TRAILING_TEXT,
} from './codes.ts';
