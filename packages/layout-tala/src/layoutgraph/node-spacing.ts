// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/node.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/node.go and layout.go
// (d2 411e9ce52): `(*Node).UpdateSpacing` and `(*Graph).ComputeNodeSpacing`, the room a fixed
// label or icon and a 3D or multiple style keep around a node (margin) or inside it (padding).

import { isOutside } from '../label/geometry.ts';
import { PADDING } from '../label/position.ts';
import type { Position } from '../label/position.ts';
import { MAX_ICON_SIZE } from './geometry-gaps.ts';
import type { Graph } from './graph.ts';
import { hasIconDecoration, outsideIconReserve } from './node-fit.ts';
import type { Node, Spacing } from './node.ts';
import { modifierElementAdjustments } from './nodes-bounds.ts';

/** The side of the margin or padding a label position takes, by Go's position numbers. */
interface SpacingSide {
  spacing: 'margin' | 'padding';
  side: keyof Spacing;
  /** The side takes the width (left and right) rather than the height. */
  horizontal: boolean;
}

function spacingSide(position: Position): SpacingSide | undefined {
  // OUTSIDE_TOP_* (1-3), OUTSIDE_LEFT_* (4-6), OUTSIDE_RIGHT_* (7-9), OUTSIDE_BOTTOM_* (10-12),
  // INSIDE_TOP_* (13-15), INSIDE_MIDDLE_LEFT (16), INSIDE_MIDDLE_RIGHT (18),
  // INSIDE_BOTTOM_* (19-21). INSIDE_MIDDLE_CENTER (17) and the rest take no room.
  if (position >= 1 && position <= 3) return { spacing: 'margin', side: 'top', horizontal: false };
  if (position >= 4 && position <= 6) return { spacing: 'margin', side: 'left', horizontal: true };
  if (position >= 7 && position <= 9) return { spacing: 'margin', side: 'right', horizontal: true };
  if (position >= 10 && position <= 12) {
    return { spacing: 'margin', side: 'bottom', horizontal: false };
  }
  if (position >= 13 && position <= 15) {
    return { spacing: 'padding', side: 'top', horizontal: false };
  }
  if (position === 16) return { spacing: 'padding', side: 'left', horizontal: true };
  if (position === 18) return { spacing: 'padding', side: 'right', horizontal: true };
  if (position >= 19 && position <= 21) {
    return { spacing: 'padding', side: 'bottom', horizontal: false };
  }
  return undefined;
}

/** Go's `(*Node).UpdateSpacing`. */
export function updateSpacing(n: Node): void {
  const label = n.label;
  if (label?.positionFixed === true) {
    const width = label.width + 2 * PADDING;
    const height = label.height + 2 * PADDING;
    const at = spacingSide(label.position);
    if (at !== undefined) n[at.spacing][at.side] = at.horizontal ? width : height;
  }

  const icon = n.icon;
  if (hasIconDecoration(n) && icon?.positionFixed === true) {
    let iconSize = MAX_ICON_SIZE + 2 * PADDING;
    if (isOutside(icon.position)) iconSize = outsideIconReserve(n) + 2 * PADDING;
    const at = spacingSide(icon.position);
    if (at !== undefined) {
      const spacing = n[at.spacing];
      spacing[at.side] = Math.max(spacing[at.side], iconSize);
    }
  }

  const { dx, dy } = modifierElementAdjustments(n);
  if (dx !== 0 || dy !== 0) {
    n.margin.top += dy;
    n.margin.right += dx;
  }
}

/** Go's `(*Graph).ComputeNodeSpacing`: `updateSpacing` for every node. */
export function computeNodeSpacing(g: Graph): void {
  for (const node of g.nodes) updateSpacing(node);
}
