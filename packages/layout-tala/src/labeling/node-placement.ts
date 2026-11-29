// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labeling/placement.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labeling/placement.go (d2 411e9ce52): the node
// pass of `place`, which moves each movable icon and node label to the place with the fewest
// overlaps. Go's one loop body is split into its icon search, its label search over the
// preference tiers, and the tie-break between equally good outside positions.

import { isOutside } from '../label/geometry.ts';
import { PADDING, UNSET } from '../label/position.ts';
import type { Position } from '../label/position.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Icon, Label } from '../layoutgraph/label.ts';
import { isImage, labelBoxFits, padLabelCandidate } from '../layoutgraph/labeling-access.ts';
import {
  hasWideCaptionWithFixedIcon,
  iconSize,
  innerBox,
  labelTopLeft,
} from '../layoutgraph/node-fit.ts';
import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { scoreNodeLabelOverlaps } from './edge-search.ts';
import {
  collectLabelPlacementAncestors,
  edgeOverlapCount,
  nodeOverlapCount,
  obstacleBox,
  partialNodeOverlapCount,
} from './guard.ts';
import type { LabelPlacementWorkGuard } from './guard.ts';
import {
  compareLabelPositions,
  labelPositionPreferences,
  labelPositionPreferenceTranches,
} from './model.ts';

/** What the pass over one node reads. */
interface NodePass {
  readonly graph: Graph;
  readonly node: Node;
  readonly placed: Node[];
  readonly siblings: Node[];
  readonly ancestors: readonly Node[];
  readonly fixedCaptionCount: number;
  readonly guard: LabelPlacementWorkGuard;
}

/** Go's best-so-far of the pass: the icon's search leaves its box for the label's to start from. */
interface Best {
  iconPosition: Position;
  box: Node | undefined;
}

/** The node's siblings in its container, and its children when it is a container. */
function siblingsAndChildren(graph: Graph, node: Node, guard: LabelPlacementWorkGuard): Node[] {
  const result: Node[] = [];
  for (const n of graph.containers.get(node.container) ?? []) {
    guard.step();
    if (n !== node) result.push(n);
  }
  if (isContainerNode(node)) {
    for (const child of graph.containers.get(node) ?? []) {
      guard.step();
      result.push(child);
    }
  }
  return result;
}

/** The box of an icon of the node at `position`. */
function iconBox(graph: Graph, node: Node, position: Position): Node {
  const size = iconSize(node, position);
  return obstacleBox(graph, labelTopLeft(node, position, size, size), size, size);
}

/** The icon pass: the best free place for a movable icon, or its fixed place. */
function placeIcon(p: NodePass, icon: Icon, best: Best): void {
  const { graph, node, guard } = p;
  if (icon.positionFixed) {
    best.box = iconBox(graph, node, icon.position);
    best.iconPosition = icon.position;
  } else {
    let bestScore = Infinity;
    for (const position of labelPositionPreferences(node)) {
      guard.step();
      const box = iconBox(graph, node, position);
      const nodeOverlaps = nodeOverlapCount(box, p.siblings, 0, guard);
      const edgeOverlaps = edgeOverlapCount(box, graph.edges, 0, guard);
      const labelOverlaps = nodeOverlapCount(box, p.placed, 0, guard);
      const score = scoreNodeLabelOverlaps(nodeOverlaps, edgeOverlaps, labelOverlaps);
      if (score < bestScore) {
        best.iconPosition = position;
        best.box = box;
        bestScore = score;
        if (score === 0) break;
      }
    }
  }
  guard.step();
  p.placed.push(best.box as Node);
  icon.position = best.iconPosition;
}

/**
 * The box of the node's label at `position`, `scale` times its size; `undefined` for an inside
 * position where the label with its padding does not fit in the node.
 */
function labelBox(p: NodePass, label: Label, position: Position, scale: number): Node | undefined {
  const { node } = p;
  const width = label.width * scale;
  const height = label.height * scale;
  const box = obstacleBox(
    p.graph,
    labelTopLeft(node, position, width, height),
    width,
    height,
    label.text
  );
  // An inside label that escapes the node is a bad place: it must fit with the padding.
  if (!isOutside(position)) {
    padLabelCandidate(box, PADDING);
    if (!labelBoxFits(innerBox(node), box)) return undefined;
    padLabelCandidate(box, -PADDING);
  }
  return box;
}

/**
 * The score of a label box. It keeps `PADDING - 1` from edges, so that an edge meeting the
 * node's border does not count. `fixed` placed boxes (fixed captions) count without padding.
 */
