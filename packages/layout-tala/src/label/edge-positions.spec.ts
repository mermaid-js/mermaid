// Mermaid's own code, under the MIT License: see the NOTICE file.

// d2 lib/label (d2 411e9ce52) has no test of `GetPointOnRoute`; the values are d2's own at
// that commit, run as js/wasm, on a route of three segments with a percentage of 0.37.
import { describe, expect, it } from 'vitest';
import { getPointOnRoute, isOnEdge, mirrored } from './edge-positions.ts';
import { positionFromString, positionString, UNSET } from './position.ts';

const route = [
  { x: 0, y: 0 },
  { x: 37.3, y: 0 },
  { x: 37.3, y: 91.7 },
  { x: -12.1, y: 91.7 },
];

describe('GetPointOnRoute', () => {
  it.each([
    ['INSIDE_MIDDLE_LEFT', 17, -3, 1],
    ['INSIDE_MIDDLE_CENTER', 17, 42, 1],
    ['INSIDE_MIDDLE_RIGHT', 12, 82, 2],
    // Go's offset cases shadow the index they return: it is 0 for them.
    ['OUTSIDE_TOP_LEFT', 44, -3, 0],
    ['OUTSIDE_TOP_CENTER', 44, 42, 0],
    ['OUTSIDE_TOP_RIGHT', 12, 98, 0],
    ['OUTSIDE_BOTTOM_LEFT', -11, -3, 0],
    ['OUTSIDE_BOTTOM_CENTER', -11, 42, 0],
    ['OUTSIDE_BOTTOM_RIGHT', 12, 65, 0],
    ['UNLOCKED_TOP', 44, 19, 0],
    ['UNLOCKED_MIDDLE', 17, 19, 1],
    ['UNLOCKED_BOTTOM', -11, 19, 0],
  ] as const)('places %s as d2 does', (name, x, y, index) => {
    expect(getPointOnRoute(positionFromString(name), route, 3, 0.37, 41.3, 19.9)).toEqual({
      point: { x, y },
      index,
    });
  });

  it('has no point for a position that is not on an edge', () => {
    expect(
      getPointOnRoute(positionFromString('OUTSIDE_LEFT_TOP'), route, 3, 0.37, 41.3, 19.9)
    ).toEqual({ point: undefined, index: -1 });
  });
});

describe('Mirrored and IsOnEdge', () => {
  it('reflects through the centre, both ways, and leaves Unset for the rest', () => {
    const m = (name: string): string => positionString(mirrored(positionFromString(name)));
    expect(m('OUTSIDE_TOP_LEFT')).toBe('OUTSIDE_BOTTOM_RIGHT');
    expect(m('OUTSIDE_BOTTOM_RIGHT')).toBe('OUTSIDE_TOP_LEFT');
    expect(m('UNLOCKED_TOP')).toBe('UNLOCKED_BOTTOM');
    expect(m('UNLOCKED_MIDDLE')).toBe('UNLOCKED_MIDDLE');
    expect(m('BORDER_LEFT_BOTTOM')).toBe('BORDER_RIGHT_TOP');
    expect(mirrored(UNSET)).toBe(UNSET);
  });

  it('puts only the middle positions on the edge', () => {
    const onEdge = new Set([
      'INSIDE_MIDDLE_LEFT',
      'INSIDE_MIDDLE_CENTER',
      'INSIDE_MIDDLE_RIGHT',
      'UNLOCKED_MIDDLE',
    ]);
    for (let p = 0; p <= 36; p++) {
      expect(isOnEdge(p), positionString(p)).toBe(onEdge.has(positionString(p)));
    }
  });
});
