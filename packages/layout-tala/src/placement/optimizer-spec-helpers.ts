// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_work_test.go),
// Copyright 2022 Terrastruct Inc.

// The random graphs of d2 d2layouts/d2talalayout/internal/placement/optimizer_work_test.go
// (`randomOptimizerGraph`) and optimizer_unoccupied_test.go (`randomSpacingGraph`) (d2 411e9ce52),
// for the optimizer specs. They draw from the generator in Go's order, so a seed gives Go's graph.
// cspell:ignore intn

import { newPoint } from '../geo/point.ts';
import type { Orientation } from '../geo/orientation.ts';
import type { GoRand } from '../go-rand/index.ts';
import { positionFromString } from '../label/position.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { addNodeUnchecked, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { fixLabelPosition } from '../layoutgraph/node-placement-access.ts';
import { updateSpacing } from '../layoutgraph/node-spacing.ts';
import { newNode, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';

export interface RandomGraph {
  g: Graph;
  nodes: Node[];
}

function connectRandomly(random: GoRand, g: Graph, nodes: Node[], minHeightStep: number): void {
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      if (random.intn(4) === 0) {
        const edge = connect(g, nodes[i] as Node, nodes[j] as Node);
        edge.minWidth = random.intn(3) * 40;
        edge.minHeight = random.intn(3) * minHeightStep;
      }
    }
  }
}

/** Go's `randomOptimizerGraph`: placed nodes with random edges and the computed cell size. */
export function randomOptimizerGraph(random: GoRand, count: number): RandomGraph {
  const g = newGraph();
  const nodes: Node[] = [];
  for (let i = 0; i < count; i++) {
    const node = newNode(i + 1, 10 + random.intn(120), 10 + random.intn(90));
    node.topLeft = newPoint(random.intn(40) * 10 - 100, random.intn(40) * 10 - 100);
    addNodeUnchecked(g, node);
    nodes.push(node);
  }
  connectRandomly(random, g, nodes, 40);
  computeCellSize(g);
  return { g, nodes };
}

const SPACING_POSITIONS = [
  'OUTSIDE_TOP_CENTER',
  'OUTSIDE_BOTTOM_LEFT',
  'OUTSIDE_LEFT_MIDDLE',
  'OUTSIDE_RIGHT_TOP',
].map(positionFromString);

function decorate(random: GoRand, node: Node): void {
  switch (random.intn(6)) {
    case 0: {
      const position = SPACING_POSITIONS[random.intn(SPACING_POSITIONS.length)] as number;
      node.label = {
        text: 'x',
        position,
        width: 5 + random.intn(40),
        height: 5 + random.intn(30),
        positionFixed: false,
      };
      fixLabelPosition(node.label);
      updateSpacing(node);
      break;
    }
    case 1:
      node.loopOffsets = new Map([[random.intn(8) as Orientation, 10 + random.intn(60)]]);
      break;
    case 2:
      setShape(node, 'Table');
      break;
  }
}

/**
 * Go's `randomSpacingGraph`: `randomOptimizerGraph` with fractional sizes, outside labels
 * (directional margins), loop offsets and tables, some nodes unplaced, and the given cell size.
 */
export function randomSpacingGraph(random: GoRand, count: number, cellSize: number): RandomGraph {
  const g = newGraph();
  const nodes: Node[] = [];
  for (let i = 0; i < count; i++) {
    let width = 10 + random.intn(160);
    let height = 10 + random.intn(120);
    if (random.intn(3) === 0) {
      width += random.intn(8) / 8;
      height += 0.3 * random.intn(4);
    }
    const node = newNode(i + 1, width, height);
    node.topLeft = newPoint(random.intn(50) * 10 - 150, random.intn(50) * 10 - 150);
    decorate(random, node);
    if (random.intn(8) === 0) node.topLeft = undefined;
    addNodeUnchecked(g, node);
    nodes.push(node);
  }
  connectRandomly(random, g, nodes, 30);
  g.cellSize = cellSize;
  return { g, nodes };
}

/** Places every unplaced node at a random point, as Go's tests' `if n.TopLeft == nil` loops do. */
export function placeUnplaced(random: GoRand, nodes: readonly Node[]): void {
  for (const n of nodes) {
    n.topLeft ??= newPoint(random.intn(50) * 10 - 150, random.intn(50) * 10 - 150);
  }
}
