// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees/invariants_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/trees/invariants_test.go (d2 411e9ce52):
// `TestValidateBottomOrientation`. The two `positionTreeEdgeLabels` tests of that file are in
// layout-place-tree.spec.ts.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { InvariantError } from '../invariant/errors.ts';
import { newNode } from '../layoutgraph/node.ts';
import { newTree } from '../layoutgraph/tree.ts';
import { validateBottomOrientation } from './geometry.ts';
import { newWorkGuard } from './types.ts';

describe('validateBottomOrientation', () => {
  it('accepts a child below its parent and rejects one above (TestValidateBottomOrientation)', () => {
    const parent = newTree(newNode(1, 10, 10));
    parent.node.topLeft = newPoint(0, 0);
    const child = newTree(newNode(2, 10, 10));
    child.parent = parent;
    const childTopLeft = newPoint(0, 20);
    child.node.topLeft = childTopLeft;
    parent.children = [child];

    expect(() => {
      validateBottomOrientation(parent, newWorkGuard('TreeInvariantTest'));
    }).not.toThrow();
    childTopLeft.y = 5;
    expect(() => {
      validateBottomOrientation(parent, newWorkGuard('TreeInvariantTest'));
    }).toThrow(InvariantError);
  });
});
