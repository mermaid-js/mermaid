// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/candidate_movement.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/candidate_movement.go (d2 411e9ce52):
// the movement set of one candidate search.
// cspell:ignore unpositioned

import { translate } from '../layoutgraph/node-overlap.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import type { NodePositionSnapshot } from './types.ts';

/**
 * Go's `optimizerCandidateMovement`: the candidate search's rollback snapshot, reused as the
 * nodes a trial moves (the node first, then its descendants). Its caller restores the
 * positions if the search fails.
 */
export class OptimizerCandidateMovement {
  readonly positions: NodePositionSnapshot[];
  readonly descendantWork: number;

  constructor(positions: NodePositionSnapshot[], descendantWork = 0) {
    this.positions = positions;
    this.descendantWork = descendantWork;
  }

  /** Go's `moveAbs`: moves the node to (x, y) and its descendants with it. */
  moveAbs(x: number, y: number, guard: OptimizationWorkGuard): void {
    const node = (this.positions[0] as NodePositionSnapshot).node;
    const topLeft = node.topLeft;
    if (topLeft === undefined) {
      throw new Error(`TALA ${guard.location} cannot move an unpositioned node`);
    }
    if (topLeft.x === x && topLeft.y === y) {
      guard.step();
      return;
    }
    // Go replays the original walk's steps one by one.
    for (let i = 0; i < this.descendantWork; i++) guard.step();
    const descendants = this.positions.slice(1);
    for (const position of descendants) {
      guard.step();
      if (position.node.topLeft === undefined) {
        throw new Error(`TALA ${guard.location} cannot move an unpositioned descendant`);
      }
    }
    const dx = x - topLeft.x;
    const dy = y - topLeft.y;
    translate(node, dx, dy);
    for (const position of descendants) {
      guard.step();
      translate(position.node, dx, dy);
    }
  }
}
