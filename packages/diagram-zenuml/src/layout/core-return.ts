// Derived from ZenUML Core src/positioning/Anchor2.ts and src/svg/buildStatementGeometry.ts.
// Copyright (c) 2022 Peng Xiao. MIT license, see ../../LICENSE-ZENUML-CORE.
const LIFELINE_WIDTH = 1;
const RETURN_STROKE_OFFSET = 1;

interface Anchor {
  readonly position: number;
  readonly layers: number;
}

/** Core offsets each successive right-wall center by an occurrence side width. */
function centerOfRightWall(anchor: Anchor, side: number): number {
  return anchor.layers <= 1 ? anchor.position : anchor.position + side * (anchor.layers - 1);
}

function rightEdgeOfRightWall(anchor: Anchor, side: number): number {
  return anchor.position + side * anchor.layers;
}

function leftEdgeOfRightWall(anchor: Anchor, side: number): number {
  return anchor.layers === 0 ? anchor.position : centerOfRightWall(anchor, side) - side;
}

export function coreReturnEndpoints(
  from: Anchor,
  to: Anchor,
  side: number
): { readonly fromX: number; readonly toX: number } {
  const isReverse = to.position < from.position;
  return {
    fromX: isReverse
      ? leftEdgeOfRightWall(from, side)
      : rightEdgeOfRightWall(from, side) + RETURN_STROKE_OFFSET,
    toX: isReverse
      ? rightEdgeOfRightWall(to, side) + LIFELINE_WIDTH
      : leftEdgeOfRightWall(to, side),
  };
}
