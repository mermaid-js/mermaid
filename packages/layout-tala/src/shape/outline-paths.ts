// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/shape), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/shape (d2 411e9ce52): the outline of each shape kind that has one, as
// drawn by its `<kind>Outline` function into an `svg.SvgPathContext` (`<kind>Path` in Go):
// shape_callout.go, shape_cloud.go, shape_cylinder.go (`cylinderOuterPath`), shape_diamond.go,
// shape_document.go, shape_hexagon.go, shape_package.go, shape_page.go (`pageOuterPath`),
// shape_parallelogram.go, shape_person.go, shape_queue.go (`queueOuterPath`), shape_step.go,
// shape_stored_data.go and shape_c4_person.go (`bodyPath`), with the helpers they call
// (`getTipWidth`, `getTipHeight`, `getArcHeight`, `getArcWidth`, `getTopDimensions`). Only
// the outline's perimeter is kept (svg/path.ts). The second paths (`extraPath`: the cylinder's,
// queue's and page's inner lines, the C4 person's head) are not perimeters and are left out.
//
// Go folds constant expressions at arbitrary precision. Where that differs from dividing the
// two doubles, the folded value is written out: Go's `43.6 / 87.3` is 0.49942726231386025, one
// unit in the last place below JavaScript's quotient. The document's quotients fold to the
// same value as JavaScript's and are written as Go writes them.
// cspell:ignore Coeffs

import type { Point } from '../geo/point.ts';
import {
  absolute,
  closePath,
  curveTo,
  horizontalTo,
  lineTo,
  newSVGPathContext,
  startAt,
  verticalTo,
} from '../svg/path.ts';
import type { SvgPathContext } from '../svg/path.ts';
import { stepWedgeWidth } from './step.ts';

/** A placed box, as d2's `*geo.Box` of a shape. */
export interface OutlineBox {
  readonly topLeft: Point;
  readonly width: number;
  readonly height: number;
}

/** The `pathBuilder` calls of d2's outlines, on one path context. */
interface Pen {
  readonly pc: SvgPathContext;
  abs(x: number, y: number): Point;
  start(p: Point): void;
  l(lower: boolean, x: number, y: number): void;
  c(lower: boolean, ...args: [number, number, number, number, number, number]): void;
  h(lower: boolean, x: number): void;
  v(lower: boolean, y: number): void;
  z(): void;
}

function pen(tl: Point, sx: number, sy: number): Pen {
  const pc = newSVGPathContext(tl, sx, sy);
  return {
    pc,
    abs: (x, y) => absolute(pc, x, y),
    start: (p) => startAt(pc, p),
    l: (lower, x, y) => lineTo(pc, lower, x, y),
    c: (lower, ...args) => curveTo(pc, lower, ...args),
    h: (lower, x) => horizontalTo(pc, lower, x),
    v: (lower, y) => verticalTo(pc, lower, y),
    z: () => closePath(pc),
  };
}

const DEFAULT_TIP_WIDTH = 30;
const DEFAULT_TIP_HEIGHT = 45;
const DEFAULT_ARC_DEPTH = 24;
const PARALLEL_WEDGE_WIDTH = 26;
const STORED_DATA_WEDGE_WIDTH = 15;
const PACKAGE_TOP_MAX_HEIGHT = 55;
const PACKAGE_TOP_MIN_WIDTH = 50;
const PACKAGE_TOP_MAX_WIDTH = 150;
const PACKAGE_HORIZONTAL_SCALAR = 0.5;
const PACKAGE_VERTICAL_SCALAR = 0.2;
const HEAD_RADIUS_FACTOR = 0.22;
const BODY_TOP_FACTOR = 0.8;
const CORNER_RADIUS_FACTOR = 0.175;
/** Go's `43.6 / 87.3`, folded at arbitrary precision. */
const HEXAGON_HALF_Y_FACTOR = 0.49942726231386025;
/** Go's `docPathBottom / docPathHeight` (16.3 / 18.925). */
const DOC_BOTTOM = 0.8612945838837517;
/** Go's `12.8 / docPathHeight`. */
const DOC_12_8 = 0.6763540290620872;
/** Go's `19.8 / docPathHeight`. */
const DOC_19_8 = 1.046235138705416;

