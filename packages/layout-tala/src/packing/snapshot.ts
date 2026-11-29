// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/snapshot.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/snapshot.go (d2 411e9ce52):
// `pointerSnapshot`, `snapshotPointer` and `restore`.
//
// Go snapshots four kinds of pointer: `*geo.Point`, `*layoutgraph.Label`, `*string` and `*int`.
// The first two are shared mutable records here, and this snapshot keeps the object and a copy
// of its fields. An edge's `d2Id` and table column indices are plain values here: the copy of
// the edge record keeps them.

/** Go's packing `pointerSnapshot[T]`: the object a field pointed at, and its fields at the time. */
export class PackingPointerSnapshot<T extends object> {
  readonly pointer: T | undefined;
  private readonly saved: T | undefined;

  constructor(pointer: T | undefined) {
    this.pointer = pointer;
    this.saved = pointer === undefined ? undefined : { ...pointer };
  }

  /**
   * Go's `value` field: the fields at the time (#1473 reads a node's saved top-left). Go's zero
   * value for a nil pointer is `undefined` here.
   */
  get value(): Readonly<T> | undefined {
    return this.saved;
  }

  /** Go's `restore`: writes the fields back into the same object and returns it. */
  restore(): T | undefined {
    if (this.pointer === undefined || this.saved === undefined) return undefined;
    Object.assign(this.pointer, this.saved);
    return this.pointer;
  }
}

/** Go's `snapshotPointer`. */
export function packingSnapshotPointer<T extends object>(
  pointer: T | undefined
): PackingPointerSnapshot<T> {
  return new PackingPointerSnapshot(pointer);
}
