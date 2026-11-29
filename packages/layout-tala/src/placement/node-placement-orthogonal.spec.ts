// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/layout_invariants_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/layout_invariants_test.go (d2
// 411e9ce52): TestValidateGridAlignment. Its TestValidatePlacedNodes is in
// node-placement.spec.ts.
import { describe, expect, it } from 'vitest';
import { copyPoint, newPoint } from '../geo/point.ts';
import { InvariantError } from '../invariant/errors.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { newGraph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import { validateGridAlignment } from './node-placement-orthogonal.ts';

describe('validateGridAlignment', () => {
  it('rejects misaligned free nodes and bad cell sizes (TestValidateGridAlignment)', () => {
    const g = newGraph();
    g.cellSize = 10;
    const aligned = newNode(1, 10, 10);
    aligned.topLeft = newPoint(20, 30);
    addNode(g, aligned);
    const topLeft = aligned.topLeft;

    expect(() => validateGridAlignment(g)).not.toThrow();
    topLeft.x = 21;
    expect(() => validateGridAlignment(g)).toThrow(InvariantError);
    topLeft.x = 20.5;
    expect(() => validateGridAlignment(g)).toThrow(InvariantError);
    // A fixed node is exempt from grid alignment.
    aligned.fixedTopLeft = copyPoint(topLeft);
    expect(() => validateGridAlignment(g)).not.toThrow();

    g.cellSize = 0;
    expect(() => validateGridAlignment(g)).toThrow(InvariantError);
    g.cellSize = 10.5;
    expect(() => validateGridAlignment(g)).toThrow(InvariantError);
  });
});
