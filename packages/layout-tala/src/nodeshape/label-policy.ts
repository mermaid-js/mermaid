// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/nodeshape), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/nodeshape (d2 411e9ce52): the label half of
// policy.go (the label positions of each preference tier, by kind), `LabelTier`, `LabelSet`
// and its `Has`, and `(*Shape).LabelPositionPreferences` and `Kind.String` of shape.go. The
// port half is ports.ts (#1474). Go keeps a set of positions as the bits of a `uint64`;
// JavaScript's bit operators stop at 32 bits, so a set is a `ReadonlySet` of positions here.

import { positionFromString } from '../label/position.ts';
import type { Position } from '../label/position.ts';
import { KIND_TYPES } from './shape.ts';
import type { Kind, Shape, ShapeType } from './shape.ts';

/** Go's `nodeshape.LabelTier`: `Good` 0, `OK` 1, `Unideal` 2, `Bad` 3. */
export type LabelTier = 0 | 1 | 2 | 3;
export const GOOD: LabelTier = 0;
export const OK: LabelTier = 1;
export const UNIDEAL: LabelTier = 2;
export const BAD: LabelTier = 3;

/** Go's `nodeshape.LabelSet`: a set of label positions. */
export type LabelSet = ReadonlySet<Position>;

type Tiers = readonly [LabelSet, LabelSet, LabelSet, LabelSet];

/** A set of the named positions; `OUT_` and `IN_` abbreviate Go's `out` and `in` constants. */
function set(...names: string[]): LabelSet {
  const positions = new Set<Position>();
  for (const name of names) {
    for (const expanded of expand(name)) positions.add(positionFromString(expanded));
  }
  return positions;
}

const IN_CORNERS = [
  'INSIDE_TOP_LEFT',
  'INSIDE_TOP_RIGHT',
  'INSIDE_BOTTOM_LEFT',
  'INSIDE_BOTTOM_RIGHT',
];
const OUT_CORNERS = [
  'OUTSIDE_TOP_LEFT',
  'OUTSIDE_TOP_RIGHT',
  'OUTSIDE_LEFT_TOP',
  'OUTSIDE_RIGHT_TOP',
  'OUTSIDE_BOTTOM_LEFT',
  'OUTSIDE_BOTTOM_RIGHT',
  'OUTSIDE_LEFT_BOTTOM',
  'OUTSIDE_RIGHT_BOTTOM',
];

/** Go's `inCorners` and `outCorners` stand for their members. */
function expand(name: string): readonly string[] {
  if (name === 'inCorners') return IN_CORNERS;
  if (name === 'outCorners') return OUT_CORNERS;
  return [name];
}

const SQUARE_LABELS = [
  set(
    'OUTSIDE_TOP_CENTER',
    'INSIDE_TOP_CENTER',
    'INSIDE_MIDDLE_CENTER',
    'INSIDE_BOTTOM_CENTER',
    'OUTSIDE_BOTTOM_CENTER',
    'inCorners'
  ),
  set(
    'INSIDE_MIDDLE_LEFT',
    'INSIDE_MIDDLE_RIGHT',
    'OUTSIDE_TOP_LEFT',
    'OUTSIDE_TOP_RIGHT',
    'OUTSIDE_BOTTOM_LEFT',
    'OUTSIDE_BOTTOM_RIGHT'
  ),
  set(
    'OUTSIDE_LEFT_TOP',
    'OUTSIDE_RIGHT_TOP',
    'OUTSIDE_LEFT_MIDDLE',
    'OUTSIDE_RIGHT_MIDDLE',
    'OUTSIDE_LEFT_BOTTOM',
    'OUTSIDE_RIGHT_BOTTOM'
  ),
  set(),
] as const;

/** Of circles and hexagons. */
const ROUND_LABELS = [
  set('OUTSIDE_TOP_CENTER', 'INSIDE_MIDDLE_CENTER', 'OUTSIDE_BOTTOM_CENTER'),
  set('INSIDE_BOTTOM_CENTER', 'INSIDE_TOP_CENTER', 'INSIDE_MIDDLE_LEFT', 'INSIDE_MIDDLE_RIGHT'),
  set('inCorners', 'OUTSIDE_LEFT_MIDDLE', 'OUTSIDE_RIGHT_MIDDLE'),
  set('outCorners'),
] as const;

