// Mermaid's own code, under the MIT License: see the NOTICE file.

// Checks `sameSide` (orientation-sides.ts, from d2 lib/geo/orientation.go, d2 411e9ce52) against
// Go's definition: two orientations share a side when one of the four side lists holds both.
// Go's lib/geo has no test of its own for it.
import { describe, expect, it } from 'vitest';
import { Orientation } from './orientation.ts';
import { sameSide } from './orientation-sides.ts';

describe('sameSide', () => {
  it('pairs a side with its corners and nothing else', () => {
    expect(sameSide(Orientation.Top, Orientation.TopLeft)).toBe(true);
    expect(sameSide(Orientation.TopRight, Orientation.Top)).toBe(true);
    expect(sameSide(Orientation.Left, Orientation.BottomLeft)).toBe(true);
    expect(sameSide(Orientation.TopLeft, Orientation.BottomLeft)).toBe(true);
    expect(sameSide(Orientation.Top, Orientation.Bottom)).toBe(false);
    expect(sameSide(Orientation.Left, Orientation.Right)).toBe(false);
    expect(sameSide(Orientation.TopLeft, Orientation.BottomRight)).toBe(false);
    expect(sameSide(Orientation.Top, Orientation.Left)).toBe(false);
    expect(sameSide(Orientation.NONE, Orientation.NONE)).toBe(false);
  });

  it('is symmetric', () => {
    const all = Object.values(Orientation);
    for (const a of all) for (const b of all) expect(sameSide(a, b)).toBe(sameSide(b, a));
  });
});
