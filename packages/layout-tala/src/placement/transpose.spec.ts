// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/transpose_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/transpose_test.go (d2 411e9ce52):
// TestTransposeRejectsDiagonalSecondNeighbor. Not ported from atomicity_test.go:
// TestTransposeMidReachabilityCancellationReturnsErrorWithoutMutation, which cancels from a
// context's `Err` (the port has no cancellation, README "Context").
import { describe, expect, it } from 'vitest';
import { isDiagonal } from '../geo/orientation-methods.ts';
import { newPoint } from '../geo/point.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import { orientation } from '../layoutgraph/node-geometry.ts';
import { newNode } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { placementTranspose } from './transpose.ts';

describe('placementTranspose', () => {
  it('rejects a diagonal second neighbour (TestTransposeRejectsDiagonalSecondNeighbor)', () => {
    const g = newGraph();
    g.cellSize = 10;
    const center = newNode(1, 10, 10);
    center.topLeft = newPoint(0, 0);
    const orthogonal = newNode(2, 10, 10);
    orthogonal.topLeft = newPoint(30, 0);
    const diagonal = newNode(3, 10, 10);
    diagonal.topLeft = newPoint(30, 30);
    const other = newNode(4, 10, 10);
    other.topLeft = newPoint(0, 30);
    for (const n of [center, orthogonal, diagonal, other]) addNewNodeToContainer(g, undefined, n);
    // Edge order matters: the typo checked the orthogonal neighbour twice and never the second,
    // diagonal one.
    connect(g, center, orthogonal);
    connect(g, center, diagonal);
    connect(g, orthogonal, other);

    expect(isDiagonal(orientation(center, diagonal))).toBe(true);
    expect(placementTranspose(newRunContext('Test'), g, center, undefined)).toBe(false);
    expect(center.topLeft).toEqual({ x: 0, y: 0 });
  });
});