const OVAL_LABELS = [
  set('OUTSIDE_TOP_CENTER', 'INSIDE_MIDDLE_CENTER', 'OUTSIDE_BOTTOM_CENTER'),
  set('INSIDE_BOTTOM_CENTER', 'INSIDE_TOP_CENTER', 'INSIDE_MIDDLE_LEFT', 'INSIDE_MIDDLE_RIGHT'),
  set('OUTSIDE_LEFT_MIDDLE', 'OUTSIDE_RIGHT_MIDDLE'),
  set('outCorners', 'inCorners'),
] as const;

const PAGE_LABELS = [
  set('INSIDE_MIDDLE_CENTER', 'INSIDE_BOTTOM_CENTER', 'OUTSIDE_BOTTOM_CENTER'),
  set(
    'INSIDE_TOP_LEFT',
    'INSIDE_MIDDLE_LEFT',
    'INSIDE_MIDDLE_RIGHT',
    'INSIDE_BOTTOM_LEFT',
    'INSIDE_BOTTOM_RIGHT',
    'OUTSIDE_TOP_LEFT',
    'OUTSIDE_TOP_CENTER',
    'OUTSIDE_BOTTOM_LEFT',
    'OUTSIDE_BOTTOM_RIGHT'
  ),
  set(
    'OUTSIDE_TOP_RIGHT',
    'INSIDE_TOP_CENTER',
    'OUTSIDE_RIGHT_BOTTOM',
    'OUTSIDE_RIGHT_MIDDLE',
    'OUTSIDE_LEFT_TOP',
    'OUTSIDE_LEFT_MIDDLE',
    'OUTSIDE_LEFT_BOTTOM'
  ),
  set('INSIDE_TOP_RIGHT', 'OUTSIDE_RIGHT_TOP'),
] as const;

const IMAGE_LABELS = [
  set('OUTSIDE_BOTTOM_CENTER', 'OUTSIDE_TOP_CENTER'),
  set('OUTSIDE_LEFT_MIDDLE', 'OUTSIDE_RIGHT_MIDDLE'),
  set('outCorners'),
  set(),
] as const;

const PARALLELOGRAM_LABELS = [
  set(
    'INSIDE_TOP_LEFT',
    'INSIDE_MIDDLE_CENTER',
    'INSIDE_BOTTOM_RIGHT',
    'OUTSIDE_TOP_RIGHT',
    'OUTSIDE_BOTTOM_LEFT'
  ),
  set('OUTSIDE_TOP_CENTER', 'INSIDE_TOP_CENTER', 'INSIDE_BOTTOM_CENTER', 'OUTSIDE_BOTTOM_CENTER'),
  set(
    'OUTSIDE_LEFT_MIDDLE',
    'OUTSIDE_LEFT_BOTTOM',
    'OUTSIDE_RIGHT_TOP',
    'OUTSIDE_RIGHT_MIDDLE',
    'INSIDE_TOP_RIGHT',
    'INSIDE_MIDDLE_LEFT',
    'INSIDE_MIDDLE_RIGHT',
    'INSIDE_BOTTOM_LEFT'
  ),
  set('OUTSIDE_TOP_LEFT', 'OUTSIDE_LEFT_TOP', 'OUTSIDE_RIGHT_BOTTOM', 'OUTSIDE_BOTTOM_RIGHT'),
] as const;

