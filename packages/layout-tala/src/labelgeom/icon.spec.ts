// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labelgeom/icon.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labelgeom/icon.go (d2 411e9ce52). Go has no test
// of `IconSize`; these are the values it returns at that commit (d2target's `GetIconSize`, run
// through an overlay test of internal/labelgeom), for inside, border and outside positions,
// boxes too small for an icon and sizes that are not whole numbers.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { positionFromString } from '../label/position.ts';
import { iconSize } from './icon.ts';

const GO: [number, number, string, number][] = [
  [100, 60, 'INSIDE_MIDDLE_CENTER', 30],
  [100, 60, 'INSIDE_TOP_LEFT', 32],
  [100, 60, 'INSIDE_BOTTOM_RIGHT', 32],
  [100, 60, 'OUTSIDE_TOP_LEFT', 32],
  [100, 60, 'BORDER_TOP_CENTER', 32],
  [20, 14, 'INSIDE_MIDDLE_CENTER', 4],
  [20, 14, 'INSIDE_TOP_LEFT', 4],
  [20, 14, 'INSIDE_BOTTOM_RIGHT', 4],
  [20, 14, 'OUTSIDE_TOP_LEFT', 14],
  [20, 14, 'BORDER_TOP_CENTER', 4],
  [0.5, 10, 'INSIDE_MIDDLE_CENTER', 0],
  [0.5, 10, 'INSIDE_TOP_LEFT', 0],
  [0.5, 10, 'INSIDE_BOTTOM_RIGHT', 0],
  [0.5, 10, 'OUTSIDE_TOP_LEFT', 0],
  [0.5, 10, 'BORDER_TOP_CENTER', 0],
  [41.9, 30.7, 'INSIDE_MIDDLE_CENTER', 15],
  [41.9, 30.7, 'INSIDE_TOP_LEFT', 20],
  [41.9, 30.7, 'INSIDE_BOTTOM_RIGHT', 20],
  [41.9, 30.7, 'OUTSIDE_TOP_LEFT', 30],
  [41.9, 30.7, 'BORDER_TOP_CENTER', 20],
  [300, 200, 'INSIDE_MIDDLE_CENTER', 64],
  [300, 200, 'INSIDE_TOP_LEFT', 64],
  [300, 200, 'INSIDE_BOTTOM_RIGHT', 64],
  [300, 200, 'OUTSIDE_TOP_LEFT', 64],
  [300, 200, 'BORDER_TOP_CENTER', 64],
  [12, 12, 'INSIDE_MIDDLE_CENTER', 2],
  [12, 12, 'INSIDE_TOP_LEFT', 2],
  [12, 12, 'INSIDE_BOTTOM_RIGHT', 2],
  [12, 12, 'OUTSIDE_TOP_LEFT', 12],
  [12, 12, 'BORDER_TOP_CENTER', 2],
  [64, 9.9, 'INSIDE_MIDDLE_CENTER', 0],
  [64, 9.9, 'INSIDE_TOP_LEFT', 0],
  [64, 9.9, 'INSIDE_BOTTOM_RIGHT', 0],
  [64, 9.9, 'OUTSIDE_TOP_LEFT', 9],
  [64, 9.9, 'BORDER_TOP_CENTER', 0],
];

describe('IconSize', () => {
  it.each(GO)('a %s by %s box at %s gives Go’s %s', (width, height, position, size) => {
    const box = { topLeft: newPoint(0, 0), width, height };
    expect(iconSize(box, positionFromString(position))).toBe(size);
  });
});
