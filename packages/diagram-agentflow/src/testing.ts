/**
 * Test-only entry (`@mermaid-js/diagram-agentflow/testing`): the layout checks the package's
 * specs and the parser-produced corpus spec in conformance share, the plugin's parse path as the
 * pipeline runs it (`parseAgentflowForTest`), and the renderer's harness (the plugin's parse →
 * layout → render seam with the pipeline's render context).
 */
export { agentflowLayoutProblems } from './layout/invariants.ts';
export { JISON_NAMES } from './parser/jison-names.ts';
export { parseAgentflowForTest, renderAgentflowForTest, TEST_VERSION } from './render/harness.ts';
export type {
  ParseAgentflowOptions,
  ParsedAgentflow,
  RenderAgentflowOptions,
  RenderedAgentflow,
} from './render/harness.ts';
export { agentflowConfigDefaults } from './generated/config-defaults.ts';
export { agentflowLabels } from './labels.ts';
export { renderAgentflow } from './render/render.ts';
export type { AgentflowRenderContext, AgentflowRenderWarning } from './render/context.ts';
export {
  agentflowTokens,
  AgentflowTokenKind,
  detectAgentflow,
  parseAgentflow,
} from './parser/index.ts';
export type {
  layoutDir,
  AgentflowParseOptions,
  AgentflowParseResult,
  AgentflowToken,
  AgentflowCallback,
  AgentflowClass,
  AgentflowFinding,
  AgentflowFlowModel,
  AgentflowLabel,
  AgentflowLink,
  AgentflowModel,
  AgentflowModelEdge,
  AgentflowParseWarning,
  AgentflowVertex,
  EdgeSemantic,
  LabelType,
  RESERVED_ID,
  AgentflowShape,
  VertexKind,
  AgentflowChainStmt,
  AgentflowConnectorStmt,
  AgentflowDocument,
  AgentflowEdge,
  AgentflowFlow,
  AgentflowGlobal,
  AgentflowHeader,
  AgentflowLabelNode,
  AgentflowNodeStmt,
  AgentflowSimpleKind,
  AgentflowSimpleStmt,
  AgentflowStatementNode,
} from './parser/index.ts';
export { semanticModel } from './parser/semantic.ts';
export type {
  AgentflowSemanticModel,
  SemanticConnector,
  SemanticDiagnostic,
  SemanticEdge,
  SemanticSubGraph,
  SemanticVertex,
} from './parser/semantic.ts';
export {
  AGENTFLOW_CONFIG_INVALID,
  layoutAgentflow,
  prepareAgentflow,
  shapeOutline,
} from './layout/index.ts';
export type {
  AgentflowEdgeView,
  AgentflowGroupView,
  AgentflowLayout,
  Arrowhead,
  CurveKind,
  ShapeGeometry,
  AgentflowLayoutContext,
  AgentflowNodeView,
  AgentflowPrepared,
  AgentflowWarning,
  LayoutShape,
} from './layout/index.ts';