const DOCUMENT_LABELS = [
  set('INSIDE_TOP_LEFT', 'INSIDE_TOP_CENTER', 'INSIDE_TOP_RIGHT', 'INSIDE_MIDDLE_CENTER'),
  set(
    'OUTSIDE_TOP_LEFT',
    'OUTSIDE_TOP_CENTER',
    'OUTSIDE_TOP_RIGHT',
    'INSIDE_MIDDLE_LEFT',
    'INSIDE_MIDDLE_RIGHT'
  ),
  set(
    'OUTSIDE_LEFT_TOP',
    'OUTSIDE_LEFT_MIDDLE',
    'OUTSIDE_LEFT_BOTTOM',
    'OUTSIDE_RIGHT_TOP',
    'OUTSIDE_RIGHT_MIDDLE',
    'OUTSIDE_RIGHT_BOTTOM',
    'INSIDE_BOTTOM_CENTER',
    'INSIDE_BOTTOM_LEFT',
    'INSIDE_BOTTOM_RIGHT'
  ),
  set('OUTSIDE_BOTTOM_LEFT', 'OUTSIDE_BOTTOM_CENTER', 'OUTSIDE_BOTTOM_RIGHT'),
] as const;

const CYLINDER_LABELS = [
  set('OUTSIDE_TOP_CENTER', 'INSIDE_MIDDLE_CENTER', 'OUTSIDE_BOTTOM_CENTER'),
  set(
    'INSIDE_TOP_CENTER',
    'INSIDE_BOTTOM_CENTER',
    'INSIDE_MIDDLE_LEFT',
    'INSIDE_MIDDLE_RIGHT',
    'inCorners',
    'OUTSIDE_TOP_LEFT',
    'OUTSIDE_TOP_RIGHT',
    'OUTSIDE_BOTTOM_LEFT',
    'OUTSIDE_BOTTOM_RIGHT',
    'OUTSIDE_LEFT_MIDDLE',
    'OUTSIDE_RIGHT_MIDDLE'
  ),
  set('OUTSIDE_LEFT_TOP', 'OUTSIDE_RIGHT_TOP', 'OUTSIDE_LEFT_BOTTOM', 'OUTSIDE_RIGHT_BOTTOM'),
  set(),
] as const;

const QUEUE_LABELS = [
  set(
    'OUTSIDE_TOP_CENTER',
    'INSIDE_TOP_CENTER',
    'INSIDE_MIDDLE_CENTER',
    'INSIDE_BOTTOM_CENTER',
    'OUTSIDE_BOTTOM_CENTER'
  ),
  set('INSIDE_TOP_LEFT', 'INSIDE_BOTTOM_LEFT', 'INSIDE_MIDDLE_RIGHT'),
  set(
    'INSIDE_TOP_RIGHT',
    'INSIDE_BOTTOM_RIGHT',
    'OUTSIDE_LEFT_MIDDLE',
    'OUTSIDE_RIGHT_MIDDLE',
    'INSIDE_MIDDLE_LEFT'
  ),
  set('outCorners'),
] as const;

const STORED_DATA_LABELS = [
  set(
    'OUTSIDE_TOP_CENTER',
    'INSIDE_TOP_CENTER',
    'INSIDE_MIDDLE_CENTER',
    'INSIDE_BOTTOM_CENTER',
    'OUTSIDE_BOTTOM_CENTER'
  ),
  set(
    'OUTSIDE_TOP_RIGHT',
    'OUTSIDE_BOTTOM_RIGHT',
    'INSIDE_TOP_RIGHT',
    'INSIDE_BOTTOM_RIGHT',
    'INSIDE_MIDDLE_RIGHT',
    'INSIDE_TOP_LEFT',
    'INSIDE_BOTTOM_LEFT'
  ),
  set('INSIDE_MIDDLE_LEFT', 'OUTSIDE_LEFT_MIDDLE', 'OUTSIDE_TOP_LEFT', 'OUTSIDE_BOTTOM_LEFT'),
  set(
    'OUTSIDE_RIGHT_MIDDLE',
    'OUTSIDE_LEFT_TOP',
    'OUTSIDE_RIGHT_TOP',
    'OUTSIDE_LEFT_BOTTOM',
    'OUTSIDE_RIGHT_BOTTOM'
  ),
] as const;

