/**
 * Test-only entry (`@mermaid-js/diagram-requirement/testing`): `routePath`, a copy of the
 * flowchart's (packages never import each other), which conformance keeps equal to it; and the
 * layout and its marker metrics, for conformance's layout invariants.
 */
export {
  CLASSIC_MARKERS,
  layoutRequirement,
  markerGeometry,
  markerRoom,
  REQUIREMENT_METRICS,
} from './layout/index.ts';
export type { MarkerExtent, MarkerGeometry } from './layout/index.ts';
export {
  detectRequirement,
  JISON_NAMES,
  parseRequirement,
  RequirementTokenKind,
  requirementTokens,
} from './parser/index.ts';
export type {
  ElementDefNode,
  RelationNode,
  RequirementDefNode,
  RequirementDocument,
  RequirementFieldNode,
  RequirementParseOptions,
  RequirementParseResult,
  RequirementSimpleKind,
  RequirementSimpleNode,
  RequirementStatementNode,
  RequirementText,
  RequirementToken,
} from './parser/index.ts';
export type * from './model.ts';
export type {
  BoxMeasures,
  BoxView,
  LinePart,
  LineView,
  RelationView,
  RequirementCurve,
  RequirementLayout,
  RequirementPrepared,
  RequirementRenderContext,
} from './layout/index.ts';
export {
  REQUIREMENT_DUPLICATE,
  REQUIREMENT_SHARED_NAME,
  REQUIREMENT_STYLE_DROPPED,
  REQUIREMENT_UNKNOWN_NODE,
} from './codes.ts';
