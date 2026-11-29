// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/selected_label_clearance_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/selected_label_clearance_test.go
// (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { textClearanceGain } from './selected-label-clearance.ts';
import type { LabelInk } from './selected-label-clearance.ts';

const text = (x: number): LabelInk => ({
  box: { topLeft: newPoint(x, 0), width: 20, height: 10 },
  text: true,
});

describe('textClearanceGain (TestLabelRepairCannotWorsenAnotherOverlap)', () => {
  const before = [text(10)];
  const after = [text(20)];
  // Clear the label on the left while burying more of the one on the right. Counting just
  // the number of contacts would accept this.
  const obstacles = [text(-1), text(29)];
  it('rejects a deeper overlap', () => {
    expect(textClearanceGain(before, after, obstacles)).toBeLessThan(0);
  });
  it('counts one cleared label', () => {
    expect(textClearanceGain(before, after, obstacles.slice(0, 1))).toBe(1);
  });
});
