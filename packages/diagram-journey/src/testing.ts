/**
 * `@mermaid-js/diagram-journey/testing`: what the conformance gates read and a render never does:
 * the layout invariants (#303). A workspace-only subpath, left out of the build and the tarball
 * (#816).
 */
export { journeyLayoutViolations } from './layout/invariants.ts';
export type * from './model.ts';
export {
  detectJourney,
  JISON_NAMES,
  journeyTokens,
  JourneyTokenKind,
  parseJourney,
} from './parser/index.ts';
export type {
  JourneyActorNode,
  JourneyDocument,
  JourneyHeaderNode,
  JourneyParseOptions,
  JourneyParseResult,
  JourneySectionNode,
  JourneyStatementNode,
  JourneyTaskNode,
  JourneyTextStatementNode,
  JourneyToken,
} from './parser/index.ts';
export {
  journeyMetrics,
  layoutJourney,
  type JourneyLayout,
  type JourneyLayoutContext,
} from './layout/index.ts';
export type {
  PlacedLabel,
  Rect,
  Circle,
  ActorDot,
  LegendEntry,
  BandLayout,
  Mouth,
  FaceLayout,
  TaskLayout,
  ActivityLine,
} from './layout/types.ts';
export { renderJourney, type JourneyRenderContext } from './render/index.ts';
