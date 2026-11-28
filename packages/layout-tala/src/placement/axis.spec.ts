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
