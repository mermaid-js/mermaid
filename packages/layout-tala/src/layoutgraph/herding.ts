// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/herding.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/herding.go and structure_api.go
// (d2 411e9ce52): `NewHerdAssignment`, `(*HerdAssignment).Copy` and the pair counts. The record
// is in node.ts; `proximity` (#1471) makes and syncs the assignments.

import { Orientation } from '../geo/orientation.ts';
import type { HerdAssignment, Node } from './node.ts';

/** Go's `NewHerdAssignment`: no pairs, Go's zero orientation (`TopLeft`) and value. */
export function newHerdAssignment(): HerdAssignment {
  return {
    oppositeSidePaired: new Set(),
    sameSidePaired: new Set(),
    orientation: Orientation.TopLeft,
    val: 0,
  };
}

/** Go's `(*HerdAssignment).Copy`: the pair sets are copied. */
export function copyHerdAssignment(ha: HerdAssignment): HerdAssignment {
  return {
    oppositeSidePaired: new Set(ha.oppositeSidePaired),
    sameSidePaired: new Set(ha.sameSidePaired),
    orientation: ha.orientation,
    val: ha.val,
  };
}

/** Go's `(*HerdAssignment).SameSidePairCount`. */
export function sameSidePairCount(assignment: HerdAssignment): number {
  return assignment.sameSidePaired.size;
}

/** Go's `(*HerdAssignment).OppositeSidePairCount`. */
export function oppositeSidePairCount(assignment: HerdAssignment): number {
  return assignment.oppositeSidePaired.size;
}

/** Go's `(*HerdAssignment).PairSameSide`. */
export function pairSameSide(assignment: HerdAssignment, node: Node): void {
  assignment.sameSidePaired.add(node);
}

/** Go's `(*HerdAssignment).PairOppositeSide`. */
export function pairOppositeSide(assignment: HerdAssignment, node: Node): void {
  assignment.oppositeSidePaired.add(node);
}
