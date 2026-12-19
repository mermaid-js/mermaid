// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/brandes_kopf.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/brandes_kopf.go (d2 411e9ce52):
// `alignmentDirection`, `(Placement).alignHierarchy`, `fitSiblingContainers`,
// `translatePlacementSubtree` and `median`. The alignment nodes are in brandes-kopf-nodes.ts,
// the sweep's passes in brandes-kopf-compaction.ts.
//
// After Brandes and Köpf, "Fast and Simple Horizontal Coordinate Assignment", its 2020 erratum
// by Brandes, Walter and Zink (arXiv 2008.01252), and Carstens, "Node and Label Placement in a
// Layered Layout Algorithm" (section 3.2.1): four sweeps (top-left, top-right, bottom-left,
// bottom-right) each align nodes with a median neighbour into blocks and compact the blocks;
// the narrowest sweep sets the frame the others are shifted to, and each node takes the median
// of its four positions. Only leaves are aligned; containers are wrapped round them after.
// cspell:ignore Carstens Köpf Zink

import { round } from '../go-math/index.ts';
import { Orientation } from '../geo/orientation.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { wrapChildren } from '../layoutgraph/node-fit.ts';
import { translate } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import type { RenderWorkBudget } from '../limits/work.ts';
import { sortOrdered } from '../xsort/index.ts';
import { levelNodes } from './crossing.ts';
import type { ByLevel } from './crossing.ts';
import {
  horizontalCompaction,
  markConflicts,
  verticalAlignment,
} from './brandes-kopf-compaction.ts';
import type { Conflicts } from './brandes-kopf-compaction.ts';
import { alignmentGraphNode, createAlignmentNodes } from './brandes-kopf-nodes.ts';
import { graphNodeOf, SIBLING_DUMMY_SPACING, SIBLING_SPACING } from './placement-node.ts';
import type { PlacementNode } from './placement-node.ts';

/** Go's `alignmentDirection`. */
interface AlignmentDirection {
  vertical: Orientation;
  horizontal: Orientation;
}

/** Go's sweep order: `TL`, `TR`, `BL`, `BR`. */
const ALIGNMENTS: readonly AlignmentDirection[] = [
  { vertical: Orientation.Top, horizontal: Orientation.Left },
  { vertical: Orientation.Top, horizontal: Orientation.Right },
  { vertical: Orientation.Bottom, horizontal: Orientation.Left },
  { vertical: Orientation.Bottom, horizontal: Orientation.Right },
];

interface Sweeps {
  minX: number[];
  maxX: number[];
  /** Each node's left edge in each sweep, in sweep order. */
  xs: Map<PlacementNode, number[]>;
  minWidthAlignment: number;
}

/** The four sweeps: alignment, compaction and each node's resulting left edge. */
function runSweeps(
  byLevel: ByLevel,
  compactSpacing: boolean,
  guard: WorkGuard,
  renderBudget?: RenderWorkBudget
): Sweeps {
  const s: Sweeps = { minX: [], maxX: [], xs: new Map(), minWidthAlignment: -1 };
  let conflicts: Conflicts = new Map();
  let minWidth = Infinity;
  ALIGNMENTS.forEach((d, i) => {
    guard.step();
    let minX = Infinity;
    let maxX = -Infinity;
    const nodes = createAlignmentNodes(
      byLevel,
      d.vertical,
      d.horizontal,
      compactSpacing,
      renderBudget
    );
    if (i === 0) conflicts = markConflicts(nodes, renderBudget);
    verticalAlignment(nodes, conflicts, d.horizontal, renderBudget);
    horizontalCompaction(nodes, d.horizontal, renderBudget);
    for (const n of nodes) {
      guard.step();
      const x = n.x + n.root.blockSize / 2.0 - alignmentGraphNode(n).width / 2.0;
      const list = s.xs.get(n.pn);
      if (list === undefined) s.xs.set(n.pn, [x]);
      else list.push(x);
      minX = Math.min(minX, n.x);
      maxX = Math.max(maxX, n.x + n.blockSize);
    }
    s.minX.push(minX);
    s.maxX.push(maxX);
    const width = maxX - minX;
    if (width < minWidth) {
      minWidth = width;
      s.minWidthAlignment = i;
    }
  });
  return s;
}

