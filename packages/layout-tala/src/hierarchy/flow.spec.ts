// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/flow_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/flow_test.go (d2 411e9ce52).

import { describe, expect, it } from 'vitest';
import { median } from './brandes-kopf.ts';

describe('the four-pass median (flow_test.go)', () => {
  it('TestFourPassMedianIsCenteredAndReflectionInvariant', () => {
    const cases: [number[], number][] = [
      [[], 0],
      [[7], 7],
      [[4, -2], 1],
      [[5, 1, 3], 3],
      [[200, -100, 100, 0], 50],
      [[Number.MAX_VALUE, Number.MAX_VALUE], Number.MAX_VALUE],
    ];
    for (const [values, want] of cases) {
      const before = [...values];
      // Go compares with ==, so 0 and -0 are one value.
      expect(median(values) === want).toBe(true);
      expect(median(values.map((x) => -x)) === -want).toBe(true);
      expect(values).toEqual(before);
    }
  });
});