function getTipWidth(box: OutlineBox): number {
  return box.width < DEFAULT_TIP_WIDTH * 2 ? box.width / 2.0 : DEFAULT_TIP_WIDTH;
}

function getTipHeight(box: OutlineBox): number {
  return box.height < DEFAULT_TIP_HEIGHT * 2 ? box.height / 2.0 : DEFAULT_TIP_HEIGHT;
}

function getArcHeight(box: OutlineBox): number {
  return box.height < DEFAULT_ARC_DEPTH * 2 ? box.height / 2.0 : DEFAULT_ARC_DEPTH;
}

function getArcWidth(box: OutlineBox): number {
  return box.width < DEFAULT_ARC_DEPTH * 2 ? box.width / 2.0 : DEFAULT_ARC_DEPTH;
}

function getTopDimensions(box: OutlineBox): [number, number] {
  let width = box.width * PACKAGE_HORIZONTAL_SCALAR;
  if (box.width >= 2 * PACKAGE_TOP_MIN_WIDTH) {
    width = Math.min(PACKAGE_TOP_MAX_WIDTH, Math.max(PACKAGE_TOP_MIN_WIDTH, width));
  }
  return [width, Math.min(PACKAGE_TOP_MAX_HEIGHT, box.height * PACKAGE_VERTICAL_SCALAR)];
}

/** Go's `calloutPath`. */
export function calloutPath(box: OutlineBox): SvgPathContext {
  const tipWidth = getTipWidth(box);
  const tipHeight = getTipHeight(box);
  const p = pen(box.topLeft, 1, 1);
  p.start(p.abs(0, 0));
  p.v(true, box.height - tipHeight);
  p.h(true, box.width / 2.0);
  p.v(true, tipHeight);
  p.l(true, tipWidth, -tipHeight);
  p.h(true, box.width / 2.0 - tipWidth);
  p.v(true, -(box.height - tipHeight));
  p.h(true, -box.width);
  p.z();
  return p.pc;
}

/** Go's `cloudPath`. */
export function cloudPath(box: OutlineBox): SvgPathContext {
  const p = pen(box.topLeft, box.width / 834, box.height / 523);
  p.start(p.abs(137.833, 182.833));
  p.c(true, 0, 5.556, -5.556, 11.111, -11.111, 11.111);
  p.c(true, -70.833, 6.944, -126.389, 77.778, -126.389, 163.889);
  p.c(true, 0, 91.667, 62.5, 165.278, 141.667, 165.278);
  p.h(true, 537.5);
  p.c(true, 84.723, 0, 154.167, -79.167, 154.167, -175);
  p.c(true, 0, -91.667, -63.89, -168.056, -144.444, -173.611);
  p.c(true, -5.556, 0, -11.111, -4.167, -12.5, -11.111);
  p.c(true, -18.056, -93.055, -101.39, -162.5, -198.611, -162.5);
  p.c(true, -63.889, 0, -120.834, 29.167, -156.944, 75);
  p.c(true, -4.167, 5.556, -11.111, 6.945, -15.278, 5.556);
  p.c(true, -13.889, -5.556, -29.166, -8.333, -45.833, -8.333);
  p.c(false, 196.167, 71.722, 143.389, 120.333, 137.833, 182.833);
  p.z();
  return p.pc;
}

/** Go's `cylinderOuterPath`. */
export function cylinderOuterPath(box: OutlineBox): SvgPathContext {
  const arcHeight = getArcHeight(box);
  const multiplier = 0.45;
  const { width: w, height: h } = box;
  const p = pen(box.topLeft, 1, 1);
  p.start(p.abs(0, arcHeight));
  p.c(false, 0, 0, w * multiplier, 0, w / 2, 0);
  p.c(false, w - w * multiplier, 0, w, 0, w, arcHeight);
  p.v(true, h - arcHeight * 2);
  p.c(false, w, h, w - w * multiplier, h, w / 2, h);
  p.c(false, w * multiplier, h, 0, h, 0, h - arcHeight);
  p.v(true, -(h - arcHeight * 2));
  p.z();
  return p.pc;
}

