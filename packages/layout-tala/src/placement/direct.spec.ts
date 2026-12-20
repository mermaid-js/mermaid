// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/extracted_kernels_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/extracted_kernels_test.go (d2
// 411e9ce52): TestEdgeDirectionCountsUseSemanticArrowEndpoints,
// TestCompareDirectionCountsIsReflexiveAndPreservesTies and TestDirectionTransforms. Its
// TestOptimizerCanMove is in optimization-guard-can-move.spec.ts. Not ported:
// TestMirrorAxesMidReachabilityCancellationReturnsBeforeMutation and
// TestMirrorAxesMutationCancellationRestoresExactState, which interrupt `mirrorAxes` from a
// context's `Err`: the port has no cancellation (README, "Context").
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import { newNode } from '../layoutgraph/node.ts';
import { sortStableFunc } from '../xsort/xsort.ts';
import { compareDirectionCounts, edgeDirectionCounts, transformsTo } from './direct.ts';
import type { DirectionCount, DirectionCounts } from './direct.ts';

const counts = (values: Partial<DirectionCounts>): DirectionCounts => ({
  left: 0,
  right: 0,
  top: 0,
  bottom: 0,
  ...values,
});

describe('direction counts', () => {
  it('count the semantic arrow endpoints (TestEdgeDirectionCountsUseSemanticArrowEndpoints)', () => {
    const left = newNode(1, 10, 10);
    left.topLeft = newPoint(0, 0);
    const right = newNode(2, 10, 10);
    right.topLeft = newPoint(100, 0);
    const targetRight = newEdge(left, right);
    targetRight.targetArrowhead = TRIANGLE_ARROWHEAD;
    const sourceLeft = newEdge(left, right);
    sourceLeft.sourceArrowhead = TRIANGLE_ARROWHEAD;
    const equivalentTargetLeft = newEdge(right, left);
    equivalentTargetLeft.targetArrowhead = TRIANGLE_ARROWHEAD;
    expect(edgeDirectionCounts(targetRight)).toEqual(counts({ right: 1 }));
    expect(edgeDirectionCounts(sourceLeft)).toEqual(counts({ left: 1 }));
    expect(edgeDirectionCounts(equivalentTargetLeft)).toEqual(edgeDirectionCounts(sourceLeft));
  });

  it('compare reflexively and keep ties but the preferred one (TestCompareDirectionCountsIsReflexiveAndPreservesTies)', () => {
    const values: DirectionCount[] = [
      { direction: Orientation.Left, count: 2 },
      { direction: Orientation.Top, count: 2 },
      { direction: Orientation.Right, count: 2 },
      { direction: Orientation.Bottom, count: 2 },
    ];
    for (const value of values) {
      expect(compareDirectionCounts(value, value, Orientation.Right)).toBe(0);
    }
    sortStableFunc(values, (a, b) => compareDirectionCounts(a, b, Orientation.Right));
    expect(values).toEqual([
      { direction: Orientation.Right, count: 2 },
      { direction: Orientation.Left, count: 2 },
      { direction: Orientation.Top, count: 2 },
      { direction: Orientation.Bottom, count: 2 },
    ]);
  });

  it.each<[Partial<DirectionCounts>, Orientation, boolean, boolean]>([
    [{}, Orientation.Right, false, false],
    [{ right: 1 }, Orientation.Right, false, false],
    [{ right: 1 }, Orientation.Left, true, false],
    [{ bottom: 1 }, Orientation.Top, false, true],
    [{ top: 1 }, Orientation.Bottom, false, true],
    [{ left: 2, top: 1 }, Orientation.Right, true, true],
    [{ left: 1, top: 1, right: 1 }, Orientation.Right, false, true],
    [{ left: 1, bottom: 1 }, Orientation.Bottom, true, false],
    [{ left: 1, bottom: 1 }, Orientation.NONE, true, false],
  ])('turn %o toward %s (TestDirectionTransforms)', (values, direction, mirrorX, mirrorY) => {
    expect(transformsTo(counts(values), direction)).toEqual({ mirrorX, mirrorY });
  });
});
