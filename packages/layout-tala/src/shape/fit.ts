// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/shape), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/shape (d2 411e9ce52): what TALA's container fit asks of a shape.
// `GetBox`, `GetInnerBox`, `GetInsidePlacement`, `GetDimensionsToFit`, `AspectRatio1` and
// `IsRectangular` of shape.go, with each kind's `innerBox`, `insidePlacement` and
// `dimensionsToFit` from its shape_<kind>.go file, `ellipseInnerBox` and `LimitAR`.
// `StepWedgeWidth` and `STEP_WEDGE_WIDTH` are in step.ts. The outlines and perimeters are in
// outline-paths.ts and trace.ts (#1477).
// cspell:ignore Sqrt

import { atan2, cos, pow, round, sin } from '../go-math/index.ts';
import type { Box } from '../geo/box.ts';
import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { STEP_WEDGE_WIDTH } from './step.ts';

/**
 * What the fit geometry reads of a shape: d2's type name (the empty type is a square) and the
 * box it is drawn in. TALA's `nodeshape` shape is one.
 */
export interface FitShape {
  readonly type: string;
  readonly box: Box;
}

/** A placed box: the shape geometry below is only asked of placed nodes. */
export interface ShapeBox {
  topLeft: Point;
  width: number;
  height: number;
}

/** A width and a height. */
export type Size = [number, number];

interface FitKind {
  aspectRatio1?: boolean;
  rectangular?: boolean;
  innerBox?: (box: ShapeBox) => ShapeBox;
  insidePlacement?: (box: ShapeBox, width: number, height: number, px: number, py: number) => Point;
  dimensionsToFit?: (width: number, height: number, px: number, py: number) => Size;
}

const DEFAULT_ARC_DEPTH = 24;
const DEFAULT_TIP_HEIGHT = 45;
const PARALLEL_WEDGE_WIDTH = 26;
const STORED_DATA_WEDGE_WIDTH = 15;
const PAGE_CORNER_WIDTH = 20.8164;
const PAGE_CORNER_HEIGHT = 20.348;
const DOC_PATH_HEIGHT = 18.925;
const DOC_PATH_INNER_BOTTOM = 14;
const PACKAGE_TOP_MAX_HEIGHT = 55;
const PACKAGE_VERTICAL_SCALAR = 0.2;
const PERSON_AR_LIMIT = 1.5;
const PERSON_SHOULDER_WIDTH_FACTOR = 20.2 / 68.3;
const C4_PERSON_AR_LIMIT = 1.5;
const HEAD_RADIUS_FACTOR = 0.22;
const BODY_TOP_FACTOR = 0.8;
const C4_VERTICAL_PADDING = 0.03;
const C4_MINIMUM_HEIGHT_RATIO = 0.95;
const OVAL_AR_LIMIT = 3;
const CLOUD_WIDE = { x: 0.085, y: 0.409, width: 0.819, height: 0.548 };
const CLOUD_TALL = { x: 0.228, y: 0.179, width: 0.549, height: 0.82 };
const CLOUD_SQUARE = { x: 0.167, y: 0.335, width: 0.663, height: 0.663 };
// Go folds these constant expressions at arbitrary precision; written as their rounded values.
/** `(1 + CLOUD_WIDE_INNER_WIDTH/CLOUD_WIDE_INNER_HEIGHT) / 2`. */
const CLOUD_WIDE_ASPECT_BOUNDARY = 1.2472627737226278;
/** `(1 + CLOUD_TALL_INNER_WIDTH/CLOUD_TALL_INNER_HEIGHT) / 2`. */
const CLOUD_TALL_ASPECT_BOUNDARY = 0.8347560975609756;
/** `1 - 2*personShoulderWidthFactor`. */
const PERSON_SHOULDER_REST = 0.4084919472913616;

