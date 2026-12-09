/**
 * `@mermaid-js/diagram-wardley/testing`: what the conformance gates read and a render never does
 * (as radar's, #445): v12's Langium token names, the token stream and its trivia set, and the
 * layout invariants (#490). They live outside the runtime entry, so the chunk mermaid loads for a
 * wardley render stays small (D217).
 */
export { wardleyLabelOverlaps, wardleyLayoutViolations } from './layout/invariants.ts';
export {
  LANGIUM_NAMES,
  WARDLEY_TRIVIA,
  WardleyTokenKind,
  wardleyTokens,
  wardleyView,
} from './parser/index.ts';
export type { WardleyToken, WardleyView } from './parser/index.ts';
export { renderWardley } from './render/index.ts';
export type { WardleyRenderContext } from './render/index.ts';
export {
  WARDLEY_CONFIG_INVALID,
  WARDLEY_COORDINATE_AMBIGUOUS,
  WARDLEY_EVOLVE_PIPELINE_COMPONENT,
  WARDLEY_LINK_DROPPED,
  WARDLEY_OUT_OF_RANGE,
  WARDLEY_PIPELINE_REPLACED,
  WARDLEY_STAGE_CLAMPED,
  WARDLEY_UNKNOWN_PARENT,
  WARDLEY_UNKNOWN_TARGET,
} from './codes.ts';
export { layoutWardley } from './layout/index.ts';
export type { WardleyLayoutContext } from './layout/index.ts';
export type * from './layout/types.ts';
export { detectWardley, parseWardley } from './parser/index.ts';
export type * from './parser/ast.ts';
export type { WardleyParseOptions, WardleyParseResult } from './parser/index.ts';
export type {
  WardleyAccelerator,
  WardleyAnnotation,
  WardleyEvolution,
  WardleyFlow,
  WardleyLink,
  WardleyModel,
  WardleyNode,
  WardleyNodeClass,
  WardleyNote,
  WardleyPipeline,
  WardleyStrategy,
  WardleyTrend,
} from './model.ts';