/** Go's `diamondPath`. */
export function diamondPath(box: OutlineBox): SvgPathContext {
  const p = pen(box.topLeft, box.width / 77, box.height / 76.9);
  p.start(p.abs(38.5, 76.9));
  p.c(true, -0.3, 0, -0.5, -0.1, -0.7, -0.3);
  p.l(false, 0.3, 39.2);
  p.c(true, -0.4, -0.4, -0.4, -1, 0, -1.4);
  p.l(false, 37.8, 0.3);
  p.c(true, 0.4, -0.4, 1, -0.4, 1.4, 0);
  p.l(true, 37.5, 37.5);
  p.c(true, 0.4, 0.4, 0.4, 1, 0, 1.4);
  p.l(false, 39.2, 76.6);
  p.c(false, 39, 76.8, 38.8, 76.9, 38.5, 76.9);
  p.z();
  return p.pc;
}

/** Go's `documentPath`. */
export function documentPath(box: OutlineBox): SvgPathContext {
  const p = pen(box.topLeft, box.width, box.height);
  p.start(p.abs(0, DOC_BOTTOM));
  p.l(false, 0, 0);
  p.l(false, 1, 0);
  p.l(false, 1, DOC_BOTTOM);
  p.c(false, 5 / 6.0, DOC_12_8, 2 / 3.0, DOC_12_8, 1 / 2.0, DOC_BOTTOM);
  p.c(false, 1 / 3.0, DOC_19_8, 1 / 6.0, DOC_19_8, 0, DOC_BOTTOM);
  p.z();
  return p.pc;
}

/** Go's `hexagonPath`. */
export function hexagonPath(box: OutlineBox): SvgPathContext {
  const p = pen(box.topLeft, box.width, box.height);
  p.start(p.abs(0.25, 0));
  p.l(false, 0, HEXAGON_HALF_Y_FACTOR);
  p.l(false, 0.25, 1);
  p.l(false, 0.75, 1);
  p.l(false, 1, HEXAGON_HALF_Y_FACTOR);
  p.l(false, 0.75, 0);
  p.z();
  return p.pc;
}

/** Go's `packagePath`. */
export function packagePath(box: OutlineBox): SvgPathContext {
  const [topWidth, topHeight] = getTopDimensions(box);
  const p = pen(box.topLeft, 1, 1);
  p.start(p.abs(0, 0));
  p.l(false, topWidth, 0);
  p.l(false, topWidth, topHeight);
  p.l(false, box.width, topHeight);
  p.l(false, box.width, box.height);
  p.l(false, 0, box.height);
  p.z();
  return p.pc;
}

/** Go's `pageOuterPath`. */
export function pageOuterPath(box: OutlineBox): SvgPathContext {
  const { width: w, height: h } = box;
  const p = pen(box.topLeft, 1, 1);
  p.start(p.abs(0.5, 0));
  p.h(false, w - 20.8164);
  p.c(false, w - 19.6456, 0.0, w - 18.521, 0.456297, w - 17.6811, 1.27202);
  p.l(false, w - 1.3647, 17.12);
  p.c(false, w - 0.4923, 17.9674, w, 19.1318, w, 20.348);
  p.v(false, h - 0.5);
  p.c(false, w, h - 0.2239, w - 0.2239, h, w - 0.5, h);
  p.h(false, 0.499999);
  p.c(false, 0.223857, h, 0, h - 0.2239, 0, h - 0.5);
  p.v(false, 0.499999);
  p.c(false, 0, 0.223857, 0.223857, 0, 0.5, 0);
  p.z();
  return p.pc;
}

/** Go's `parallelogramPath`. */
export function parallelogramPath(box: OutlineBox): SvgPathContext {
  let wedgeWidth = PARALLEL_WEDGE_WIDTH;
  if (box.width <= wedgeWidth) wedgeWidth = box.width / 2.0;
  const p = pen(box.topLeft, 1, 1);
  p.start(p.abs(wedgeWidth, 0));
  p.l(false, box.width, 0);
  p.l(false, box.width - wedgeWidth, box.height);
  p.l(false, 0, box.height);
  p.l(false, 0, box.height);
  p.z();
  return p.pc;
}