const at = (x: number, y: number): Point => ({ x, y });
const boxAt = (topLeft: Point, width: number, height: number): ShapeBox => ({
  topLeft,
  width,
  height,
});
const copy = (point: Point): Point => ({ x: point.x, y: point.y });

/** d2's `LimitAR`: keeps the aspect ratio at most `aspectRatio`. */
export function limitAR(width: number, height: number, aspectRatio: number): Size {
  if (width > aspectRatio * height) return [width, round(width / aspectRatio)];
  if (height > aspectRatio * width) return [round(height / aspectRatio), height];
  return [width, height];
}

function circleInsidePlacement(
  box: ShapeBox,
  _w: number,
  _h: number,
  px: number,
  py: number
): Point {
  const r = box.width / 2;
  const halfLength = (r * Math.SQRT2) / 2;
  return at(
    box.topLeft.x + Math.ceil(r - halfLength + px / 2),
    box.topLeft.y + Math.ceil(r - halfLength + py / 2)
  );
}

function ovalInsidePlacement(box: ShapeBox, _w: number, _h: number, px: number, py: number): Point {
  const rx = box.width / 2;
  const ry = box.height / 2;
  const theta = Math.fround(atan2(ry, rx));
  const s = sin(theta);
  const c = cos(theta);
  const r = (rx * ry) / Math.sqrt(pow(rx * s, 2) + pow(ry * c, 2));
  return at(
    box.topLeft.x + Math.ceil(rx - c * (r - px / 2)),
    box.topLeft.y + Math.ceil(ry - s * (r - py / 2))
  );
}

function cloudInner(aspectRatio: number): typeof CLOUD_WIDE {
  if (aspectRatio > CLOUD_WIDE_ASPECT_BOUNDARY) return CLOUD_WIDE;
  if (aspectRatio < CLOUD_TALL_ASPECT_BOUNDARY) return CLOUD_TALL;
  return CLOUD_SQUARE;
}

function cloudInsidePlacement(box: ShapeBox, w: number, h: number, px: number, py: number): Point {
  const inner = cloudInner((w + px) / (h + py));
  return at(
    box.topLeft.x + Math.ceil(box.width * inner.x + px / 2),
    box.topLeft.y + Math.ceil(box.height * inner.y + py / 2)
  );
}

function ellipseInnerBox(kind: FitKind): (box: ShapeBox) => ShapeBox {
  return (box) => {
    const inside = insidePlacementOf(kind, box, box.width, box.height, 0, 0);
    const width = box.width - 2 * (inside.x - box.topLeft.x);
    const height = box.height - 2 * (inside.y - box.topLeft.y);
    return boxAt(inside, width, height);
  };
}

function packageTopHeight(box: ShapeBox): number {
  return Math.min(PACKAGE_TOP_MAX_HEIGHT, box.height * PACKAGE_VERTICAL_SCALAR);
}

function c4PersonInnerBox(box: ShapeBox): ShapeBox {
  const headRadius = box.width * HEAD_RADIUS_FACTOR;
  const bodyTop = headRadius + headRadius * BODY_TOP_FACTOR;
  const horizontalPadding = box.width * 0.05;
  const verticalPadding = box.height * C4_VERTICAL_PADDING;
  const tl = copy(box.topLeft);
  tl.x += horizontalPadding;
  tl.y += bodyTop + verticalPadding;
  return boxAt(tl, box.width - horizontalPadding * 2, box.height - bodyTop - verticalPadding * 2);
}

function c4PersonDimensionsToFit(width: number, height: number, px: number, py: number): Size {
  const contentHeight = height + py;
  const totalWidth = (width + px) / 0.9;
  const headRadius = totalWidth * HEAD_RADIUS_FACTOR;
  const bodyTop = headRadius + headRadius * BODY_TOP_FACTOR;
  let totalHeight = contentHeight + bodyTop + totalWidth * 0.06;
  const minHeight = totalWidth * C4_MINIMUM_HEIGHT_RATIO;
  if (totalHeight < minHeight) totalHeight = minHeight;
  const [w, h] = limitAR(totalWidth, totalHeight, C4_PERSON_AR_LIMIT);
  return [Math.ceil(w), Math.ceil(h)];
}

