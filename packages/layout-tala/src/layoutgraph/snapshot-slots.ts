// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/snapshot_slots.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/snapshot_slots.go (d2 411e9ce52),
// with `graphGeometrySnapshot`, `pointerSnapshot` and `changedFrom` of transaction.go and
// transaction_snapshot.go.
//
// Go keeps each node's slot as a hint on the node (`snapSlot`) and checks it against the slot;
// the port keeps a map from node to slot, which answers the same.

import type { Point } from '../geo/point.ts';
import type { Node } from './node.ts';

/**
 * Go's `graphGeometrySnapshot`: a node's geometry, with the identity of its top-left point
 * (Go's `pointerSnapshot`) so that a rollback restores the very point object.
 */
export interface GeometrySnapshot {
  readonly topLeft: Point | undefined;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The geometry of `node` now. */
export function snapshotGeometry(node: Node): GeometrySnapshot {
  const topLeft = node.topLeft;
  return {
    topLeft,
    x: topLeft?.x ?? 0,
    y: topLeft?.y ?? 0,
    width: node.width,
    height: node.height,
  };
}

/** Puts `snapshot` back on `node`: the point's values, then the point and the size. */
export function restoreGeometry(node: Node, snapshot: GeometrySnapshot): void {
  const topLeft = snapshot.topLeft;
  if (topLeft !== undefined) {
    topLeft.x = snapshot.x;
    topLeft.y = snapshot.y;
  }
  node.topLeft = topLeft;
  node.width = snapshot.width;
  node.height = snapshot.height;
}

/** Go's `(graphGeometrySnapshot).changedFrom`: `node`'s geometry differs from `original`. */
export function geometryChangedFrom(original: GeometrySnapshot, node: Node): boolean {
  if (node.topLeft === undefined) {
    return (
      original.topLeft !== undefined ||
      node.width !== original.width ||
      node.height !== original.height
    );
  }
  return (
    original.topLeft === undefined ||
    node.topLeft.x !== original.x ||
    node.topLeft.y !== original.y ||
    node.width !== original.width ||
    node.height !== original.height
  );
}

/** Go's `snapshotEntry`. */
export interface SnapshotEntry {
  readonly node: Node;
  readonly geometry: GeometrySnapshot;
}

/** Go's `snapshotSlots`: a state's distinct nodes, in recording order, with their geometry. */
export class SnapshotSlots {
  entries: SnapshotEntry[] = [];
  private index = new Map<Node, number>();

  /** Go's `reset`. */
  reset(): void {
    this.entries = [];
    this.index = new Map();
  }

  /** Go's `size`. */
  size(): number {
    return this.entries.length;
  }

  /** Go's `recordedDuringCapture`: `node` has a slot in this capture. */
  recordedDuringCapture(node: Node): boolean {
    return this.index.has(node);
  }

  /** Go's `add`: records `node` with its geometry now. */
  add(node: Node): void {
    this.index.set(node, this.entries.length);
    this.entries.push({ node, geometry: snapshotGeometry(node) });
  }

  /** Go's `slotOf`: the slot of `node`, or -1. */
  slotOf(node: Node | undefined): number {
    if (node === undefined) return -1;
    return this.index.get(node) ?? -1;
  }

  /** Go's `lookup`: the recorded geometry of `node`. */
  lookup(node: Node): GeometrySnapshot | undefined {
    const slot = this.index.get(node);
    return slot === undefined ? undefined : this.entries[slot]?.geometry;
  }
}
