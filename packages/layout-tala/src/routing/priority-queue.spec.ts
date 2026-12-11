// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/priority_queue_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/priority_queue_test.go and
// priority_queue_heap_test.go (d2 411e9ce52). `TestPriorityQueueResetReusesEntries` checks
// Go's entry chunks, which the port does not have (each entry is its own object), and
// `TestPriorityQueueAcrossEntryChunks` keeps its model check without the chunk boundary.
import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/rand.ts';
import { newOVGNode } from './ovg-node.ts';
import { PriorityQueue } from './priority-queue.ts';
import type { PriorityQueueEntry } from './priority-queue.ts';
import type { WorkBudget } from './work.ts';

const node = newOVGNode({ x: 0, y: 0 });

/** Go's `rejectingPriorityQueueWorkBudget`. */
const rejecting: WorkBudget = {
  step: () => {
    throw new Error('reject priority queue work');
  },
  add: () => {
    throw new Error('reject priority queue work');
  },
  remaining: () => 0,
};

describe('priorityQueue', () => {
  it('pops in priority order (TestPriorityQueue)', () => {
    const queue = new PriorityQueue();
    const large = queue.push(3, node, false, undefined);
    const medium = queue.push(2, node, false, undefined);
    const small = queue.push(1, node, false, undefined);
    for (const want of [small, medium, large]) expect(queue.pop(undefined)).toBe(want);
    expect(queue.empty()).toBe(true);
  });

  it('decreases a queued entry and refuses a popped one (TestPriorityQueueDecrease)', () => {
    const queue = new PriorityQueue();
    const entry = queue.push(3, node, false, undefined);
    queue.push(2, node, false, undefined);
    queue.decrease(entry, 1, undefined);
    expect(queue.pop(undefined)).toBe(entry);
    expect(() => queue.decrease(entry, 0, undefined)).toThrow(/entry is not in the priority queue/);
  });

  it('keeps insertion order on a decrease to a tie (TestPriorityQueueDecreasePreservesOrder)', () => {
    const queue = new PriorityQueue();
    const first = queue.push(1, node, false, undefined);
    const second = queue.push(2, node, false, undefined);
    queue.decrease(second, 1, undefined);
    expect(queue.pop(undefined)).toBe(first);
    expect(queue.pop(undefined)).toBe(second);
  });

  describe('a refused charge changes nothing (TestPriorityQueueGuardFailureDoesNotMutate)', () => {
    it('push', () => {
      const queue = new PriorityQueue();
      expect(() => queue.push(1, node, false, rejecting)).toThrow('reject priority queue work');
      expect(queue.length).toBe(0);
      // The order counter did not move either.
      expect(queue.push(1, node, false, undefined).order).toBe(0);
    });

    it('pop', () => {
      const queue = new PriorityQueue();
      const first = queue.push(1, node, false, undefined);
      const second = queue.push(2, node, false, undefined);
      expect(() => queue.pop(rejecting)).toThrow('reject priority queue work');
      expect(queue.heap().map((item) => item.entry)).toStrictEqual([first, second]);
      expect([first.index, second.index]).toStrictEqual([0, 1]);
    });

    it('decrease', () => {
      const queue = new PriorityQueue();
      const entry = queue.push(2, node, false, undefined);
      expect(() => queue.decrease(entry, 1, rejecting)).toThrow('reject priority queue work');
      expect(entry.priority).toBe(2);
      expect(entry.index).toBe(0);
      expect(queue.heap()[0]?.priority).toBe(2);
    });
  });

  it('pops equal priorities in insertion order (TestPriorityQueueEqualPriorityOrder)', () => {
    const queue = new PriorityQueue();
    const want = [true, false, true, false].map((h) => queue.push(1, node, h, undefined));
    for (const entry of want) expect(queue.pop(undefined)).toBe(entry);
  });

  it('matches a model with decreases (TestPriorityQueueAcrossEntryChunks)', () => {
    const queue = new PriorityQueue();
    const model = Array.from({ length: 256 * 2 + 1 }, (_, i) => {
      const priority = (i * 37) % 100;
      return { entry: queue.push(priority, node, i % 2 === 0, undefined), priority, order: i };
    });
    for (let i = 0; i < model.length; i += 17) {
      const m = model[i] as (typeof model)[number];
      m.priority = -(i + 1);
      queue.decrease(m.entry, m.priority, undefined);
    }
    model.sort((a, b) => a.priority - b.priority || a.order - b.order);
    for (const want of model) expect(queue.pop(undefined)).toBe(want.entry);
  });

  it('charges the levels of the heap', () => {
    const queue = new PriorityQueue();
    let used = 0;
    const budget: WorkBudget = {
      step: () => void used++,
      add: (units) => void (used += units),
      remaining: () => Infinity,
    };
    queue.push(1, node, false, budget); // bits.Len(1) = 1
    queue.push(2, node, false, budget); // bits.Len(2) = 2
    queue.push(3, node, false, budget); // bits.Len(3) = 2
    expect(used).toBe(5);
    queue.pop(budget); // bits.Len(3) * 2 = 4
    expect(used).toBe(9);
  });
});

