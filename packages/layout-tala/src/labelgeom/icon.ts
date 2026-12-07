// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labelgeom/icon.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labelgeom/icon.go (d2 411e9ce52): `IconSize`,
// with what it calls of d2's d2target/d2target.go: `GetIconSize` and its constants. Only
// labelgeom calls d2target, so the part TALA needs lives here.

import type { Box } from '../geo/box.ts';
import { isOutside } from '../label/geometry.ts';
import { PADDING, positionFromString } from '../label/position.ts';
import type { Position } from '../label/position.ts';

/** d2target's `DEFAULT_ICON_SIZE` and `MAX_ICON_SIZE`. */
const DEFAULT_ICON_SIZE = 32;
const MAX_ICON_SIZE = 64;
const INSIDE_MIDDLE_CENTER = positionFromString('INSIDE_MIDDLE_CENTER');

/**
 * Go's `labelgeom.IconSize`: d2target's `GetIconSize`, the size D2 draws an icon at `position`
 * on `box`, in whole pixels. Go passes the position as its name and d2target reads it back
 * (`label.FromString`), which gives the same position, so the port passes the position.
 * d2target works in Go `int`: each conversion truncates.
 */
export function iconSize(box: Box, position: Position): number {
  const minDimension = Math.trunc(Math.min(box.width, box.height));
  // A tightly sized shape can have no usable interior for an icon.
  if (minDimension <= 0) return 0;
  const halfMinDimension = Math.trunc(Math.ceil(0.5 * minDimension));
  let size =
    position === INSIDE_MIDDLE_CENTER
      ? halfMinDimension
      : Math.min(minDimension, Math.max(DEFAULT_ICON_SIZE, halfMinDimension));
  size = Math.min(size, MAX_ICON_SIZE);
  if (!isOutside(position)) {
    size = Math.min(
      size,
      Math.min(
        Math.max(Math.trunc(box.width) - 2 * PADDING, 0),
        Math.max(Math.trunc(box.height) - 2 * PADDING, 0)
      )
    );
  }
  return size;
}
