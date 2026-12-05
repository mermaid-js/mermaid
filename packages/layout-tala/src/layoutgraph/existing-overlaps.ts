// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/existing_overlaps.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/existing_overlaps.go
// (d2 411e9ce52).
//
// Go keeps each node's number as a hint on the node (`overlapSlot`); the port keeps a map.

import type { Node } from './node.ts';

/**
 * Go's `existingOverlapSet`: the node pairs that overlapped when a transaction was made, in
 * two symmetric relations, near (padded overlap either way) and exact. Each unordered pair is
 * held once per relation; nodes are numbered in the order they were first added.
 */
export class ExistingOverlapSet {
  nodes: Node[] = [];
  near: number[][] = [];
  exact: number[][] = [];
  /** The nodes with at least one near pair. */
  nearKeys = 0;
  /** Directed near references: twice the near pairs. */
  nearRefs = 0;
  private readonly index = new Map<Node, number>();
  private marks: number[] = [];
  private generation = 0;

  /** Go's `indexOf`: the number of `node`, or -1. */
  indexOf(node: Node | undefined): number {
    if (node === undefined) return -1;
    return this.index.get(node) ?? -1;
  }

  /** Go's `intern`: the number of `node`, which is added when it has none. */
  private intern(node: Node): number {
    const known = this.index.get(node);
    if (known !== undefined) return known;
    const slot = this.nodes.length;
    this.index.set(node, slot);
    this.nodes.push(node);
    this.near.push([]);
    this.exact.push([]);
    return slot;
  }

  /**
   * Go's `addPair`: records `{first, second}` in one relation. `dedupe` is set when the graph's
   * node list repeats a node, the only way the construction sweep meets a pair twice.
   */
  addPair(exact: boolean, first: Node, second: Node, dedupe: boolean): void {
    const i = this.intern(first);
    const j = this.intern(second);
    const relation = exact ? this.exact : this.near;
    const firstRow = relation[i] as number[];
    if (dedupe && firstRow.includes(j)) return;
    if (!exact && (this.near[i] as number[]).length === 0) this.nearKeys++;
    firstRow.push(j);
    if (!exact && (this.near[j] as number[]).length === 0) this.nearKeys++;
    (relation[j] as number[]).push(i);
    if (!exact) this.nearRefs += 2;
  }

  /** Go's `mark`: stamps the neighbours of `i` in one relation; `marked` then tests them. */
  mark(exact: boolean, i: number): number {
    if (this.marks.length < this.nodes.length) {
      this.marks = Array.from({ length: this.nodes.length }, () => 0);
      this.generation = 0;
    }
    this.generation++;
    for (const j of (exact ? this.exact : this.near)[i] ?? []) this.marks[j] = this.generation;
    return this.generation;
  }

  /** Go's `marked`. */
  marked(j: number, stamp: number): boolean {
    return j >= 0 && this.marks[j] === stamp;
  }

  /**
   * Go's `nearExceptionsOf`: a test for "is `other` a near pair of `node`", or `undefined` when
   * `node` has no near pair (every test would say no).
   */
  nearExceptionsOf(node: Node): ((other: Node) => boolean) | undefined {
    const i = this.indexOf(node);
    if (i < 0 || (this.near[i] as number[]).length === 0) return undefined;
    const stamp = this.mark(false, i);
    return (other) => this.marked(this.indexOf(other), stamp);
  }
}
