/**
 * `@mermaid-js/diagram-venn/testing`: what the conformance gates read and a render never does
 * (as radar's): the layout invariants, the test helpers, and the solver's fixed-seed generator,
 * for parity with venn.js on four sets or more. They live outside the runtime entry, so the
 * chunk mermaid loads for a venn render stays small (D217).
 */
export { vennLayoutViolations } from './layout/invariants.ts';
export { parsedVenn, vennTestContext, vennTestTheme, type ParsedVenn } from './test-context.ts';
export { seededRandom } from '@mermaid-js/shared/random';
export { VENN_SEED } from './solver/random.ts';
export { renderVennForTest, TEST_VERSION } from './render/harness.ts';
export { vennPaints, type VennPaints } from './render/paint.ts';
export type { RenderedVenn, RenderVennOptions } from './render/harness.ts';
export { renderVenn, type VennRenderContext } from './render/index.ts';
export { detectVenn, JISON_NAMES, parseVenn, VennTokenKind, vennTokens } from './parser/index.ts';
export type {
  VennParseOptions,
  VennParseResult,
  VennToken,
  VennName,
  VennSetNode,
  VennUnionNode,
  VennTextStatementNode,
  VennStyleField,
  VennStyleNode,
  VennTitleNode,
  VennStatementNode,
  VennDocument,
} from './parser/index.ts';
export type * from './model.ts';
export {
  VENN_DUPLICATE,
  VENN_EMPTY,
  VENN_INVALID_SIZE,
  VENN_UNION_ONE_SET,
  VENN_UNKNOWN_SET,
  VENN_UNKNOWN_TARGET,
  VENN_ZERO_SET,
} from './codes.ts';
export { layoutVenn, type VennLayoutContext } from './layout/index.ts';
export type * from './layout/types.ts';
export { VENN_CONFIG_DEFAULTS, vennPluginDefaults, type VennLayoutConfig } from './config.ts';
