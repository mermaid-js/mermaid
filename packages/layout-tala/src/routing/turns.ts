// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/turns.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/turns.go (d2 411e9ce52).

import type { Point } from '../geo/point.ts';
import type { Node } from '../layoutgraph/node.ts';

/** Go's `idealTurnAxis`: a vertical line at x (`isX`) or a horizontal one at y. */
export interface IdealTurnAxis {
  readonly isX: boolean;
  readonly val: number;
}

/**
 * Go's `idealTurnAxes`: the midlines between two node boxes where a route can turn without
 * going further than it must; none when the boxes overlap on both axes.
 */
export function idealTurnAxes(nodeA: Node, nodeB: Node): IdealTurnAxis[] {
  const a = nodeA.topLeft as Point;
  const b = nodeB.topLeft as Point;
  const x1 = a.x;
  const y1 = a.y;
  const x1b = a.x + nodeA.width;
  const y1b = a.y + nodeA.height;
  const x2 = b.x;
  const y2 = b.y;
  const x2b = b.x + nodeB.width;
  const y2b = b.y + nodeB.height;
  const left = x2b < x1;
  const right = x1b < x2;
  const top = y2b < y1;
  const bottom = y1b < y2;
  const x = (val: number): IdealTurnAxis => ({ isX: true, val });
  const y = (val: number): IdealTurnAxis => ({ isX: false, val });
  if (top && left) return [x((x1 + x2b) / 2), y((y1 + y2b) / 2)];
  if (left && bottom) return [x((x1 + x2b) / 2), y((y2 + y1b) / 2)];
  if (bottom && right) return [x((x2 + x1b) / 2), y((y2 + y1b) / 2)];
  if (right && top) return [x((x2 + x1b) / 2), y((y1 + y2b) / 2)];
  if (left) return [x((x1 + x2b) / 2)];
  if (right) return [x((x2 + x1b) / 2)];
  if (bottom) return [y((y2 + y1b) / 2)];
  if (top) return [y((y1 + y2b) / 2)];
  return [];
}