function ovalDimensionsToFit(width: number, height: number, px: number, py: number): Size {
  const theta = Math.fround(atan2(height, width));
  const paddedWidth = width + px * cos(theta);
  const paddedHeight = height + py * sin(theta);
  return limitAR(
    Math.ceil(Math.SQRT2 * paddedWidth),
    Math.ceil(Math.SQRT2 * paddedHeight),
    OVAL_AR_LIMIT
  );
}

function personDimensionsToFit(width: number, height: number, px: number, py: number): Size {
  let totalWidth = width + px;
  const shoulderWidth = (totalWidth * PERSON_SHOULDER_WIDTH_FACTOR) / PERSON_SHOULDER_REST;
  totalWidth += 2 * shoulderWidth;
  const [w, h] = limitAR(totalWidth, height + py, PERSON_AR_LIMIT);
  return [Math.ceil(w), Math.ceil(h)];
}

function pageDimensionsToFit(width: number, height: number, px: number, py: number): Size {
  let totalWidth = width + px;
  let totalHeight = height + py;
  if (totalHeight < 3 * PAGE_CORNER_HEIGHT) totalWidth += PAGE_CORNER_WIDTH;
  totalWidth = Math.max(totalWidth, 2 * PAGE_CORNER_WIDTH);
  totalHeight = Math.max(totalHeight, PAGE_CORNER_HEIGHT);
  return [Math.ceil(totalWidth), Math.ceil(totalHeight)];
}

function calloutDimensionsToFit(width: number, height: number, px: number, py: number): Size {
  let baseHeight = height + py;
  if (baseHeight < DEFAULT_TIP_HEIGHT) baseHeight *= 2;
  else baseHeight += DEFAULT_TIP_HEIGHT;
  return [Math.ceil(width + px), Math.ceil(baseHeight)];
}

function packageDimensionsToFit(width: number, height: number, px: number, py: number): Size {
  const innerHeight = height + py;
  const topHeight = (innerHeight * PACKAGE_VERTICAL_SCALAR) / (1 - PACKAGE_VERTICAL_SCALAR);
  return [
    Math.ceil(width + px),
    Math.ceil(innerHeight + Math.min(topHeight, PACKAGE_TOP_MAX_HEIGHT)),
  ];
}

function cloudDimensionsToFit(width: number, height: number, px: number, py: number): Size {
  const w = width + px;
  const h = height + py;
  const inner = cloudInner(w / h);
  return [Math.ceil(w / inner.width), Math.ceil(h / inner.height)];
}

/** A box `wedge` narrower on each side. */
function narrowed(wedge: number): (box: ShapeBox) => ShapeBox {
  return (box) => {
    const tl = copy(box.topLeft);
    tl.x += wedge;
    return boxAt(tl, box.width - 2 * wedge, box.height);
  };
}

/** Content plus padding plus a fixed extra width. */
function widened(extra: number): (width: number, height: number, px: number, py: number) => Size {
  return (width, height, px, py) => [Math.ceil(width + px + extra), Math.ceil(height + py)];
}

const RECTANGLE: FitKind = { rectangular: true };
const CIRCLE: FitKind = {
  aspectRatio1: true,
  insidePlacement: circleInsidePlacement,
  dimensionsToFit: (width, height, px, py) => {
    const diameter = Math.ceil(Math.SQRT2 * Math.max(width + px, height + py));
    return [diameter, diameter];
  },
};
CIRCLE.innerBox = ellipseInnerBox(CIRCLE);
const OVAL: FitKind = {
  insidePlacement: ovalInsidePlacement,
  dimensionsToFit: ovalDimensionsToFit,
};
OVAL.innerBox = ellipseInnerBox(OVAL);

