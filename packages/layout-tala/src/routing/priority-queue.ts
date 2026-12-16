// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/priority_queue.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/priority_queue.go (d2 411e9ce52): the
// indexed binary min-heap of route search. Equal priorities pop in insertion order.
//
// Go carves entries from chunks of 256 and keeps the chunks between searches; that saves
// allocations and changes nothing that can be observed, so each entry is its own object here.
// Go's sifts move a hole instead of swapping, with the swap-based heap's comparisons and
// positions, and so does the port: every work charge depends on those positions.

import { bitsLen } from '../go-math/math-bits.ts';
import { RoutingError } from './errors.ts';
import type { OVGNode } from './ovg-node.ts';
import type { WorkBudget } from './work.ts';

/** Go's `priorityQueueEntry`: a queued state. `index` is its heap position, -1 once popped. */
export interface PriorityQueueEntry {
  node: OVGNode;
  priority: number;
  order: number;
  index: number;
  isHorizontal: boolean;
}

/** Go's `priorityQueueItem`: an entry's key beside it, as the heap array holds it. */
export interface PriorityQueueItem {
  priority: number;
  order: number;
  entry: PriorityQueueEntry;
}

/** Go's `priorityQueueItemLess`: by priority, then insertion order. */
function itemLess(a: PriorityQueueItem, b: PriorityQueueItem): boolean {
  if (a.priority !== b.priority) return a.priority < b.priority;
  return a.order < b.order;
}

/** Go's `reservePriorityQueueWork`: the levels of a heap of `upperBound` items, per level. */
export function reservePriorityQueueWork(
  guard: WorkBudget | undefined,
  upperBound: number,
  unitsPerLevel: number
): void {
  guard?.add(bitsLen(upperBound) * unitsPerLevel);
}

/** Go's `priorityQueue`. */
export class PriorityQueue {
  private items: PriorityQueueItem[] = [];
  private nextOrder = 0;

  /** Go's `reset`: empties the queue. Entries handed out before must not be used again. */
  reset(): void {
    this.items = [];
    this.nextOrder = 0;
  }

  /** Go's `release`: what `reset` does; the port keeps no entry storage to clear. */
  release(): void {
    this.reset();
  }

  /** Go's `empty`. */
  empty(): boolean {
    return this.items.length === 0;
  }

  /** The number of queued states (Go's `len(q.items)`). */
  get length(): number {
    return this.items.length;
  }

  /** The heap array's keys and entries, in heap order (for specs, as Go's tests read it). */
  heap(): readonly Readonly<PriorityQueueItem>[] {
    return this.items;
  }

  /** Go's `push`. */
  push(
    priority: number,
    node: OVGNode,
    isHorizontal: boolean,
    guard: WorkBudget | undefined
  ): PriorityQueueEntry {
    reservePriorityQueueWork(guard, this.items.length + 1, 1);
    const entry: PriorityQueueEntry = {
      node,
      priority,
      order: this.nextOrder++,
      index: this.items.length,
      isHorizontal,
    };
    this.items.push({ priority, order: entry.order, entry });
    this.siftUp(this.items.length - 1);
    return entry;
  }

  /** Go's `pop`: the least state. */
  pop(guard: WorkBudget | undefined): PriorityQueueEntry {
    if (this.empty()) throw new RoutingError('cannot dequeue minimum of empty priority queue');
    reservePriorityQueueWork(guard, this.items.length, 2);
    const min = (this.items[0] as PriorityQueueItem).entry;
    const last = this.items.pop() as PriorityQueueItem;
    min.index = -1;
    if (this.items.length > 0) {
      this.items[0] = last;
      last.entry.index = 0;
      this.siftDown(0);
    }
    return min;
  }

  /** Go's `decrease`: lowers a queued entry's priority. */
  decrease(entry: PriorityQueueEntry, priority: number, guard: WorkBudget | undefined): void {
    if (this.empty()) throw new RoutingError('cannot decrease priority in an empty priority queue');
    if (
      entry.index < 0 ||
      entry.index >= this.items.length ||
      this.items[entry.index]?.entry !== entry
    ) {
      throw new RoutingError('cannot decrease priority: entry is not in the priority queue');
    }
    if (priority >= entry.priority) {
      throw new RoutingError(
        `new priority ${String(priority)} is not less than old priority ${String(entry.priority)}`
      );
    }
    reservePriorityQueueWork(guard, entry.index + 1, 1);
    entry.priority = priority;
    (this.items[entry.index] as PriorityQueueItem).priority = priority;
    this.siftUp(entry.index);
  }

  /** Go's `siftUp`: the moving item against each parent. */
  private siftUp(start: number): void {
    let index = start;
    const item = this.items[index] as PriorityQueueItem;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      const above = this.items[parent] as PriorityQueueItem;
      if (!itemLess(item, above)) break;
      this.items[index] = above;
      above.entry.index = index;
      index = parent;
    }
    this.items[index] = item;
    item.entry.index = index;
  }

  /** Go's `siftDown`: the right child against the left, then the smaller against the item. */
  private siftDown(start: number): void {
    let index = start;
    const item = this.items[index] as PriorityQueueItem;
    const n = this.items.length;
    for (;;) {
      const left = index * 2 + 1;
      if (left >= n) break;
      let smallest = left;
      const right = left + 1;
      if (
        right < n &&
        itemLess(this.items[right] as PriorityQueueItem, this.items[left] as PriorityQueueItem)
      ) {
        smallest = right;
      }
      const child = this.items[smallest] as PriorityQueueItem;
      if (!itemLess(child, item)) break;
      this.items[index] = child;
      child.entry.index = index;
      index = smallest;
    }
    this.items[index] = item;
    item.entry.index = index;
  }
}