const PACKAGE_LABELS = [
  set(
    'INSIDE_MIDDLE_CENTER',
    'INSIDE_MIDDLE_LEFT',
    'INSIDE_BOTTOM_LEFT',
    'INSIDE_BOTTOM_CENTER',
    'OUTSIDE_BOTTOM_LEFT',
    'OUTSIDE_BOTTOM_CENTER',
    'INSIDE_TOP_LEFT',
    'INSIDE_TOP_CENTER',
    'INSIDE_TOP_RIGHT'
  ),
  set('OUTSIDE_TOP_LEFT', 'INSIDE_MIDDLE_RIGHT', 'INSIDE_BOTTOM_RIGHT', 'OUTSIDE_BOTTOM_RIGHT'),
  set(
    'OUTSIDE_TOP_CENTER',
    'OUTSIDE_LEFT_MIDDLE',
    'OUTSIDE_RIGHT_MIDDLE',
    'OUTSIDE_LEFT_TOP',
    'OUTSIDE_LEFT_BOTTOM',
    'OUTSIDE_RIGHT_BOTTOM'
  ),
  set('OUTSIDE_TOP_RIGHT', 'OUTSIDE_RIGHT_TOP'),
] as const;

const STEP_LABELS = [
  set('INSIDE_MIDDLE_CENTER'),
  set(
    'INSIDE_TOP_CENTER',
    'INSIDE_TOP_RIGHT',
    'INSIDE_BOTTOM_RIGHT',
    'INSIDE_MIDDLE_LEFT',
    'INSIDE_MIDDLE_RIGHT',
    'INSIDE_BOTTOM_CENTER',
    'OUTSIDE_TOP_LEFT',
    'OUTSIDE_TOP_CENTER',
    'OUTSIDE_BOTTOM_LEFT',
    'OUTSIDE_BOTTOM_CENTER'
  ),
  set(
    'OUTSIDE_RIGHT_MIDDLE',
    'OUTSIDE_LEFT_TOP',
    'OUTSIDE_LEFT_BOTTOM',
    'INSIDE_TOP_LEFT',
    'INSIDE_BOTTOM_LEFT'
  ),
  set(
    'OUTSIDE_TOP_RIGHT',
    'OUTSIDE_LEFT_MIDDLE',
    'OUTSIDE_RIGHT_TOP',
    'OUTSIDE_RIGHT_BOTTOM',
    'OUTSIDE_BOTTOM_RIGHT'
  ),
] as const;

const CALLOUT_LABELS = [
  set(
    'INSIDE_TOP_CENTER',
    'INSIDE_MIDDLE_LEFT',
    'INSIDE_MIDDLE_CENTER',
    'INSIDE_MIDDLE_RIGHT',
    'INSIDE_BOTTOM_CENTER',
    'inCorners'
  ),
  set('OUTSIDE_TOP_LEFT', 'OUTSIDE_TOP_CENTER', 'OUTSIDE_TOP_RIGHT', 'OUTSIDE_BOTTOM_CENTER'),
  set('OUTSIDE_LEFT_TOP', 'OUTSIDE_LEFT_MIDDLE', 'OUTSIDE_RIGHT_TOP', 'OUTSIDE_RIGHT_MIDDLE'),
  set('OUTSIDE_LEFT_BOTTOM', 'OUTSIDE_RIGHT_BOTTOM', 'OUTSIDE_BOTTOM_LEFT', 'OUTSIDE_BOTTOM_RIGHT'),
] as const;

const CLOUD_LABELS = [
  set('INSIDE_MIDDLE_CENTER', 'INSIDE_BOTTOM_CENTER', 'OUTSIDE_BOTTOM_CENTER', 'INSIDE_TOP_CENTER'),
  set(
    'OUTSIDE_TOP_CENTER',
    'OUTSIDE_BOTTOM_LEFT',
    'OUTSIDE_BOTTOM_RIGHT',
    'inCorners',
    'INSIDE_MIDDLE_LEFT',
    'INSIDE_MIDDLE_RIGHT'
  ),
  set('OUTSIDE_LEFT_MIDDLE', 'OUTSIDE_RIGHT_MIDDLE', 'OUTSIDE_LEFT_BOTTOM', 'OUTSIDE_RIGHT_BOTTOM'),
  set('OUTSIDE_TOP_LEFT', 'OUTSIDE_TOP_RIGHT', 'OUTSIDE_LEFT_TOP', 'OUTSIDE_RIGHT_TOP'),
] as const;

