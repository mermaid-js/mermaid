// Mermaid's own code, under the MIT License: see the NOTICE file.

// lib/geo/orientation.go (d2 411e9ce52): the predicates and the opposite.
import { describe, expect, it } from 'vitest';
import { getOpposite, isDiagonal, isHorizontal, isVertical } from './orientation-methods.ts';
import { Orientation } from './orientation.ts';

const ALL = Object.values(Orientation);

describe('orientation methods', () => {
  it('classifies each orientation once', () => {
    for (const o of ALL) {
      const kinds = [isDiagonal(o), isHorizontal(o), isVertical(o)].filter(Boolean).length;
      expect(kinds).toBe(o === Orientation.NONE ? 0 : 1);
    }
    expect(isDiagonal(Orientation.TopLeft)).toBe(true);
    expect(isHorizontal(Orientation.Left)).toBe(true);
    expect(isVertical(Orientation.Bottom)).toBe(true);
  });

  it('has opposites that undo themselves', () => {
    for (const o of ALL) expect(getOpposite(getOpposite(o))).toBe(o);
    expect(getOpposite(Orientation.TopLeft)).toBe(Orientation.BottomRight);
    expect(getOpposite(Orientation.TopRight)).toBe(Orientation.BottomLeft);
    expect(getOpposite(Orientation.Top)).toBe(Orientation.Bottom);
    expect(getOpposite(Orientation.Left)).toBe(Orientation.Right);
    expect(getOpposite(Orientation.NONE)).toBe(Orientation.NONE);
  });
});
