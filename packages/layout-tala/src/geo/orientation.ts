// Ported from d2 lib/geo/orientation.go (d2 411e9ce52): the orientation values, with Go's
// numbers (TALA's graph JSON writes a tree's orientation as its number).

/** Go's `geo.Orientation`, an `iota` enumeration. */
export const Orientation = {
  TopLeft: 0,
  TopRight: 1,
  BottomLeft: 2,
  BottomRight: 3,
  Top: 4,
  Right: 5,
  Bottom: 6,
  Left: 7,
  NONE: 8,
} as const;

export type Orientation = (typeof Orientation)[keyof typeof Orientation];
