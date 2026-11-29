// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/sizeless_optimizer.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/sizeless_optimizer.go (d2 411e9ce52):
// the sizeless optimizer's `occupied` map (Go's `map[geo.Point]*layoutgraph.Node`) and its
// change log (`sizelessOccupiedChange`).
// cspell:ignore sizeless Sizeless

import type { Node } from '../layoutgraph/node.ts';
import { pointKey } from './optimizer-unoccupied.ts';

/** Go's `sizelessOccupiedChange`: a key's entry before a pass changed it. */
export interface SizelessOccupiedChange {
  x: number;
  y: number;
  previous: Node | undefined;
  existed: boolean;
}

/**
 * The nodes by the lattice point their top-left is at, with the semantics of Go's map keyed by a
 * `geo.Point`: components compare with `==`, so -0 equals +0, and a key with a NaN component is
 * never found or deleted, and every insertion of one adds an entry.
 */
export class SizelessOccupied {
  private readonly entries = new Map<string, Node>();
  private readonly nanEntries: Node[] = [];

  /** Go's `len(occupied)`. */
  get size(): number {
    return this.entries.size + this.nanEntries.length;
  }

  /** Go's `occupied[key]`. */
  get(x: number, y: number): Node | undefined {
    if (Number.isNaN(x) || Number.isNaN(y)) return undefined;
    return this.entries.get(pointKey(x, y));
  }

  /** Go's `_, exists := occupied[key]`. */
  has(x: number, y: number): boolean {
    if (Number.isNaN(x) || Number.isNaN(y)) return false;
    return this.entries.has(pointKey(x, y));
  }

  /** Go's `occupied[key] = node`. */
  set(x: number, y: number, node: Node): void {
    if (Number.isNaN(x) || Number.isNaN(y)) {
      this.nanEntries.push(node);
      return;
    }
    this.entries.set(pointKey(x, y), node);
  }

  /** Go's `delete(occupied, key)`. */
  delete(x: number, y: number): void {
    if (Number.isNaN(x) || Number.isNaN(y)) return;
    this.entries.delete(pointKey(x, y));
  }

  /** Go's `clear(occupied)`. */
  clear(): void {
    this.entries.clear();
    this.nanEntries.length = 0;
  }

  /** Go's `maps.Copy(occupied, other)`. */
  copyFrom(other: SizelessOccupied): void {
    for (const [key, node] of other.entries) this.entries.set(key, node);
    for (const node of other.nanEntries) this.nanEntries.push(node);
  }
}
