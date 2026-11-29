// Ported from d2 d2layouts/d2talalayout/internal/quality/labels.go (d2 411e9ce52):
// `scoreExistingLabelPlacements`, the part of the completed-layout score that reads where the
// labels and icons ended up. The box helpers are in labels.ts and `findSharedSegments` in
// shared-segments.ts.

import { copyPoint } from '../geo/point.ts';
import { PADDING } from '../label/position.ts';
import { positionArrowheadLabel } from '../labeling/arrowhead.ts';
import type { PositionedArrowheadLabel } from '../labeling/arrowhead.ts';
import { scoreEdgeLabelOverlaps, scoreNodeLabelOverlaps } from '../labeling/edge-search.ts';
import { SHARED_SEGMENT_CLEARANCE } from '../labeling/placement.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isImage } from '../layoutgraph/labeling-access.ts';
import type { Node } from '../layoutgraph/node.ts';
import { iconSize, labelTopLeft } from '../layoutgraph/node-fit.ts';
import { effectiveContainer } from '../layoutgraph/node-geometry.ts';
import { MAX_ENGINE_TREE_DEPTH } from '../limits/work.ts';
import type { WorkGuard } from '../limits/work.ts';
import { QualityError } from './errors.ts';
import { chargeEvaluationWork, evaluationIsDescendantOf } from './evaluation-guard.ts';
import {
  boxOverlapCount,
  edgeOverlapCount,
  labelBox,
  nodeOverlapArea,
  nodeOverlapCount,
  partialNodeOverlapCount,
} from './labels.ts';
import type { PlacedBox } from './labels.ts';
import { findSharedSegments } from './shared-segments.ts';

/** Go's `layoutgraph.MaxTopologyDepth`. */
const MAX_TOPOLOGY_DEPTH = MAX_ENGINE_TREE_DEPTH;

/** One scoring pass: the boxes placed so far, which each later label is scored against. */
interface Pass {
  readonly g: Graph;
  readonly guard: WorkGuard;
  readonly placedBoxes: PlacedBox[];
  totalScore: number;
}

function arrowheadBox(label: PositionedArrowheadLabel | undefined): PlacedBox {
  const placed = label as PositionedArrowheadLabel;
  return { topLeft: placed.topLeft, width: placed.width, height: placed.height };
}

/** Arrowhead labels and loop labels take their space before node and edge labels are scored. */
function reserveArrowheadAndLoopLabels(p: Pass): void {
  const { g, guard, placedBoxes } = p;
  for (const edge of g.edges) {
    guard.step();
    if (edge.sourceArrowheadLabel !== undefined) {
      chargeEvaluationWork(guard, edge.points.length);
      placedBoxes.push(arrowheadBox(positionArrowheadLabel(edge, false, edge.points)));
    }
    if (edge.targetArrowheadLabel !== undefined) {
      chargeEvaluationWork(guard, edge.points.length);
      placedBoxes.push(arrowheadBox(positionArrowheadLabel(edge, true, edge.points)));
    }
  }
  for (const edge of g.edges) {
    guard.step();
    if (isLoop(edge) && edge.label !== undefined) {
      chargeEvaluationWork(guard, edge.points.length);
      placedBoxes.push(labelBox(edge));
    }
  }
}

function scoreIcon(p: Pass, node: Node): void {
  if (node.icon === undefined || isImage(node)) return;
  const { g, guard, placedBoxes } = p;
  const size = iconSize(node, node.icon.position);
  const iconBox: PlacedBox = {
    topLeft: labelTopLeft(node, node.icon.position, size, size),
    width: size,
    height: size,
  };
  const nodeOverlaps = nodeOverlapCount(iconBox, g.nodes, 0, guard);
  const edgeOverlaps = edgeOverlapCount(iconBox, g.edges, 0, guard);
  const labelOverlaps = boxOverlapCount(iconBox, placedBoxes, 0, guard);
  p.totalScore += scoreNodeLabelOverlaps(nodeOverlaps, edgeOverlaps, labelOverlaps);
  placedBoxes.push(iconBox);
}

/** The node's siblings, and its children when it is a container. */
function siblingsAndChildrenOf(p: Pass, node: Node): Node[] {
  const { g, guard } = p;
  const nodes: Node[] = [];
  for (const sibling of g.containers.get(node.container) ?? []) {
    guard.step();
    if (sibling !== node) nodes.push(sibling);
  }
  if (node.isContainer) {
    for (const child of g.containers.get(node) ?? []) {
      guard.step();
      nodes.push(child);
    }
  }
  return nodes;
}

/** The node and the containers round it, innermost first. */
function ancestorsOf(p: Pass, node: Node): Node[] {
  const ancestors: Node[] = [];
  let depth = 0;
  for (
    let current: Node | undefined = node;
    current !== undefined;
    current = effectiveContainer(current)
  ) {
    p.guard.step();
    if (depth >= MAX_TOPOLOGY_DEPTH) {
      throw new QualityError(`TALA Evaluate container depth exceeds limit ${MAX_TOPOLOGY_DEPTH}`);
    }
    ancestors.push(current);
    depth++;
  }
  return ancestors;
}

