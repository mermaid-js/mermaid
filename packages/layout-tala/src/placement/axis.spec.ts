// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/axis_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/axis_test.go (d2 411e9ce52), its one
// test.
import { describe, expect, it } from 'vitest';
import {
  axisOpposite,
  INVALID_AXIS,
  INVALID_DIRECTION,
  traversalDirectionOpposite,
} from './axis.ts';

describe('layout axis', () => {
  it('keeps an invalid axis and direction invalid when reversed (TestInvalidAxisAndDirectionRemainInvalidWhenReversed)', () => {
    expect(axisOpposite(INVALID_AXIS)).toBe(INVALID_AXIS);
    expect(traversalDirectionOpposite(INVALID_DIRECTION)).toBe(INVALID_DIRECTION);
  });
});
