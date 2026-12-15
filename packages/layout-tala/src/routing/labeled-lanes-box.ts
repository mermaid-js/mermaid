// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/labeled_lanes.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/labeled_lanes.go (d2 411e9ce52):
// `routeLabelBox`, which the shortcut pass (#1477) calls. The rest of labeled_lanes.go is
// adapter-level code that #1480 checks; it imports this.

import type { Box } from '../geo/box.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { edgeLabelTopLeft } from '../layoutgraph/edge-labels.ts';
import type { Label } from '../layoutgraph/label.ts';

/**
 * Go's `routeLabelBox`: the edge label's box. With `includePaint`, the 2px SVG mask on either
 * side, or the larger background of a filled label. The edge has a label at an edge position.
 */
export function routeLabelBox(e: Edge, includePaint: boolean): Box {
  const l = e.label as Label;
  const p = edgeLabelTopLeft(e, l.position, l.width, l.height) as Point;
  let padX = 0;
  let padY = 0;
  if (includePaint) {
    padX = 2;
    if (e.style.fill !== undefined && e.style.fill !== '') {
      padX = 4;
      padY = 3;
    }
  }
  return {
    topLeft: newPoint(p.x - padX, p.y - padY),
    width: l.width + 2 * padX,
    height: l.height + 2 * padY,
  };
}
