// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/nodeshape/shape.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/nodeshape/shape.go and table.go
// (d2 411e9ce52): the shape kinds, `New`, `NumColumns` and `SetNumColumns`. The ports and the
// label-position policy of each kind (`policy.go`, `snappoints.go`) come with #1478, and the
// D2 shape geometry (`lib/shape`) with the stages that call it.

import type { Box } from '../geo/box.ts';

/**
 * Go's `kindTypes`: the D2 shape type of each `nodeshape.Kind`, in `iota` order. A kind is its
 * index here.
 */
export const KIND_TYPES = [
  'Square',
  'RealSquare',
  'Parallelogram',
  'Document',
  'Cylinder',
  'Queue',
  'Page',
  'Package',
  'Step',
  'Callout',
  'StoredData',
  'Person',
  'C4Person',
  'Diamond',
  'Oval',
  'Circle',
  'Hexagon',
  'Cloud',
  'Table',
  'Class',
  'Text',
  'Code',
  'Image',
] as const;

/** A D2 shape type that `nodeshape` knows. */
export type ShapeType = (typeof KIND_TYPES)[number];

/** Go's `nodeshape.Kind`: an index into `KIND_TYPES`. */
export type Kind = number;

/** Go's `nodeshape.Square`, the kind of a shape with the empty type. */
export const SQUARE: Kind = 0;
const TABLE: Kind = KIND_TYPES.indexOf('Table');

/** Go's `nodeshape.Shape`: a D2 shape with TALA's kind. `box` is the node that owns it. */
export interface Shape {
  /** The D2 shape type as given: the empty string stays empty and behaves as a square. */
  readonly type: string;
  readonly kind: Kind;
  readonly box: Box;
  /** The number of rows of a table with row ports, and 0 for every other shape. */
  numColumns: number;
}

/**
 * Go's `nodeshape.New`. An empty type gives square behaviour and keeps the empty type. A type
 * that is not empty and not known gives `undefined`, and the caller keeps the shape it had.
 */
export function newShape(typeName: string, box: Box): Shape | undefined {
  let kind = SQUARE;
  if (typeName !== '') {
    kind = (KIND_TYPES as readonly string[]).indexOf(typeName);
    if (kind === -1) return undefined;
  }
  return { type: typeName, kind, box, numColumns: 0 };
}

/** Go's `nodeshape.SetNumColumns`: only a table keeps the number. */
export function setNumColumns(shape: Shape, numColumns: number): void {
  if (shape.kind === TABLE) shape.numColumns = numColumns;
}
