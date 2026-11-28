// Ported from d2 d2layouts/d2talalayout/internal/nodeshape/table.go (d2 411e9ce52):
// `TableColumnPortValue`. The snap points of every shape (`tableSnapPoints` and the rest of
// `snappoints.go`) come with #1478.

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { truncateDecimals } from '../geo/precision.ts';
import { round } from '../go-math/index.ts';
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
    if (columnIndex !== 0) throw new Error('table column port index out of range');
  } else if (columnIndex < 0 || columnIndex >= numColumns) {
    throw new Error('table column port index out of range');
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