function scoreNodeLabel(p: Pass, node: Node): void {
  const { g, guard, placedBoxes } = p;
  scoreIcon(p, node);
  const label = node.label;
  if (label === undefined) return;
  const nodeLabelBox: PlacedBox = {
    topLeft: labelTopLeft(node, label.position, label.width, label.height),
    width: label.width,
    height: label.height,
  };
  const siblingsAndChildren = siblingsAndChildrenOf(p, node);
  const ancestors = ancestorsOf(p, node);
  const siblingOverlaps = nodeOverlapCount(nodeLabelBox, siblingsAndChildren, PADDING, guard);
  const ancestorOverlaps = partialNodeOverlapCount(nodeLabelBox, ancestors, PADDING, guard);
  const edgeOverlaps = edgeOverlapCount(nodeLabelBox, g.edges, PADDING - 1, guard);
  const labelOverlaps = boxOverlapCount(nodeLabelBox, placedBoxes, PADDING, guard);
  p.totalScore += scoreNodeLabelOverlaps(
    siblingOverlaps + ancestorOverlaps,
    edgeOverlaps,
    labelOverlaps
  );
  placedBoxes.push(nodeLabelBox);
}

/** A box round each shared segment, `SHARED_SEGMENT_CLEARANCE` to each side of it. */
function sharedSegmentBoxesOf(p: Pass): PlacedBox[] {
  const boxes: PlacedBox[] = [];
  for (const segment of findSharedSegments(p.g.edges, p.guard)) {
    p.guard.step();
    const topLeft = copyPoint(segment.start);
    let width = segment.end.x - segment.start.x;
    let height = segment.end.y - segment.start.y;
    if (segment.end.x === segment.start.x) {
      width = 2 * SHARED_SEGMENT_CLEARANCE;
      topLeft.x -= SHARED_SEGMENT_CLEARANCE;
    } else {
      height = 2 * SHARED_SEGMENT_CLEARANCE;
      topLeft.y -= SHARED_SEGMENT_CLEARANCE;
    }
    boxes.push({ topLeft, width, height });
  }
  return boxes;
}

/** The nodes that hold an end of `edge` without being one, and the rest. */
function splitByAncestry(p: Pass, edge: Edge): [ancestors: Node[], nonAncestors: Node[]] {
  const ancestors: Node[] = [];
  const nonAncestors: Node[] = [];
  for (const node of p.g.nodes) {
    p.guard.step();
    const fromDescendant = evaluationIsDescendantOf(edge.from, node, p.guard);
    const toDescendant = evaluationIsDescendantOf(edge.to, node, p.guard);
    if (node !== edge.from && node !== edge.to && (fromDescendant || toDescendant)) {
      ancestors.push(node);
    } else {
      nonAncestors.push(node);
    }
  }
  return [ancestors, nonAncestors];
}

function scoreEdgeLabel(p: Pass, edge: Edge, sharedSegmentBoxes: readonly PlacedBox[]): void {
  const { g, guard, placedBoxes } = p;
  chargeEvaluationWork(guard, edge.points.length);
  const edgeLabelBox = labelBox(edge);
  const otherEdges: Edge[] = [];
  for (const other of g.edges) {
    guard.step();
    if (other !== edge) otherEdges.push(other);
  }
  const [ancestors, nonAncestors] = splitByAncestry(p, edge);
  const ancestorOverlapArea = nodeOverlapArea(edgeLabelBox, ancestors, PADDING, true, guard);
  const nonAncestorOverlapArea = nodeOverlapArea(
    edgeLabelBox,
    nonAncestors,
    PADDING,
    false,
    guard
  );
  const edgeOverlaps = edgeOverlapCount(edgeLabelBox, otherEdges, PADDING, guard);
  const labelOverlaps = boxOverlapCount(edgeLabelBox, placedBoxes, 0, guard);
  const almostLabelOverlaps = boxOverlapCount(edgeLabelBox, placedBoxes, PADDING, guard);
  const sharedSegmentOverlaps = boxOverlapCount(edgeLabelBox, sharedSegmentBoxes, PADDING, guard);
  p.totalScore += scoreEdgeLabelOverlaps({
    labelArea: edgeLabelBox.width * edgeLabelBox.height,
    nodeOverlapArea: ancestorOverlapArea + nonAncestorOverlapArea,
    nodeOverlapCount: 0,
    edgeOverlapCount: edgeOverlaps,
    almostLabelOverlapCount: almostLabelOverlaps,
    labelOverlapCount: labelOverlaps,
    sharedSegmentOverlapCount: sharedSegmentOverlaps,
  });
  placedBoxes.push(edgeLabelBox);
}

/**
 * Go's `scoreExistingLabelPlacements`: 1 for labels and icons that overlap nothing, falling
 * towards 0 with what they overlap: nodes, routes, each other and shared segments.
 */
export function scoreExistingLabelPlacements(g: Graph, guard: WorkGuard): number {
  guard.step();
  const p: Pass = { g, guard, placedBoxes: [], totalScore: 0 };
  reserveArrowheadAndLoopLabels(p);
  for (const node of g.nodes) {
    guard.step();
    scoreNodeLabel(p, node);
  }
  const sharedSegmentBoxes = sharedSegmentBoxesOf(p);
  for (const edge of g.edges) {
    guard.step();
    if (edge.label === undefined || isLoop(edge)) continue;
    scoreEdgeLabel(p, edge, sharedSegmentBoxes);
  }
  return 1 / (1 + p.totalScore);
}
