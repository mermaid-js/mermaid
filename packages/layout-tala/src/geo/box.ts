// Ported from d2 lib/geo/box.go (d2 411e9ce52): the box record. A layout node embeds a box in
// Go (`geo.Box` inside `layoutgraph.Node`), so a node is a `Box` here, and a shape that keeps a
// pointer to its node's box keeps the node.

import type { Point } from './point.ts';

/** Go's `geo.Box`. `topLeft` is unset until the box is placed. */
export interface Box {
  topLeft: Point | undefined;
  width: number;
  height: number;
}
