// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labelgeom/arrowhead_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labelgeom/arrowhead_test.go (d2 411e9ce52).
// Go compares with d2target's own `GetArrowheadLabelPosition`; here the renderer's values are
// the ones d2target gives at that commit, run as js/wasm.
import { describe, expect, it } from 'vitest';
import type { Point } from '../geo/point.ts';
import { arrowheadTopLeft } from './arrowhead.ts';

const P = (x: number, y: number): Point => ({ x, y });

describe('ArrowheadTopLeft', () => {
  it('truncates the label size, as TALA always has', () => {
    expect(
      arrowheadTopLeft(
        [P(0, 0), P(100, 0)],
        false,
        { source: 'triangle', target: 'none' },
        30.9,
        12.9
      )
    ).toEqual(P(5, -20));
  });

  it.each([
    ['horizontal source', [P(0, 0), P(100, 0)], false, 'triangle', 'none', 30.9, 12.9, P(5, -20)],
    ['horizontal target', [P(0, 0), P(100, 0)], true, 'none', 'diamond', 40, 14, P(55, -25)],
    ['vertical target', [P(0, 0), P(0, 100)], true, 'circle', 'triangle', 21.25, 11.75, P(8, 84)],
    [
      'multi-segment target',
      [P(0, 0), P(45, 0), P(45, 70)],
      true,
      'none',
      'cf-many-required',
      33.8,
      15.2,
      P(56, 50),
    ],
  ] as const)(
    'matches the renderer: %s',
    (_name, route, isTarget, source, target, width, height, want) => {
      expect(arrowheadTopLeft(route, isTarget, { source, target }, width, height)).toEqual(want);
    }
  );
});
