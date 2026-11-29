// Mermaid's own code, under the MIT License: see the NOTICE file.

// The Mermaid adapter's shape table (spec "Mapping"): the D2 shape type TALA lays a v13 node
// shape out as. Not from TALA.
//
// Every shape flowchart draws (its canonical names, `diagram-flowchart/src/render/shapes.ts`) has
// a row, and so does an image or an icon node; a name without one is a rectangle. The shape
// decides TALA's ports, its label policy and the outline TALA ends routes on. The out pass puts
// each end back on the node's box, and the renderer brings it in to the outline it draws (D785),
// so the shape TALA knows need only be near: a shape D2 does not have is a rectangle. No v13
// shape is mapped to `Step`: TALA joins steps into sequences, which Mermaid's shapes do not mean.

import type { ShapeType } from '../nodeshape/shape.ts';

/** The TALA shape of a node whose shape is not in the table. D2 calls a rectangle `Square`. */
export const FALLBACK_SHAPE: ShapeType = 'Square';

const TALA_SHAPES: Readonly<Record<string, ShapeType>> = {
  // Boxes. A rectangle with lines, a tag or a notch in it is still a rectangle to TALA.
  rect: 'Square',
  rounded: 'Square',
  'fr-rect': 'Square',
  'lin-rect': 'Square',
  'div-rect': 'Square',
  'win-pane': 'Square',
  'tag-rect': 'Square',
  'notch-rect': 'Square',
  'st-rect': 'Square',
  'sl-rect': 'Square',
  'notch-pent': 'Square',
  delay: 'Square',
  'curv-trap': 'Square',
  'trap-b': 'Square',
  'trap-t': 'Square',
  tri: 'Square',
  'flip-tri': 'Square',
  odd: 'Square',
  flag: 'Square',
  hourglass: 'Square',
  bolt: 'Square',
  fork: 'Square',
  anchor: 'Square',
  brace: 'Square',
  'brace-r': 'Square',
  braces: 'Square',
  bucket: 'Square',
  console: 'Square',
  browser: 'Square',
  bang: 'Square',
  collapsedGroup: 'Square',
  img: 'Square',
  // D2's person puts its side ports at the shoulders, where Mermaid's draws the head.
  person: 'Square',
  icon: 'Square',
  // Round shapes.
  stadium: 'Oval',
  ellipse: 'Oval',
  circle: 'Circle',
  'dbl-circ': 'Circle',
  'sm-circ': 'Circle',
  'f-circ': 'Circle',
  'fr-circ': 'Circle',
  'cross-circ': 'Circle',
  // Shapes D2 has.
  diam: 'Diamond',
  choice: 'Diamond',
  hex: 'Hexagon',
  // The long names, which other diagram types may hand their layout.
  diamond: 'Diamond',
  hexagon: 'Hexagon',
  'lean-r': 'Parallelogram',
  'lean-l': 'Parallelogram',
  cyl: 'Cylinder',
  'lin-cyl': 'Cylinder',
  'h-cyl': 'Queue',
  doc: 'Document',
  'lin-doc': 'Document',
  'tag-doc': 'Document',
  docs: 'Document',
  'bow-rect': 'StoredData',
  datastore: 'StoredData',
  folder: 'Package',
  cloud: 'Cloud',
  text: 'Text',
};

/** Whether the table has a row for `shape` (a test checks that every flowchart shape has one). */
export const hasTalaShape = (shape: string): boolean => Object.hasOwn(TALA_SHAPES, shape);

/** The D2 shape type of a `LayoutNode.shape`; a name like `constructor` is not a row. */
export function talaShape(shape: string | undefined): ShapeType {
  return shape !== undefined && hasTalaShape(shape)
    ? (TALA_SHAPES[shape] as ShapeType)
    : FALLBACK_SHAPE;
}