function labelScore(p: NodePass, box: Node, fixed: number): number {
  const { guard } = p;
  const siblingOverlaps = nodeOverlapCount(box, p.siblings, PADDING, guard);
  const ancestorOverlaps = partialNodeOverlapCount(box, p.ancestors, PADDING, guard);
  const edgeOverlaps = edgeOverlapCount(box, p.graph.edges, PADDING - 1, guard);
  const fixedOverlaps = nodeOverlapCount(box, p.placed.slice(0, fixed), 0, guard);
  const labelOverlaps =
    nodeOverlapCount(box, p.placed.slice(fixed), PADDING, guard) + fixedOverlaps;
  return scoreNodeLabelOverlaps(siblingOverlaps + ancestorOverlaps, edgeOverlaps, labelOverlaps);
}

/**
 * Of equally good outside positions, the one with the most room: each scored again with a
 * label twice the size, every placed box with padding.
 */
function breakTie(
  p: NodePass,
  label: Label,
  tied: readonly Position[],
  tiedBoxes: readonly Node[]
): { position: Position; box: Node | undefined } {
  let bestScore = Infinity;
  let position: Position = UNSET;
  let box: Node | undefined;
  tied.forEach((candidate, i) => {
    p.guard.step();
    const big = labelBox(p, label, candidate, 2);
    if (big === undefined) return;
    const score = labelScore(p, big, 0);
    if (score < bestScore) {
      bestScore = score;
      position = candidate;
      box = tiedBoxes[i];
    }
  });
  return { position, box };
}

/** The label search so far, across the tiers: Go's `bestScore` and `bestLabelPosition`. */
interface LabelSearch {
  score: number;
  position: Position;
  /** The equally good outside positions of the current tier, and their boxes. */
  tied: Position[];
  tiedBoxes: Node[];
}

/** One candidate of a tier: kept when better, or added to the ties when as good and outside. */
function considerLabel(
  p: NodePass,
  s: LabelSearch,
  best: Best,
  position: Position,
  box: Node,
  fixed: number
): void {
  const score = labelScore(p, box, fixed);
  if (score < s.score) {
    s.position = position;
    best.box = box;
    s.score = score;
    const outside = isOutside(position);
    s.tied = outside ? [position] : [];
    s.tiedBoxes = outside ? [box] : [];
    return;
  }
  const tie =
    score === s.score &&
    compareLabelPositions(p.node, position, s.position) === 0 &&
    isOutside(s.position) &&
    isOutside(position);
  if (tie) {
    s.tied.push(position);
    s.tiedBoxes.push(box);
  }
}

/** The label pass: the best place over the preference tiers, ties broken by room. */
function placeLabel(p: NodePass, label: Label, best: Best): void {
  const { node, guard } = p;
  const fixed =
    node.container !== undefined && hasWideCaptionWithFixedIcon(node) ? p.fixedCaptionCount : 0;
  const s: LabelSearch = { score: Infinity, position: UNSET, tied: [], tiedBoxes: [] };
  for (const tranche of labelPositionPreferenceTranches(node)) {
    guard.step();
    s.tied = [];
    s.tiedBoxes = [];
    for (const position of tranche) {
      guard.step();
      if (position === best.iconPosition) continue;
      const box = labelBox(p, label, position, 1);
      if (box !== undefined) considerLabel(p, s, best, position, box, fixed);
    }
    if (s.tied.length > 1) {
      const tie = breakTie(p, label, s.tied, s.tiedBoxes);
      s.position = tie.position;
      best.box = tie.box;
    }
  }
  guard.step();
  p.placed.push(best.box as Node);
  label.position = s.position;
}

/**
 * The node pass of Go's `place`: moves each node's movable icon and label where it overlaps
 * least. Each placed box joins `placed`; the first `fixedCaptionCount` are fixed captions.
 */
export function placeNodeLabels(
  graph: Graph,
  placed: Node[],
  fixedCaptionCount: number,
  guard: LabelPlacementWorkGuard
): void {
  for (const node of graph.nodes) {
    guard.step();
    const siblings = siblingsAndChildren(graph, node, guard);
    const ancestors = collectLabelPlacementAncestors(node, guard);
    const p: NodePass = { graph, node, placed, siblings, ancestors, fixedCaptionCount, guard };
    const best: Best = { iconPosition: UNSET, box: undefined };
    const icon = node.icon;
    if (icon !== undefined && !isImage(node)) placeIcon(p, icon, best);
    const label = node.label;
    if (label === undefined || label.positionFixed) continue;
    if (icon !== undefined && !isImage(node)) siblings.push(iconBox(graph, node, icon.position));
    placeLabel(p, label, best);
  }
}