/**
 * Go's `(Placement).alignHierarchy`: sets each node's x to the rounded median of its four
 * sweeps, each shifted into the narrowest sweep's frame, then fits the containers.
 */
export function alignHierarchy(
  byLevel: ByLevel,
  compactSpacing: boolean,
  renderBudget?: RenderWorkBudget
): void {
  const guard = new WorkGuard('AlignHierarchy', MAX_ENGINE_WORK_UNITS, renderBudget);
  const s = runSweeps(byLevel, compactSpacing, guard, renderBudget);
  const shift = ALIGNMENTS.map((d, i) => {
    guard.step();
    const best = s.minWidthAlignment;
    return d.horizontal === Orientation.Left
      ? (s.minX[best] as number) - (s.minX[i] as number)
      : (s.maxX[best] as number) - (s.maxX[i] as number);
  });
  const updates: { node: Node; x: number }[] = [];
  for (const [pn, x] of s.xs) {
    guard.step();
    for (let i = 0; i < x.length; i++) {
      guard.step();
      x[i] = (x[i] as number) + (shift[i] as number);
    }
    updates.push({ node: graphNodeOf(pn), x: round(median(x)) });
  }
  for (const update of updates) {
    if (update.node.topLeft === undefined) throw new GoPanic('TALA hierarchy node is not placed');
    update.node.topLeft.x = update.x;
  }
  for (let level = 0; level < byLevel.size; level++) {
    fitSiblingContainers(levelNodes(byLevel, level), guard);
  }
}

function placedX(node: Node): number {
  if (node.topLeft === undefined) throw new GoPanic('TALA hierarchy node is not placed');
  return node.topLeft.x;
}

/**
 * Go's `fitSiblingContainers`: wraps each container round its children, inside out, and opens
 * only the gaps of a row that the wrapped rectangles need, keeping the row's centre.
 */
export function fitSiblingContainers(row: readonly PlacementNode[], guard: WorkGuard): void {
  let hasContainer = false;
  for (const node of row) {
    guard.step();
    if (node.isContainer) {
      hasContainer = true;
      fitSiblingContainers(node.children, guard);
      wrapChildren(graphNodeOf(node));
    }
  }
  if (!hasContainer || row.length < 2) return;
  const shifts = new Array<number>(row.length).fill(0);
  for (let i = 1; i < row.length; i++) {
    guard.step();
    const prev = row[i - 1] as PlacementNode;
    const curr = row[i] as PlacementNode;
    const gap = prev.isDummy || curr.isDummy ? SIBLING_DUMMY_SPACING : SIBLING_SPACING;
    const prevNode = graphNodeOf(prev);
    const minX = placedX(prevNode) + (shifts[i - 1] as number) + prevNode.width + gap;
    shifts[i] = Math.max(0, Math.ceil(minX - placedX(graphNodeOf(curr))));
  }
  // The first sibling stays; when the last moved, the sides share the growth.
  const centerShift = round((shifts[row.length - 1] as number) / 2);
  row.forEach((node, i) => {
    const dx = (shifts[i] as number) - centerShift;
    if (dx !== 0) translatePlacementSubtree(node, dx, guard);
  });
}

/** Go's `translatePlacementSubtree`. */
export function translatePlacementSubtree(node: PlacementNode, dx: number, guard: WorkGuard): void {
  guard.step();
  translate(graphNodeOf(node), dx, 0);
  for (const child of node.children) translatePlacementSubtree(child, dx, guard);
}

/** Go's `median`: the middle value, or the mean of the two middle values. */
export function median(numbers: readonly number[]): number {
  if (numbers.length === 0) return 0;
  if (numbers.length === 1) return numbers[0] as number;
  const ordered = [...numbers];
  sortOrdered(ordered);
  if (ordered.length % 2 === 1) return ordered[Math.trunc(ordered.length / 2)] as number;
  const middle = ordered.length / 2;
  return (ordered[middle - 1] as number) / 2 + (ordered[middle] as number) / 2;
}
