// Mermaid's own code, under the MIT License: see the NOTICE file.

// TALA's `internal/placementcost`: what the placement stages call (#1471, #1472). Inside the
// folder, import the file that has what you need; this list is for the code that uses scoring.

export { axisScore } from './axis.ts';
export { edgeLength, containerAlignmentCost, graphEdgeCrossings } from './graph.ts';
export { nodeEdgeLength, nodesEdgeLength } from './edge-length.ts';
export type { EdgeLengthOptions } from './edge-length.ts';
export {
  NodeEdgeLengthScorer,
  newNodeEdgeLengthScorer,
  newNodeEdgeLengthSweepScorer,
} from './edge-length-scorer.ts';
export { EdgeLengthSession, newEdgeLengthSession } from './edge-length-session.ts';
export { IDEAL_GAP_SIZE, SIDE_EDGE_SPACING } from './geometry.ts';
export { columnCrossingCost, nodeSymmetry, nodesSymmetry } from './symmetry.ts';
