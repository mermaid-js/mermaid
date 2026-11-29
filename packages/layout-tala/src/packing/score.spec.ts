// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/guard_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/guard_test.go (d2 411e9ce52):
// `legacyBinPackScoreForParity`, `TestBinPackScoreGuardedMatchesLegacyPolicy` and
// `TestPackingScoreOrdersCollisionAndFrameCosts`.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { pow } from '../go-math/index.ts';
import { fixedBounds } from '../layoutgraph/node-fit.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { SUBGRAPH_SQUARE_DAMPENER } from './binpack-constants.ts';
import { newWorkGuard } from './guard.ts';
import { compareScores, frameScore, newPackingFrame } from './score.ts';
import type { PackingScore } from './score.ts';

/** Go's `legacyBinPackScoreForParity`. */
function legacyScore(nodes: readonly Node[], root: Node | undefined): number {
  const bounds = fixedBounds(nodes);
  if (bounds === undefined) throw new Error('unplaced');
  const width = bounds.br.x - bounds.tl.x;
  const height = bounds.br.y - bounds.tl.y;
  let penalty = 0;
  if (root !== undefined) {
    if (
      root.desiredWidth !== undefined &&
      root.desiredHeight === undefined &&
      width < root.desiredWidth
    ) {
      penalty = root.desiredWidth - width;
    } else if (
      root.desiredWidth === undefined &&
      root.desiredHeight !== undefined &&
      height < root.desiredHeight
    ) {
      penalty = root.desiredHeight - height;
    }
  }
  return (
    width * height +
    pow(width - height, 2) * SUBGRAPH_SQUARE_DAMPENER +
    pow(penalty, 2) * SUBGRAPH_SQUARE_DAMPENER
  );
}

const score = (s: Partial<PackingScore>): PackingScore => ({
  decorationBodyOverlaps: 0,
  decorationPairs: 0,
  excessArea: 0,
  footprint: 0,
  ...s,
});

describe('the packing score', () => {
  const n1 = newNode(1, 80, 20);
  n1.topLeft = newPoint(0, 0);
  const n2 = newNode(2, 20, 30);
  n2.topLeft = newPoint(90, 40);
  const nodes = [n1, n2];
  const widthRoot = newNode(10, 1, 1);
  widthRoot.desiredWidth = 300;
  const heightRoot = newNode(11, 1, 1);
  heightRoot.desiredHeight = 250;

  it.each([
    ['no desired axis', undefined],
    ['desired width', widthRoot],
    ['desired height', heightRoot],
  ] as const)(
    'matches the legacy policy: %s (TestBinPackScoreGuardedMatchesLegacyPolicy)',
    (_name, root) => {
      const guard = newWorkGuard(1_000_000_000);
      const frame = newPackingFrame(root, nodes, true, guard);
      expect(frameScore(frame, nodes, guard)).toStrictEqual(
        score({ footprint: legacyScore(nodes, root) })
      );
    }
  );

  it('puts readability and the frame before compactness (TestPackingScoreOrdersCollisionAndFrameCosts)', () => {
    // Compactness grows with the square of the coordinates and cannot serve as a safe
    // multiplier for a collision or for overflow of a frame that fits.
    const withCollision = score({ decorationBodyOverlaps: 1, footprint: 10 });
    const clear = score({ excessArea: 1e19, footprint: 1e20 });
    const withinFrame = score({ footprint: 1e25 });
    expect(compareScores(clear, withCollision)).toBeLessThan(0);
    expect(compareScores(withinFrame, clear)).toBeLessThan(0);
  });

  it("orders a NaN below every number, as Go's cmp.Compare does", () => {
    expect(compareScores(score({ footprint: NaN }), score({ footprint: -Infinity }))).toBe(-1);
    expect(compareScores(score({ footprint: NaN }), score({ footprint: NaN }))).toBe(0);
  });
});