/** Each shape type's fit geometry, in nodeshape's kind order. */
const KIND_LIST: readonly FitKind[] = [
  RECTANGLE, // Square
  {
    aspectRatio1: true,
    rectangular: true,
    dimensionsToFit: (width, height, px, py) => {
      const side = Math.ceil(Math.max(width + px, height + py));
      return [side, side];
    },
  }, // RealSquare
  { innerBox: narrowed(PARALLEL_WEDGE_WIDTH), dimensionsToFit: widened(PARALLEL_WEDGE_WIDTH * 2) },
  {
    innerBox: (box) =>
      boxAt(copy(box.topLeft), box.width, (box.height * DOC_PATH_INNER_BOTTOM) / DOC_PATH_HEIGHT),
    dimensionsToFit: (width, height, px, py) => [
      Math.ceil(width + px),
      Math.ceil(((height + py) * DOC_PATH_HEIGHT) / DOC_PATH_INNER_BOTTOM),
    ],
  }, // Document
  {
    innerBox: (box) => {
      const arc = box.height < DEFAULT_ARC_DEPTH * 2 ? box.height / 2 : DEFAULT_ARC_DEPTH;
      const tl = copy(box.topLeft);
      tl.y += 2 * arc;
      return boxAt(tl, box.width, box.height - 3 * arc);
    },
    dimensionsToFit: (width, height, px, py) => [
      Math.ceil(width + px),
      Math.ceil(height + py + 3 * DEFAULT_ARC_DEPTH),
    ],
  }, // Cylinder
  {
    innerBox: (box) => {
      const arc = box.width < DEFAULT_ARC_DEPTH * 2 ? box.width / 2 : DEFAULT_ARC_DEPTH;
      const tl = copy(box.topLeft);
      tl.x += arc;
      return boxAt(tl, box.width - 3 * arc, box.height);
    },
    dimensionsToFit: (width, height, px, py) => [
      Math.ceil(3 * DEFAULT_ARC_DEPTH + width + px),
      Math.ceil(height + py),
    ],
  }, // Queue
  {
    innerBox: (box) =>
      boxAt(
        copy(box.topLeft),
        box.height < 3 * PAGE_CORNER_HEIGHT ? box.width - PAGE_CORNER_WIDTH : box.width,
        box.height
      ),
    dimensionsToFit: pageDimensionsToFit,
  }, // Page
  {
    innerBox: (box) => {
      const topHeight = packageTopHeight(box);
      const tl = copy(box.topLeft);
      tl.y += topHeight;
      return boxAt(tl, box.width, box.height - topHeight);
    },
    dimensionsToFit: packageDimensionsToFit,
  }, // Package
  { innerBox: narrowed(STEP_WEDGE_WIDTH), dimensionsToFit: widened(2 * STEP_WEDGE_WIDTH) },
  {
    innerBox: (box) => {
      const tip = box.height < DEFAULT_TIP_HEIGHT * 2 ? box.height / 2 : DEFAULT_TIP_HEIGHT;
      return boxAt(copy(box.topLeft), box.width, box.height - tip);
    },
    dimensionsToFit: calloutDimensionsToFit,
  }, // Callout
  {
    innerBox: narrowed(STORED_DATA_WEDGE_WIDTH),
    dimensionsToFit: widened(2 * STORED_DATA_WEDGE_WIDTH),
  }, // StoredData
  {
    innerBox: (box) => {
      const shoulderWidth = PERSON_SHOULDER_WIDTH_FACTOR * box.width;
      const tl = copy(box.topLeft);
      tl.x += shoulderWidth;
      return boxAt(tl, box.width - shoulderWidth * 2, box.height);
    },
    dimensionsToFit: personDimensionsToFit,
  }, // Person
  { innerBox: c4PersonInnerBox, dimensionsToFit: c4PersonDimensionsToFit },
  {
    innerBox: (box) =>
      boxAt(
        at(box.topLeft.x + box.width / 4, box.topLeft.y + box.height / 4),
        box.width / 2,
        box.height / 2
      ),
    dimensionsToFit: (width, height, px, py) => [
      Math.ceil(2 * (width + px)),
      Math.ceil(2 * (height + py)),
    ],
  }, // Diamond
  OVAL,
  CIRCLE,
  {
    innerBox: (box) =>
      boxAt(
        at(box.topLeft.x + box.width / 6, box.topLeft.y + box.height / 6),
        box.width / 1.5,
        box.height / 1.5
      ),
    dimensionsToFit: (width, height, px, py) => [
      Math.ceil(1.5 * (width + px)),
      Math.ceil(1.5 * (height + py)),
    ],
  }, // Hexagon
  {
    innerBox: (box) => {
      const inside = cloudInsidePlacement(box, box.width, box.height, 0, 0);
      const inner = cloudInner(box.width / box.height);
      return boxAt(inside, box.width * inner.width, box.height * inner.height);
    },
    insidePlacement: cloudInsidePlacement,
    dimensionsToFit: cloudDimensionsToFit,
  }, // Cloud
  RECTANGLE, // Table
  RECTANGLE, // Class
  RECTANGLE, // Text
  RECTANGLE, // Code
  RECTANGLE, // Image
];

