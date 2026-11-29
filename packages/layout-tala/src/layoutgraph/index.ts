// Mermaid's own code, under the MIT License: see the NOTICE file.

// TALA's `internal/layoutgraph`: what the folder gives the other folders and the conformance
// harness (the test-only `graphjson` port is there). Inside the package, import the file that
// has what you need; this list is for code outside it.

export { clone } from './clone.ts';
export { COLUMN, isActiveCluster, ROW } from './cluster.ts';
export type { Cluster, EdgeAbduction } from './cluster.ts';
export { EDGE_STYLE_KEYS } from './edge-style.ts';
export type { EdgeStyle } from './edge-style.ts';
export { isLoop, newEdge } from './edge.ts';
export type { Edge } from './edge.ts';
export {
  clusterOrder,
  containerRdfsOrder,
  hubOrder,
  newGraph,
  sequenceOrder,
  treeOrder,
} from './graph.ts';
export type { Graph } from './graph.ts';
export { computeCellSize } from './graph-cell-size.ts';
export { newHierarchy } from './hierarchy.ts';
export type { Hierarchy } from './hierarchy.ts';
export { compareEntityIds, entityId } from './id.ts';
export type { EntityId } from './id.ts';
export type { Icon, Label } from './label.ts';
export {
  addEdgeToNode,
  addNear,
  newNode,
  nodeEntityId,
  orderedNears,
  owningContainer,
  setNodeNumColumns,
  setShape,
  shapeType,
} from './node.ts';
export type { Node, StepPaint } from './node.ts';
export type { HerdAssignment } from './node.ts';
export {
  contextWithTransactionWorkGuard,
  ensureTransactionWorkGuard,
  newRunContext,
} from './run-context.ts';
export type { RunContext } from './run-context.ts';
export { isActiveSequence } from './sequence.ts';
export type { Sequence } from './sequence.ts';
export { buildNodeToTree, newTree } from './tree.ts';
export type { Tree } from './tree.ts';
export { UNBOUNDED_WORK } from './work.ts';
export type { WorkStepper } from './work.ts';
// The transaction layer (#1488), for hierarchy, packing, placement and trees.
export { INVALID_CANDIDATE, isCandidateRejection, NON_IMPROVING_CANDIDATE } from './errors.ts';
export type { CandidateRejection } from './errors.ts';
export { addNode, isBadState } from './graph-validation.ts';
export { moveNodeAbsWithChildren, translate } from './node-overlap.ts';
export { placementRejected } from './transaction-prefilter.ts';
export {
  chargeTopologySnapshot,
  newGraphStateSnapshot,
  ownedNodes,
  tracksNode,
  updateGraphState,
} from './transaction-state.ts';
export type { GraphState, GraphStateSnapshotOptions } from './transaction-state.ts';
export {
  addOp,
  captureTransactionPlacementCosts,
  clearTransaction,
  cloneGeometryTransaction,
  commitTransaction,
  newRequestTransaction,
  newRequestTransactionWithWorkGuard,
  originalDimensions,
  preservePriorGraphState,
  releaseTransaction,
  restoreGraphState,
  restoreTransactionPlacementCosts,
  rollbackTransaction,
  updateTransactionState,
} from './transaction.ts';
export type { Transaction, TransactionOp, TransactionOptions } from './transaction.ts';
export { validate, validateSubgraphCombination } from './topology-preflight.ts';
export { TopologyError } from './topology-preflight-errors.ts';
