// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/nudge_channels.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/nudge_channels.go (d2 411e9ce52):
// `solveChannelGap`, `channelGap`, `applyChannelProblem` (split into its components and the
// search of one), `channelPointProposal` and `channelWireLength`.
//
// A proposal is Go's `map[*geo.Point]*geo.Point`, a `Map` keyed by the point object. Go writes
// the accepted proposal back in map order; each write sets one point of its own, so the order
// cannot change the result, and the port writes in insertion order.

import { hypot } from '../go-math/hypot.ts';
import type { Point } from '../geo/point.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { CHANNEL_EPSILON, channelRoot } from './nudge-channels.ts';
import type { ChannelArc, ChannelGroup, ChannelProblem } from './nudge-channels-problem.ts';
import { channelProposalSafe } from './nudge-channels-safety.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';

/** Go's proposal: the new value of each moved point, by the point. */
export type ChannelProposal = Map<Point, Point>;

/** The earliest and latest feasible positions for one gap. */
export interface GapSolution {
  readonly earliest: number[];
  readonly latest: number[];
}

/**
 * Go's `solveChannelGap`: the earliest and latest solutions of the difference constraints
 * with every gap at least `gap`, or undefined when there is none. Their midpoint is feasible
 * too, by convexity.
 */
export function solveChannelGap(
  p: ChannelProblem,
  gap: number,
  guard: RouteWorkGuard
): GapSolution | undefined {
  const n = p.groups.length;
  guard.add(n * 2);
  const lo: number[] = [];
  const hi: number[] = [];
  for (const group of p.groups) {
    let low = group.lower + gap;
    let high = group.upper - gap;
    if (group.nodeClearance !== undefined) {
      low = Math.max(low, group.nodeClearance.start);
      high = Math.min(high, group.nodeClearance.end);
    }
    lo.push(low);
    hi.push(high);
  }
  for (const arc of p.arcs) {
    guard.step();
    const separation = arc.separate ? gap : 0.0;
    lo[arc.to] = Math.max(lo[arc.to] as number, (lo[arc.from] as number) + separation);
  }
  for (let index = p.arcs.length - 1; index >= 0; index--) {
    const arc = p.arcs[index] as ChannelArc;
    guard.step();
    const separation = arc.separate ? gap : 0.0;
    hi[arc.from] = Math.min(hi[arc.from] as number, (hi[arc.to] as number) - separation);
  }
  for (const [i, low] of lo.entries()) if (low > (hi[i] as number)) return undefined;
  return { earliest: lo, latest: hi };
}

/** Go's `channelGap`: the smallest gap of the positions, to the walls and between groups. */
export function channelGap(p: ChannelProblem, positions: readonly number[]): number {
  let gap = Infinity;
  for (const [i, group] of p.groups.entries()) {
    const position = positions[i] as number;
    gap = Math.min(gap, Math.min(position - group.lower, group.upper - position));
  }
  for (const arc of p.arcs) {
    if (arc.separate) {
      gap = Math.min(gap, (positions[arc.to] as number) - (positions[arc.from] as number));
    }
  }
  return gap;
}

/** The problem's connected components, each a problem of its own, in Go's order. */
function componentProblems(p: ChannelProblem): ChannelProblem[] {
  const parent = p.groups.map((_, i) => i);
  for (const arc of p.arcs) parent[channelRoot(parent, arc.to)] = channelRoot(parent, arc.from);
  const components = new Map<number, number[]>();
  for (const [i] of p.groups.entries()) {
    const id = channelRoot(parent, i);
    const members = components.get(id);
    if (members === undefined) components.set(id, [i]);
    else members.push(i);
  }
  const problems: ChannelProblem[] = [];
  for (const members of components.values()) {
    const indices = new Map<number, number>();
    const groups: ChannelGroup[] = [];
    for (const i of members) {
      indices.set(i, groups.length);
      groups.push(p.groups[i] as ChannelGroup);
    }
    const arcs: ChannelArc[] = [];
    for (const arc of p.arcs) {
      const from = indices.get(arc.from);
      if (from !== undefined) {
        arcs.push({ from, to: indices.get(arc.to) as number, separate: arc.separate });
      }
    }
    problems.push({ groups, arcs });
  }
  return problems;
}

/** The largest feasible gap, by 32 bisection steps from the present one. */
function largestGap(local: ChannelProblem, oldGap: number, guard: RouteWorkGuard): number {
  let left = oldGap;
  let right = Infinity;
  for (const group of local.groups) right = Math.min(right, (group.upper - group.lower) / 2);
  for (let iteration = 0; iteration < 32 && right - left > CHANNEL_EPSILON; iteration++) {
    const mid = (left + right) / 2;
    if (solveChannelGap(local, mid, guard) !== undefined) left = mid;
    else right = mid;
  }
  return left;
}