const TYPES = [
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
];

const KINDS = new Map(TYPES.map((type, i) => [type, KIND_LIST[i] as FitKind]));

function kindOf(shape: FitShape): FitKind {
  return KINDS.get(shape.type) ?? RECTANGLE;
}

function placedBox(box: Box): ShapeBox {
  const topLeft = box.topLeft;
  if (topLeft === undefined) throw new GoPanic('TALA shape geometry needs a placed box');
  return { topLeft, width: box.width, height: box.height };
}

function insidePlacementOf(
  kind: FitKind,
  box: ShapeBox,
  width: number,
  height: number,
  px: number,
  py: number
): Point {
  if (kind.insidePlacement !== undefined) return kind.insidePlacement(box, width, height, px, py);
  const innerTL = (kind.innerBox?.(box) ?? box).topLeft;
  return at(innerTL.x + px / 2, innerTL.y + py / 2);
}

/** d2's `(*shape).AspectRatio1`: the shape keeps width and height equal. */
export function aspectRatio1(shape: FitShape): boolean {
  return kindOf(shape).aspectRatio1 === true;
}

/** d2's `(*shape).IsRectangular`. */
export function isRectangular(shape: FitShape): boolean {
  return kindOf(shape).rectangular === true;
}

/** d2's `(*shape).GetBox`: the node's own box, placed. */
export function getBox(shape: FitShape): ShapeBox {
  return placedBox(shape.box);
}

/** d2's `(*shape).GetInnerBox`: the part of the box that holds content. */
export function getInnerBox(shape: FitShape): ShapeBox {
  const box = placedBox(shape.box);
  return kindOf(shape).innerBox?.(box) ?? box;
}

/** d2's `(*shape).GetInsidePlacement`: where content of this size and padding starts. */
export function getInsidePlacement(
  shape: FitShape,
  width: number,
  height: number,
  paddingX: number,
  paddingY: number
): Point {
  return insidePlacementOf(kindOf(shape), placedBox(shape.box), width, height, paddingX, paddingY);
}

/** d2's `(*shape).GetDimensionsToFit`: the least shape size that holds the content. */
export function getDimensionsToFit(
  shape: FitShape,
  width: number,
  height: number,
  paddingX: number,
  paddingY: number
): Size {
  const fit = kindOf(shape).dimensionsToFit;
  if (fit !== undefined) return fit(width, height, paddingX, paddingY);
  return [Math.ceil(width + paddingX), Math.ceil(height + paddingY)];
}