/** The swap-based heap Go's queue replaced: the reference for heap positions. */
class ReferenceHeap {
  readonly items: { priority: number; order: number; index: number }[] = [];

  private less(i: number, j: number): boolean {
    const a = this.items[i] as { priority: number; order: number };
    const b = this.items[j] as { priority: number; order: number };
    if (a.priority !== b.priority) return a.priority < b.priority;
    return a.order < b.order;
  }

  private swap(i: number, j: number): void {
    const a = this.items[i] as { index: number };
    const b = this.items[j] as { index: number };
    [this.items[i], this.items[j]] = [this.items[j] as never, this.items[i] as never];
    a.index = j;
    b.index = i;
  }

  siftUp(start: number): void {
    let index = start;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (!this.less(index, parent)) return;
      this.swap(index, parent);
      index = parent;
    }
  }

  private siftDown(start: number): void {
    let index = start;
    for (;;) {
      const left = index * 2 + 1;
      if (left >= this.items.length) return;
      let smallest = left;
      if (left + 1 < this.items.length && this.less(left + 1, left)) smallest = left + 1;
      if (!this.less(smallest, index)) return;
      this.swap(index, smallest);
      index = smallest;
    }
  }

  push(priority: number, order: number) {
    const entry = { priority, order, index: this.items.length };
    this.items.push(entry);
    this.siftUp(entry.index);
    return entry;
  }

  pop() {
    const min = this.items[0] as { priority: number; order: number; index: number };
    const last = this.items.pop() as { index: number };
    min.index = -1;
    if (this.items.length > 0) {
      this.items[0] = last as never;
      last.index = 0;
      this.siftDown(0);
    }
    return min;
  }
}

describe('priorityQueue heap layout', () => {
  // The heap layout decides the work a decrease charges, so it must be the swap heap's after
  // every operation, with ties, NaN (no strict weak order) and infinities. Go draws from seed
  // 29 of math/rand; so does the port.
  it('matches the swap heap (TestPriorityQueueMatchesSwapHeap)', () => {
    const random = new GoRand(29n);
    const mismatches: string[] = [];
    const priority = (): number => {
      const r = random.intn(20);
      if (r === 0) return NaN;
      if (r === 1) return Infinity;
      if (r === 2) return -Infinity;
      return random.intn(30);
    };
    for (let trial = 0; trial < 300; trial++) {
      const queue = new PriorityQueue();
      const ref = new ReferenceHeap();
      const entries: PriorityQueueEntry[] = [];
      const refs: { priority: number; index: number }[] = [];
      for (let op = 0; op < 400; op++) {
        const r = random.intn(10);
        if (r < 5 || queue.empty()) {
          const p = priority();
          entries.push(queue.push(p, node, false, undefined));
          refs.push(ref.push(p, refs.length));
        } else if (r < 7) {
          const k = random.intn(entries.length);
          const entry = entries[k] as PriorityQueueEntry;
          if (entry.index < 0) continue;
          const p = entry.priority - (1 + random.intn(5));
          if (Number.isNaN(entry.priority) || !(p < entry.priority)) continue;
          queue.decrease(entry, p, undefined);
          const reference = refs[k] as { priority: number; index: number };
          reference.priority = p;
          ref.siftUp(reference.index);
        } else if (queue.pop(undefined).order !== ref.pop().order) {
          mismatches.push(`trial ${trial} op ${op}: popped another order`);
        }
        const heap = queue.heap();
        const same =
          heap.length === ref.items.length &&
          heap.every(
            (item, i) =>
              item.order === ref.items[i]?.order &&
              item.entry.index === i &&
              item.entry.order === item.order &&
              Object.is(item.priority, item.entry.priority)
          );
        if (!same) mismatches.push(`trial ${trial} op ${op}: heap differs from the swap heap`);
      }
    }
    expect(mismatches).toStrictEqual([]);
  });
});
