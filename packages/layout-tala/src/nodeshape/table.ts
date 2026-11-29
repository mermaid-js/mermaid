// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/nodeshape/table.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/nodeshape/table.go (d2 411e9ce52):
// `TableColumnPortValue` and `TablePortIndex` (#1475). The snap points (snappoints.go, and
// `tableSnapPoints` of this file) are in snappoints.ts (#1474).

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { truncateDecimals } from '../geo/precision.ts';
import { round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { KIND_TYPES } from './shape.ts';
import type { Shape } from './shape.ts';

const TABLE = KIND_TYPES.indexOf('Table');

/**
 * Go's `nodeshape.TableColumnPortValue`: the port on the left or right side of a table, at the
 * row of column `columnIndex`; `undefined` for a shape that is not a table or a side that is
 * not left or right. A column index outside the table's rows is a broken invariant and throws,
 * as Go panics.
 */
export function tableColumnPortValue(
  shape: Shape,
  orientation: Orientation,
  columnIndex: number
): Point | undefined {
  if (
    shape.kind !== TABLE ||
    (orientation !== Orientation.Left && orientation !== Orientation.Right)
  ) {
    return undefined;
  }
  const numColumns = shape.numColumns;
  if (numColumns === 0) {
    if (columnIndex !== 0) throw new GoPanic('table column port index out of range');
  } else if (columnIndex < 0 || columnIndex >= numColumns) {
    throw new GoPanic('table column port index out of range');
  }

  let yPercentage = 0.5;
  if (numColumns > 0) {
    const rowHeightPercentage = 1 / (numColumns + 1);
    let percentage = rowHeightPercentage + rowHeightPercentage / 2;
    for (let i = 0; i < columnIndex; i++) percentage += rowHeightPercentage;
    percentage = round(percentage * 10_000) / 10_000;
    yPercentage = truncateDecimals(percentage);
  }
  const xPercentage = orientation === Orientation.Right ? 1 : 0;
  const box = shape.box;
  const topLeft = box.topLeft as Point;
  return {
    x: topLeft.x + round(box.width * xPercentage),
    y: topLeft.y + round(box.height * yPercentage),
  };
}

/**
 * Go's `nodeshape.TablePortIndex` (#1475): the index of a table's row port on the left or right
 * side, `undefined` for another shape or side. A row outside the table throws, as Go panics.
 */
export function tablePortIndex(
  shape: Shape,
  orientation: Orientation,
  columnIndex: number
): number | undefined {
  if (shape.kind !== TABLE) return undefined;
  const numColumns = shape.numColumns === 0 ? 1 : shape.numColumns;
  if (columnIndex < 0 || columnIndex >= numColumns) {
    throw new GoPanic('table column port index out of range');
  }
  if (orientation === Orientation.Left) return 3 + columnIndex;
  if (orientation === Orientation.Right) return 6 + numColumns + columnIndex;
  return undefined;
}
