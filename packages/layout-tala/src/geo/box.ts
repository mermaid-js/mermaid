// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/box.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/box.go (d2 411e9ce52): the box record and `Overlaps`. A layout node embeds a box in
// Go (`geo.Box` inside `layoutgraph.Node`), so a node is a `Box` here, and a shape that keeps a
// pointer to its node's box keeps the node.

import type { Point } from './point.ts';

/** Go's `geo.Box`. `topLeft` is unset until the box is placed. */
export interface Box {
  topLeft: Point | undefined;
  width: number;
  height: number;
}

/** Go's `(Box).Overlaps`: the open boxes intersect. Both boxes are placed. */
export function boxesOverlap(b1: Box, b2: Box): boolean {
  const t1 = b1.topLeft as Point;
  const t2 = b2.topLeft as Point;
  return (
    t1.x < t2.x + b2.width &&
    t1.x + b1.width > t2.x &&
    t1.y < t2.y + b2.height &&
    t1.y + b1.height > t2.y
  );
}
