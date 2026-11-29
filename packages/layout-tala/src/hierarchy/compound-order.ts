// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/compound.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/compound.go (d2 411e9ce52):
// `compoundConnected`, `orderCompoundInterfaces`, `compoundScore`, `compoundSegment` and
// `compoundInterfaceScore`.

import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import { hierarchyLevel } from '../layoutgraph/node-routing.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { WorkGuard } from '../limits/work.ts';
import { sortFunc } from '../xsort/index.ts';
import type { CompoundBlock, CompoundInterface } from './compound.ts';

/** Go's `compoundConnected`: the interfaces join every block into one component. */
export function compoundConnected(
  blocks: readonly CompoundBlock[],
  interfaces: readonly CompoundInterface[]
): boolean {
  const adjacent = new Map<CompoundBlock, CompoundBlock[]>();
  const add = (a: CompoundBlock, b: CompoundBlock): void => {
    const list = adjacent.get(a);
    if (list === undefined) adjacent.set(a, [b]);
    else list.push(b);
  };
  for (const edge of interfaces) {
    add(edge.from, edge.to);
    add(edge.to, edge.from);
  }
  const first = blocks[0] as CompoundBlock;
  const seen = new Set<CompoundBlock>([first]);
  const queue = [first];
  for (const block of queue) {
    for (const next of adjacent.get(block) ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen.size === blocks.length;
}

function topLeftOf(node: Node): Point {
  if (node.topLeft === undefined) throw new GoPanic('TALA compound proxy is not placed');
  return node.topLeft;
}

/** The coordinate a block is ordered by within its rank, and its size along it. */
interface Across {
  get(b: CompoundBlock): number;
  set(b: CompoundBlock, value: number): void;
  size(b: CompoundBlock): number;
}

function across(horizontal: boolean): Across {
  return horizontal
    ? {
        get: (b) => topLeftOf(b.proxy).y,
        set: (b, value) => {
          topLeftOf(b.proxy).y = value;
        },
        size: (b) => b.proxy.height,
      }
    : {
        get: (b) => topLeftOf(b.proxy).x,
        set: (b, value) => {
          topLeftOf(b.proxy).x = value;
        },
        size: (b) => b.proxy.width,
      };
}

/** The blocks of each rank, by their place across the flow. */
function rowsByLevel(
  blocks: readonly CompoundBlock[],
  axis: Across,
  levelCount: number
): Map<number, CompoundBlock[]> {
  const levels = new Map<number, CompoundBlock[]>();
  for (const block of blocks) {
    const level = hierarchyLevel(block.proxy);
    const list = levels.get(level);
    if (list === undefined) levels.set(level, [block]);
    else list.push(block);
  }
  for (let level = 0; level < levelCount; level++) {
    const row = levels.get(level) ?? [];
    sortFunc(row, (a, b) => {
      const ax = axis.get(a);
      const bx = axis.get(b);
      if (ax < bx) return -1;
      return ax > bx ? 1 : 0;
    });
    levels.set(level, row);
  }
  return levels;
}

/**
 * Go's `orderCompoundInterfaces`: refines the centre-based order with the real boundary
 * offsets, by at most two sweeps of adjacent swaps. Blocks keep their rank and size, so an
 * accepted swap makes no overlap.
 */
export function orderCompoundInterfaces(
  blocks: readonly CompoundBlock[],
  interfaces: readonly CompoundInterface[],
  horizontal: boolean,
  guard: WorkGuard
): void {
  const axis = across(horizontal);
  const levelCount = (blocks[0] as CompoundBlock).proxy.hierarchy?.levelCount ?? 0;
  const levels = rowsByLevel(blocks, axis, levelCount);
  const sweep = {
    interfaces,
    horizontal,
    axis,
    guard,
    score: compoundInterfaceScore(interfaces, horizontal, guard),
  };
  for (let pass = 0; pass < 2; pass++) {
    let improved = false;
    for (let level = 0; level < levelCount; level++) {
      const row = levels.get(level) ?? [];
      for (let i = 0; i + 1 < row.length; i++) {
        guard.step();
        if (trySwap(sweep, row, i)) improved = true;
      }
    }
    if (!improved) break;
  }
}

interface Sweep {
  interfaces: readonly CompoundInterface[];
  horizontal: boolean;
  axis: Across;
  guard: WorkGuard;
  score: CompoundScore;
}

/**
 * Swaps blocks `i` and `i + 1` of `row`, the second taking the first's place and the first
 * ending where the second ended; keeps the swap if it makes fewer crossings, or as many and
 * less span.
 */
function trySwap(sweep: Sweep, row: CompoundBlock[], i: number): boolean {
  const { axis } = sweep;
  const a = row[i] as CompoundBlock;
  const b = row[i + 1] as CompoundBlock;
  const oldA = axis.get(a);
  const oldB = axis.get(b);
  axis.set(a, oldB + axis.size(b) - axis.size(a));
  axis.set(b, oldA);
  const candidate = compoundInterfaceScore(sweep.interfaces, sweep.horizontal, sweep.guard);
  const { score } = sweep;
  if (
    candidate.crossings < score.crossings ||
    (candidate.crossings === score.crossings && candidate.span < score.span)
  ) {
    sweep.score = candidate;
    row[i] = b;
    row[i + 1] = a;
    return true;
  }
  axis.set(a, oldA);
  axis.set(b, oldB);
  return false;
}

/** Go's `compoundScore`. */
export interface CompoundScore {
  crossings: number;
  span: number;
}

/** Go's `compoundSegment`. */
interface CompoundSegment {
  a: Point;
  b: Point;
}

/** An interface as a segment between the facing sides of its blocks; and its span across. */
function interfaceSegment(
  edge: CompoundInterface,
  horizontal: boolean
): { segment: CompoundSegment; span: number } {
  const from = edge.from.proxy;
  const to = edge.to.proxy;
  const fromTL = topLeftOf(from);
  const toTL = topLeftOf(to);
  const a = { x: fromTL.x + edge.fromOffset.x, y: fromTL.y + edge.fromOffset.y };
  const b = { x: toTL.x + edge.toOffset.x, y: toTL.y + edge.toOffset.y };
  if (horizontal) {
    if (center(from).x < center(to).x) {
      a.x = fromTL.x + from.width;
      b.x = toTL.x;
    } else {
      a.x = fromTL.x;
      b.x = toTL.x + to.width;
    }
    return { segment: { a, b }, span: Math.abs(a.y - b.y) };
  }
  if (center(from).y < center(to).y) {
    a.y = fromTL.y + from.height;
    b.y = toTL.y;
  } else {
    a.y = fromTL.y;
    b.y = toTL.y + to.height;
  }
  return { segment: { a, b }, span: Math.abs(a.x - b.x) };
}

function orientation(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/** Go's `compoundInterfaceScore`: the proper crossings of the interfaces, and their summed span. */
export function compoundInterfaceScore(
  interfaces: readonly CompoundInterface[],
  horizontal: boolean,
  guard: WorkGuard
): CompoundScore {
  const score: CompoundScore = { crossings: 0, span: 0 };
  const segments: CompoundSegment[] = [];
  for (const edge of interfaces) {
    guard.step();
    const { segment, span } = interfaceSegment(edge, horizontal);
    score.span += span;
    segments.push(segment);
  }
  segments.forEach((s, i) => {
    for (const t of segments.slice(i + 1)) {
      guard.step();
      if (
        orientation(s.a, s.b, t.a) * orientation(s.a, s.b, t.b) < 0 &&
        orientation(t.a, t.b, s.a) * orientation(t.a, t.b, s.b) < 0
      ) {
        score.crossings++;
      }
    }
  });
  return score;
}
