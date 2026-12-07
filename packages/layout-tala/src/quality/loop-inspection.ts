// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/quality/loop_inspection.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/quality/loop_inspection.go (d2 411e9ce52):
// the identities of colliding shapes, routes, labels and icons during a loop trial
// (`LoopInspection`). `InspectLoopClearance` is in loop-inspection-clearance.ts, so that this
// record does not import the inspection that fills it.

import type { Edge } from '../layoutgraph/edge.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import type { Node } from '../layoutgraph/node.ts';

/** Go's `nodeBody`, `nodeText`, … `interiorRoute`: the part of an entity an item is. */
export const NODE_BODY = 0;
export const NODE_TEXT = 1;
export const NODE_ICON = 2;
export const EDGE_ROUTE = 3;
export const EDGE_TEXT = 4;
export const SOURCE_TEXT = 5;
export const TARGET_TEXT = 6;
export const INTERIOR_ROUTE = 7;

/** Go's `inspectionItem`. */
export interface InspectionItem {
  readonly id: EntityId;
  readonly part: number;
}

/** Go's `nodeItem`. */
export function nodeItem(node: Node): InspectionItem {
  return { id: node.id, part: NODE_BODY };
}

/** Go's `routeItem`. */
export function routeItem(edge: Edge): InspectionItem {
  return { id: edge.id, part: EDGE_ROUTE };
}

/** The most pairs a trial keeps before it gives up (Go's 4096). */
const MAX_PAIRS = 4096;

/**
 * Go's `LoopInspection`: multiplicities per obstacle pair. Go's `map[[2]inspectionItem]int64`
 * is keyed here by the pair's text; only membership and counts are read, never the order.
 */
export class LoopInspection {
  readonly pairs = new Map<string, number>();
  loopConflicts = 0;
  incomplete = false;

  /** Go's `add`. Go calls it on a nil inspection, a no-op; the port uses `issues?.add`. */
  add(a: InspectionItem, b: InspectionItem, count: number, concernsLoop: boolean): void {
    if (count === 0 || this.incomplete) return;
    let first = a;
    let second = b;
    const order = compareEntityIds(b.id, a.id);
    if (order < 0 || (order === 0 && b.part < a.part)) {
      first = b;
      second = a;
    }
    const key = `${String(first.id)}:${first.part}|${String(second.id)}:${second.part}`;
    const current = this.pairs.get(key) ?? 0;
    if (current === 0 && this.pairs.size === MAX_PAIRS) {
      this.incomplete = true;
      this.loopConflicts = 0;
      return;
    }
    this.pairs.set(key, current + count);
    if (concernsLoop) this.loopConflicts += count;
  }

  /** Go's `Improves`. */
  improves(before: LoopInspection): boolean {
    return this.loopConflicts < before.loopConflicts && this.preserves(before);
  }

  /** Go's `Preserves`: no contact between two pieces of painted geometry grew. */
  preserves(before: LoopInspection): boolean {
    if (this.incomplete || before.incomplete) return false;
    for (const [pair, count] of this.pairs) {
      if (count > (before.pairs.get(pair) ?? 0)) return false;
    }
    return true;
  }
}
