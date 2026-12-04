// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labeling/arrowhead.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labeling/arrowhead.go (d2 411e9ce52):
// `PositionedArrowheadLabel` and `PositionArrowheadLabel`.

import type { Point } from '../geo/point.ts';
import { arrowheadLabelTopLeft } from '../layoutgraph/edge-labels.ts';
import type { Edge } from '../layoutgraph/edge.ts';

/** Go's `PositionedArrowheadLabel`: the box reserved beside one end of an edge route. */
export interface PositionedArrowheadLabel {
  topLeft: Point;
  width: number;
  height: number;
  edge: Edge;
  isTarget: boolean;
  text: string;
}

/**
 * Go's `PositionArrowheadLabel`: the renderer's box for one arrowhead label on `route`;
 * `undefined` when that end has none.
 */
export function positionArrowheadLabel(
  edge: Edge | undefined,
  isTarget: boolean,
  route: readonly Point[]
): PositionedArrowheadLabel | undefined {
  if (edge === undefined) return undefined;
  const value = isTarget ? edge.targetArrowheadLabel : edge.sourceArrowheadLabel;
  if (value === undefined) return undefined;
  return {
    topLeft: arrowheadLabelTopLeft(edge, route, isTarget, value),
    width: value.width,
    height: value.height,
    edge,
    isTarget,
    text: value.text,
  };
}
