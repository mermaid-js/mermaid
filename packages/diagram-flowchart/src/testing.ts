/**
 * Test-only entry (`@mermaid-js/diagram-flowchart/testing`): internals other packages' specs
 * compare against. The class renderer carries a copy of `routePath` (packages never import
 * each other); conformance checks the two draw the same paths. `shapeNames` lists every
 * `@{ shape }` name, so a spec can draw them all.
 */
export { JISON_NAMES } from './parser/jison-names.ts';
export { shapeNames } from './parser/shapes.ts';
export { flowchartConfigDefaults } from './generated/config-defaults.ts';
export { detectFlowchart, flowchartTokens, FlowTokenKind } from './parser/index.ts';
export { parseWithNotes as parseFlowchart } from './parser/with-notes.ts';
export type {
  FlowParseOptions,
  FlowParseResult,
  FlowToken,
  FlowchartType,
  FlowCallback,
  FlowClass,
  FlowLabel,
  FlowLink,
  FlowModel,
  FlowModelEdge,
  FlowModelSubgraph,
  FlowVertex,
  LabelType,
  FlowChainStmt,
  FlowDocument,
  FlowEdge,
  FlowHeader,
  FlowLabelNode,
  FlowNodeStmt,
  FlowSimpleKind,
  FlowSimpleStmt,
  FlowStatementNode,
  FlowSubgraph,
} from './parser/index.ts';
export {
  layoutWithNotes as layoutFlowchart,
  renderWithNotes as renderFlowchart,
} from './render/with-notes.ts';
export type { FlowLayout } from './render/render.ts';
export type { FlowRenderContext, FlowWarning } from './render/context.ts';
