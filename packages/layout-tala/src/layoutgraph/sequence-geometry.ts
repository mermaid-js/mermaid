// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/sequence.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/sequence.go (d2 411e9ce52):
// `SyncGeometry`, `SyncGeometryWithWork`, `resizeWithWork`, `arrangeStepsWithWork`,
// `SequenceAdvance` and `SyncSequences`. `StepWedgeWidth` is in shape/fit.ts.
// A transaction syncs every sequence after each operation (#1488); #1467 uses the same
// functions.

import { copyPoint } from '../geo/point.ts';
import { stepWedgeWidth } from '../shape/step.ts';
import type { Graph } from './graph.ts';
import { rdfsWalk } from './graph-walk.ts';
import type { Node } from './node.ts';
import type { Sequence } from './sequence.ts';
import { UNBOUNDED_WORK } from './work.ts';
import type { WorkStepper } from './work.ts';

/** Go's `SequenceAdvance`: from one step's top-left to the next one's. */
export function sequenceAdvance(width: number): number {
  if (width <= 0) return 0;
  return width - stepWedgeWidth(width);
}

/** Go's `(*Sequence).resizeWithWork`: fits the vessel to the steps. */
function resizeSequence(sequence: Sequence, work: WorkStepper): void {
  let width = 0;
  let offset = 0;
  let height = 0;
  for (const node of sequence.nodes) {
    work.step();
    width = Math.max(width, offset + Math.max(0, node.width));
    offset += sequenceAdvance(node.width);
    height = Math.max(height, Math.max(0, node.height));
  }
  sequence.vessel.width = width;
  sequence.vessel.height = height;
}

/** Go's `(*Sequence).arrangeStepsWithWork` (and `ArrangeSteps`): places the steps. */
export function arrangeSequenceSteps(sequence: Sequence, work: WorkStepper): void {
  const vesselTopLeft = sequence.vessel.topLeft;
  if (vesselTopLeft === undefined) return;
  const topLeft = copyPoint(vesselTopLeft);
  for (const node of sequence.nodes) {
    work.step();
    node.topLeft = copyPoint(topLeft);
    topLeft.x += sequenceAdvance(node.width);
  }
}

/**
 * Go's `(*Sequence).SyncGeometryWithWork` (and `SyncGeometry`, with unmetered work): resizes
 * the vessel, then places the steps.
 */
export function syncSequenceGeometry(sequence: Sequence, work: WorkStepper = UNBOUNDED_WORK): void {
  work.step();
  resizeSequence(sequence, work);
  arrangeSequenceSteps(sequence, work);
}

/** Go's `(*Graph).SyncSequences`: syncs every sequence, nested ones first. */
export function syncSequences(graph: Graph): void {
  if (graph.sequences.size === 0) return;
  const sync = (node: Node): void => {
    const sequence = graph.sequences.get(node);
    if (sequence !== undefined) syncSequenceGeometry(sequence);
  };
  for (const node of graph.nodes) rdfsWalk(node, sync);
}
