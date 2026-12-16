// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/port_interior_balance.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/port_interior_balance.go
// (d2 411e9ce52): `hasFixedBalancingPorts` (#1477). It is a file of its own because the balance
// (postprocess-balance.ts) reads it and port-interior-balance.ts runs the balance: one Go file,
// but no import cycle here.

import type { Edge } from '../layoutgraph/edge.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import { SHAPE_TYPES } from '../nodeshape/shape-types.ts';

/** Go's `shape.DIAMOND_TYPE`. */
export const DIAMOND_TYPE = SHAPE_TYPES.Diamond;

/** Go's `hasFixedBalancingPorts`: table columns and diamonds fix their ports. */
export function hasFixedBalancingPorts(edge: Edge): boolean {
  return (
    hasTableColumn(edge) ||
    edge.from.shape.type === DIAMOND_TYPE ||
    edge.to.shape.type === DIAMOND_TYPE
  );
}