interface Best {
  proposal: ChannelProposal | undefined;
  length: number;
  gap: number;
}

/** One candidate: kept when it is shorter, or as short and at least a unit wider, and safe. */
function consider(
  g: Graph,
  local: ChannelProblem,
  candidate: readonly number[],
  horizontal: boolean,
  best: Best,
  guard: RouteWorkGuard
): void {
  const proposal = channelPointProposal(local, candidate, horizontal, guard);
  if (proposal === undefined) return;
  const length = channelWireLength(g, proposal, guard);
  const actualGap = channelGap(local, candidate);
  // Rounding by a pixel alone is no spacing benefit.
  if (
    length > best.length + CHANNEL_EPSILON ||
    (Math.abs(length - best.length) <= CHANNEL_EPSILON && actualGap < best.gap + 1)
  ) {
    return;
  }
  if (!channelProposalSafe(g, proposal, guard)) return;
  best.proposal = proposal;
  best.length = length;
  best.gap = actualGap;
}

/** The best proposal for one component, or undefined to keep it. */
function bestProposal(
  g: Graph,
  local: ChannelProblem,
  horizontal: boolean,
  guard: RouteWorkGuard
): ChannelProposal | undefined {
  const positions = local.groups.map((group) => group.position);
  const oldGap = Math.max(0, channelGap(local, positions));
  const left = largestGap(local, oldGap, guard);
  const best: Best = {
    proposal: undefined,
    length: channelWireLength(g, undefined, guard),
    gap: oldGap,
  };
  for (const gap of [oldGap, left]) {
    const solution = solveChannelGap(local, gap, guard);
    if (solution === undefined) continue;
    for (const fraction of [0, 1, 0.5]) {
      const candidate = positions.map(
        (_, i) =>
          (solution.earliest[i] as number) * (1 - fraction) +
          (solution.latest[i] as number) * fraction
      );
      consider(g, local, candidate, horizontal, best, guard);
    }
  }
  return best.proposal;
}

/** Go's `applyChannelProblem`: each component moves to its best proposal, if any. */
export function applyChannelProblem(
  g: Graph,
  p: ChannelProblem,
  horizontal: boolean,
  guard: RouteWorkGuard
): boolean {
  let changed = false;
  for (const local of componentProblems(p)) {
    const best = bestProposal(g, local, horizontal, guard);
    if (best === undefined) continue;
    for (const [original, candidate] of best) {
      guard.step();
      original.x = candidate.x;
      original.y = candidate.y;
    }
    changed = true;
  }
  return changed;
}

/**
 * Go's `channelPointProposal`: each group's points at its new position; undefined when two
 * groups want one point in different places.
 */
export function channelPointProposal(
  p: ChannelProblem,
  positions: readonly number[],
  horizontal: boolean,
  guard: RouteWorkGuard
): ChannelProposal | undefined {
  const proposal: ChannelProposal = new Map();
  for (const [i, group] of p.groups.entries()) {
    for (const s of group.segments) {
      for (const point of [s.start, s.end]) {
        guard.step();
        if (!propose(proposal, point, positions[i] as number, horizontal)) return undefined;
      }
    }
  }
  return proposal;
}

/** Adds `point` at `position` to the proposal; false when it holds the point elsewhere. */
function propose(
  proposal: ChannelProposal,
  point: Point,
  position: number,
  horizontal: boolean
): boolean {
  const candidate = { x: point.x, y: point.y };
  if (horizontal) candidate.x = position;
  else candidate.y = position;
  const old = proposal.get(point);
  if (old !== undefined && (old.x !== candidate.x || old.y !== candidate.y)) return false;
  proposal.set(point, candidate);
  return true;
}

/** Go's `channelWireLength`: the routes' length, with the proposal's points. */
export function channelWireLength(
  g: Graph,
  proposal: ReadonlyMap<Point, Point> | undefined,
  guard: RouteWorkGuard
): number {
  let length = 0.0;
  for (const e of g.edges) {
    for (let i = 1; i < e.points.length; i++) {
      guard.step();
      const from = e.points[i - 1] as Point;
      const to = e.points[i] as Point;
      const a = proposal?.get(from) ?? from;
      const b = proposal?.get(to) ?? to;
      length += hypot(b.x - a.x, b.y - a.y);
    }
  }
  return length;
}