/** Go's `personPath`. */
export function personPath(box: OutlineBox): SvgPathContext {
  const p = pen(box.topLeft, box.width / 68.3, box.height / 77.4);
  p.start(p.abs(68.3, 77.4));
  p.h(false, 0);
  p.v(true, -1.1);
  p.c(true, 0, -13.2, 7.5, -25.1, 19.3, -30.8);
  p.c(false, 12.8, 40.9, 8.9, 33.4, 8.9, 25.2);
  p.c(false, 8.9, 11.3, 20.2, 0, 34.1, 0);
  p.c(true, 13.9, 0, 25.2, 11.3, 25.2, 25.2);
  p.c(true, 0, 8.2, -3.8, 15.6, -10.4, 20.4);
  p.c(true, 11.8, 5.7, 19.3, 17.6, 19.3, 30.8);
  p.v(true, 1);
  p.h(false, 68.3);
  p.z();
  return p.pc;
}

/** Go's `queueOuterPath`. */
export function queueOuterPath(box: OutlineBox): SvgPathContext {
  const arcWidth = getArcWidth(box);
  const multiplier = 0.45;
  const { width: w, height: h } = box;
  const p = pen(box.topLeft, 1, 1);
  p.start(p.abs(arcWidth, 0));
  p.h(true, w - 2 * arcWidth);
  p.c(false, w, 0, w, h * multiplier, w, h / 2.0);
  p.c(false, w, h - h * multiplier, w, h, w - arcWidth, h);
  p.h(true, -1 * (w - 2 * arcWidth));
  p.c(false, 0, h, 0, h - h * multiplier, 0, h / 2.0);
  p.c(false, 0, h * multiplier, 0, 0, arcWidth, 0);
  p.z();
  return p.pc;
}

/** Go's `stepPath`. */
export function stepPath(box: OutlineBox): SvgPathContext {
  const wedgeWidth = stepWedgeWidth(box.width);
  const p = pen(box.topLeft, 1, 1);
  p.start(p.abs(0, 0));
  p.l(false, box.width - wedgeWidth, 0);
  p.l(false, box.width, box.height / 2);
  p.l(false, box.width - wedgeWidth, box.height);
  p.l(false, 0, box.height);
  p.l(false, wedgeWidth, box.height / 2);
  p.z();
  return p.pc;
}

/** Go's `storedDataPath`. */
export function storedDataPath(box: OutlineBox): SvgPathContext {
  let wedgeWidth = STORED_DATA_WEDGE_WIDTH;
  const multiplier = 0.27;
  if (box.width < wedgeWidth * 2) wedgeWidth = box.width / 2.0;
  const { width: w, height: h } = box;
  const p = pen(box.topLeft, 1, 1);
  p.start(p.abs(wedgeWidth, 0));
  p.h(true, w - wedgeWidth);
  p.c(
    false,
    w - wedgeWidth * multiplier,
    0,
    w - wedgeWidth,
    h * multiplier,
    w - wedgeWidth,
    h / 2.0
  );
  p.c(false, w - wedgeWidth, h - h * multiplier, w - wedgeWidth * multiplier, h, w, h);
  p.h(true, -(w - wedgeWidth));
  p.c(false, wedgeWidth - wedgeWidth * multiplier, h, 0, h - h * multiplier, 0, h / 2.0);
  p.c(false, 0, h * multiplier, wedgeWidth - wedgeWidth * multiplier, 0, wedgeWidth, 0);
  p.z();
  return p.pc;
}

/** Go's `bodyPath` of the C4 person. `k` is Go's `4*(math.Sqrt(2)-1)/3`, evaluated at run time. */
export function c4BodyPath(box: OutlineBox): SvgPathContext {
  const { width, height } = box;
  const p = pen(box.topLeft, 1, 1);
  const headRadius = width * HEAD_RADIUS_FACTOR;
  const headCenterY = headRadius;
  const bodyTop = headCenterY + headRadius * BODY_TOP_FACTOR;
  const bodyWidth = width;
  const bodyHeight = height - bodyTop;
  const r = Math.min(width * CORNER_RADIUS_FACTOR, bodyHeight * 0.25);
  const k = (4 * (Math.sqrt(2) - 1)) / 3;
  p.start(p.abs(0, bodyTop + r));
  p.c(true, 0, -k * r, k * r, -r, r, -r);
  p.h(true, bodyWidth - 2 * r);
  p.c(true, k * r, 0, r, k * r, r, r);
  p.v(true, bodyHeight - 2 * r);
  p.c(true, 0, k * r, -k * r, r, -r, r);
  p.h(true, -(bodyWidth - 2 * r));
  p.c(true, -k * r, 0, -r, -k * r, -r, -r);
  p.z();
  return p.pc;
}
