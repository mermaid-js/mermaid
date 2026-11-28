// Ported from d2 d2layouts/d2talalayout/internal/placement/layout_invariants_test.go (d2
// 411e9ce52): TestValidatePlacedNodes. Its TestValidateGridAlignment is in
// node-placement-orthogonal.spec.ts.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { InvariantError } from '../invariant/errors.ts';
import { newNode } from '../layoutgraph/node.ts';
import { validatePlacedNodes } from './node-placement.ts';

describe('validatePlacedNodes', () => {
  it('rejects an unplaced node as a bad state (TestValidatePlacedNodes)', () => {
    const root = newNode(1, 100, 100);
    const placed = newNode(2, 10, 10);
    placed.topLeft = newPoint(0, 0);
    const unplaced = newNode(3, 10, 10);
    expect(() => validatePlacedNodes(root, [placed])).not.toThrow();
    expect(() => validatePlacedNodes(root, [placed, unplaced])).toThrow(InvariantError);
  });
});
