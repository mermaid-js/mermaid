// The Mermaid adapter's shape table (spec "Mapping"): the D2 shape type TALA lays a v13 node
// shape out as. Not from TALA. This is the first part of the table; #1480 maps every v13 shape
// and adds the check that edge ends lie on the drawn border where the two outlines differ.

import type { ShapeType } from '../nodeshape/shape.ts';

/** The TALA shape of a node whose shape is not in the table. D2 calls a rectangle `Square`. */
export const FALLBACK_SHAPE: ShapeType = 'Square';

const TALA_SHAPES: Readonly<Record<string, ShapeType>> = {
  rect: 'Square',
  rounded: 'Square',
  stadium: 'Oval',
  circle: 'Circle',
  'dbl-circ': 'Circle',
  'sm-circ': 'Circle',
  diamond: 'Diamond',
  hexagon: 'Hexagon',
  cyl: 'Cylinder',
  doc: 'Document',
  cloud: 'Cloud',
  text: 'Text',
};

/** The D2 shape type of a `LayoutNode.shape`. */
export function talaShape(shape: string | undefined): ShapeType {
  return (shape === undefined ? undefined : TALA_SHAPES[shape]) ?? FALLBACK_SHAPE;
}