const DIAMOND_LABELS = [
  set('INSIDE_MIDDLE_CENTER'),
  set(
    'OUTSIDE_TOP_CENTER',
    'OUTSIDE_BOTTOM_CENTER',
    'INSIDE_MIDDLE_LEFT',
    'INSIDE_MIDDLE_RIGHT',
    'OUTSIDE_LEFT_MIDDLE',
    'OUTSIDE_RIGHT_MIDDLE',
    'INSIDE_BOTTOM_CENTER',
    'INSIDE_TOP_CENTER'
  ),
  set('inCorners'),
  set('outCorners'),
] as const;

const PERSON_LABELS = [
  set('OUTSIDE_BOTTOM_CENTER'),
  set('OUTSIDE_TOP_CENTER', 'OUTSIDE_BOTTOM_LEFT', 'OUTSIDE_BOTTOM_RIGHT'),
  set(
    'INSIDE_TOP_CENTER',
    'INSIDE_MIDDLE_CENTER',
    'INSIDE_BOTTOM_CENTER',
    'INSIDE_BOTTOM_LEFT',
    'INSIDE_BOTTOM_RIGHT',
    'OUTSIDE_LEFT_MIDDLE',
    'OUTSIDE_LEFT_BOTTOM',
    'OUTSIDE_RIGHT_MIDDLE',
    'OUTSIDE_RIGHT_BOTTOM'
  ),
  set(
    'INSIDE_TOP_LEFT',
    'INSIDE_TOP_RIGHT',
    'INSIDE_MIDDLE_LEFT',
    'INSIDE_MIDDLE_RIGHT',
    'OUTSIDE_RIGHT_TOP',
    'OUTSIDE_LEFT_TOP',
    'OUTSIDE_TOP_LEFT',
    'OUTSIDE_TOP_RIGHT'
  ),
] as const;

const C4_PERSON_LABELS = [
  set('INSIDE_MIDDLE_CENTER'),
  set('INSIDE_TOP_CENTER', 'INSIDE_BOTTOM_CENTER'),
  set('inCorners', 'INSIDE_MIDDLE_LEFT', 'INSIDE_MIDDLE_RIGHT'),
  set(
    'OUTSIDE_TOP_CENTER',
    'OUTSIDE_BOTTOM_CENTER',
    'outCorners',
    'OUTSIDE_LEFT_MIDDLE',
    'OUTSIDE_RIGHT_MIDDLE'
  ),
] as const;

/** The label tiers of each kind, Go's `policies[kind].labels`. */
const LABELS: Readonly<Record<ShapeType, Tiers>> = {
  Square: SQUARE_LABELS,
  RealSquare: SQUARE_LABELS,
  Class: SQUARE_LABELS,
  Text: SQUARE_LABELS,
  Code: SQUARE_LABELS,
  Table: SQUARE_LABELS,
  Circle: ROUND_LABELS,
  Hexagon: ROUND_LABELS,
  Oval: OVAL_LABELS,
  Page: PAGE_LABELS,
  Image: IMAGE_LABELS,
  Parallelogram: PARALLELOGRAM_LABELS,
  Document: DOCUMENT_LABELS,
  Cylinder: CYLINDER_LABELS,
  Queue: QUEUE_LABELS,
  StoredData: STORED_DATA_LABELS,
  Package: PACKAGE_LABELS,
  Step: STEP_LABELS,
  Callout: CALLOUT_LABELS,
  Cloud: CLOUD_LABELS,
  Diamond: DIAMOND_LABELS,
  Person: PERSON_LABELS,
  C4Person: C4_PERSON_LABELS,
};

/** Go's `(*Shape).LabelPositionPreferences`: the label positions of one preference tier. */
export function shapeLabelPositionPreferences(shape: Shape, tier: LabelTier): LabelSet {
  return LABELS[KIND_TYPES[shape.kind] as ShapeType][tier];
}

/** Go's `Kind.String`: the D2 shape type of the kind; the empty string for an unknown kind. */
export function kindString(kind: Kind): string {
  return KIND_TYPES[kind] ?? '';
}
