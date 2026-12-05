// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/port_interior_balance_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/port_interior_balance_test.go
// (d2 411e9ce52), all of it: `TestBalanceFixedPortsMovesOnlyInteriorCorridor` and
// `TestBalanceFixedPortsPreservesCurves`, each for a table (with a column port) and a diamond.

import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { newNode, setNodeNumColumns, setShape } from '../layoutgraph/node.ts';
import { SHAPE_TYPES } from '../nodeshape/shape-types.ts';
import { inspect } from '../quality/inspection.ts';
import { routingBalanceEdgeSegments } from './postprocess.ts';

const KINDS = [SHAPE_TYPES.Table, SHAPE_TYPES.Diamond] as const;

/** Two 100 by 100 nodes of `kind` side by side, joined by one edge (by column 0 for tables). */
function fixedPortGraph(kind: string): { g: Graph; e: Edge } {
  const g = newGraph();
  const from = addNode(g, newNode(1, 100, 100));
  from.topLeft = newPoint(0, 0);
  setShape(from, kind);
  const to = addNode(g, newNode(2, 100, 100));
  to.topLeft = newPoint(300, 0);
  setShape(to, kind);
  const e = connect(g, from, to);
  if (kind === SHAPE_TYPES.Table) {
    setNodeNumColumns(from, 1);
    setNodeNumColumns(to, 1);
    e.fromTableColumnIndex = 0;
    e.toTableColumnIndex = 0;
  }
  return { g, e };
}

const points = (...xy: number[]): Point[] =>
  xy.flatMap((v, i) => (i % 2 === 0 ? [newPoint(v, xy[i + 1] as number)] : []));
const values = (route: readonly Point[]) => route.map((p) => ({ x: p.x, y: p.y }));

describe('TestBalanceFixedPortsMovesOnlyInteriorCorridor', () => {
  it.each(KINDS)('%s', (kind) => {
    const { g, e } = fixedPortGraph(kind);
    e.points = points(100, 50, 130, 50, 130, 200, 220, 200, 220, 300, 270, 300, 270, 50, 300, 50);
    const original = values(e.points);
    const before = inspect(g);
    routingBalanceEdgeSegments(g);
    const after = values(e.points);
    // The fixed approaches stay.
    expect(after[0]).toEqual(original[0]);
    expect(after[1]).toEqual(original[1]);
    expect(after.at(-2)).toEqual(original.at(-2));
    expect(after.at(-1)).toEqual(original.at(-1));
    // The interior corridor moves.
    expect(after).not.toEqual(original);
    const metrics = inspect(g);
    expect(metrics.routeObstructions).toBeLessThanOrEqual(before.routeObstructions);
    expect(metrics.crossings).toBeLessThanOrEqual(before.crossings);
  });
});

describe('TestBalanceFixedPortsPreservesCurves', () => {
  it.each(KINDS)('%s', (kind) => {
    const { g, e } = fixedPortGraph(kind);
    e.isCurve = true;
    // Two cubic segments can have an orthogonal control polygon; moving its interior bends
    // still changes the rendered curves, which the polyline checks cannot validate.
    e.points = points(100, 50, 130, 50, 130, 200, 220, 200, 220, 300, 300, 300, 300, 50);
    const original = values(e.points);
    routingBalanceEdgeSegments(g);
    expect(e.isCurve).toBe(true);
    expect(values(e.points)).toEqual(original);
  });
});
