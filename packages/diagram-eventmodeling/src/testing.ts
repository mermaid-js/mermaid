/**
 * `@mermaid-js/diagram-eventmodeling/testing`: what the conformance gates read and a render never
 * does (as treemap's and wardley's): v12's Langium token names, the token stream and its trivia
 * set, the layout invariants and the layout test context. They live outside the runtime entry, so the chunk mermaid loads for an event model render
 * stays small (D217).
 */
export {
  EVENTMODELING_TRIVIA,
  EventModelingTokenKind,
  eventModelingTokens,
  eventModelingView,
  LANGIUM_NAMES,
} from './parser/index.ts';
export type { EventModelingToken, EventModelingView } from './parser/index.ts';
export { eventModelLayoutViolations } from './layout/invariants.ts';
export { eventModelTestContext, eventModelTestTheme } from './test-context.ts';
export { renderEventModel } from './render/index.ts';
export type { EventModelRenderContext } from './render/index.ts';
export {
  EVENTMODELING_CONFIG_INVALID,
  EVENTMODELING_DUPLICATE_FRAME,
  EVENTMODELING_INVALID_SOURCE,
  EVENTMODELING_LAYOUT_FALLBACK,
  EVENTMODELING_UNKNOWN_DATA,
  EVENTMODELING_UNKNOWN_FRAME,
  EVENTMODELING_UNKNOWN_SOURCE,
} from './codes.ts';
export { detectEventModeling, parseEventModel } from './parser/index.ts';
export type * from './parser/ast.ts';
export type { EventModelParseOptions, EventModelParseResult } from './parser/index.ts';
export type {
  EventModel,
  EventModelData,
  EventModelDataBlock,
  EventModelEntity,
  EventModelFrame,
  EventModelGwt,
  EventModelGwtStep,
  EventModelKind,
  EventModelNote,
} from './model.ts';
export { eventModelStructure } from './structure.ts';
export type {
  EventModelBand,
  EventModelBox,
  EventModelLane,
  EventModelRelation,
  EventModelStructure,
} from './structure.ts';
export { EVENTMODELING_METRICS, layoutEventModel } from './layout/index.ts';
export type {
  EventModelBoxLayout,
  EventModelLaneLayout,
  EventModelLayout,
  EventModelLayoutContext,
  EventModelMetrics,
  EventModelRelationLayout,
  EventModelRoute,
  PlacedLabel,
  Point,
  Rect,
} from './layout/index.ts';
