/**
 * `@mermaid-js/diagram-c4/testing`: what the conformance gates read and a render never does: the
 * layout invariants and the test helpers. They live outside the runtime entry, so the chunk
 * mermaid loads for a C4 render stays small (D217).
 */
export { c4LayoutViolations, legendViolations } from './layout/invariants.ts';
export { c4CellRect, drawC4 as c4AsciiDrawing, type C4Drawing } from './ascii/draw.ts';
export {
  c4TestConfig,
  c4TestContext,
  c4TestTheme,
  parsedC4,
  type ParsedC4,
} from './test-context.ts';
export {
  renderC4BetaForTest,
  renderC4ForTest,
  type RenderC4Options,
  type RenderedC4,
  type RenderedC4Beta,
} from './render/harness.ts';
// The c4-beta parser, layout and detection, for specs (spec #730).
export { detectC4Beta } from './beta/detect.ts';
export { parseC4Beta, lexC4Beta, C4BetaTokenKind } from './beta/index.ts';
export { layoutC4Beta, layoutC4BetaFull } from './beta/layout.ts';
export type { C4BetaLaidOut, C4BetaLayoutContext } from './beta/layout.ts';
export type { C4BetaPrepared } from './beta/prepare.ts';
export type * from './beta/index.ts';
export { C4TokenKind, c4Tokens, detectC4, JISON_NAMES, parseC4 } from './parser/index.ts';
export type {
  C4ParseOptions,
  C4ParseResult,
  C4Token,
  C4Argument,
  C4ElementNode,
  C4BoundaryNode,
  C4RelationNode,
  C4StyleNode,
  C4StatementNode,
  C4Document,
} from './parser/index.ts';
export type * from './model.ts';
export { C4_ELEMENT_KINDS, parentAlias } from './model.ts';
export { layoutC4, type C4LayoutContext } from './layout/index.ts';
export type * from './layout/types.ts';
export { C4_CONFIG_DEFAULTS } from './config.ts';
export { paletteVariable } from './render/paint.ts';
export {
  C4_BOUNDARY_CYCLE,
  C4_COLOR_INVALID,
  C4_CONFIG_IGNORED,
  C4_NAME_RESERVED,
  C4_NAMED_ARGUMENT_MOVED,
  C4_OFFSET_INVALID,
  C4_QUOTE_IN_ARGUMENT,
  C4_STRUCTURE_KEPT,
  C4_UNKNOWN_END,
} from './codes.ts';
