/**
 * The `grid` router's search (D877, mermaid-js/mermaid-v13#1651): A* over the lattice, from any
 * port of the source to any port of the target. A state is a crossing and the direction the
 * route arrived in, so a turn has a price. The search is v13's own; the terms of its cost are
 * what v12's router (develop a9d92c6abe, `layout-algorithms/grid/routerSearch.ts`, by
 * timmy-wright) compares routes by: length, turns, crossings, and line shared with other routes.
 *
 * It counts each state it expands against a budget (`Budget`), which bounds the work of one
 * search and of one layout. Nothing here reads a clock, so the same graph is searched the same
 * way on every machine.
 */
import type { Rect } from './edges.ts';
import { SHUT, type Lattice } from './lattice.ts';

/** What a route pays for, in px of length. */
export const COST = {
  /** A turn. */
  turn: 30,
  /** A turn less than `STUB` from the port the route left or reaches. */
  stub: 60,
  /** A turn on a line another route runs on. */
  touch: 20,
  /** Crossing another route. */
  cross: 20,
  /** Running along an arc another route runs along: this much, and `sharePx` per px. */
  share: 150,
  sharePx: 3,
  /** Running through an arc of another edge's label. */
  label: 400,
} as const;

/** The least length of a route's first and last run (v12's marker clearance). */
export const STUB = 12;

/** A place a route may start or end: a crossing, and the direction the route runs there. */
export interface Port {
  at: number;
  /** 0 right, 1 down, 2 left, 3 up. */
  dir: number;
  cost: number;
}

export interface Query {
  from: readonly Port[];
  to: readonly Port[];
  /** The target's box, which the search steers by. */
  goal: Rect;
  /** The route ends on the inside of `goal`: any run reaches it straight. */
  inside: boolean;
  /** 1 + the edge's index: the label it may run through. */
  self: number;
  /** Where the route may turn, when not everywhere: inside one of these. */
  turns?: readonly Rect[];
}

/** The work a layout may still do, in expanded states, and the most one search may do. */
export interface Budget {
  total: number;
  readonly search: number;
  /** The states after which a search takes the best route it has found. */
  readonly enough: number;
}

/** Arrays over every state, kept for all the searches of one layout. */
export interface Workspace {
  cost: Float64Array;
  parent: Int32Array;
  /** The search that last wrote a state. */
  epoch: Uint32Array;
  /** The length of the run a state ends. */
  run: Float32Array;
  flags: Uint8Array;
  now: number;
  /** For each box (by 1 + its index), the search that may run through it. */
  open: Uint32Array;
}

export function workspace(l: Lattice, boxes: number): Workspace {
  const states = l.nx * l.ny * 4;
  return {
    cost: new Float64Array(states),
    parent: new Int32Array(states),
    epoch: new Uint32Array(states),
    run: new Float32Array(states),
    flags: new Uint8Array(states),
    now: 0,
    open: new Uint32Array(boxes + 1),
  };
}

const CLOSED = 1;
/** The route has not turned yet. */
const FIRST = 2;
const GOAL = 4;
/** A port of the source: the route leaves it straight. */
const START = 8;

/** A binary heap of states by estimated cost, then by distance left, then first in first out. */
class Heap {
  private readonly f: number[] = [];
  private readonly h: number[] = [];
  private readonly n: number[] = [];
  private readonly s: number[] = [];
  private count = 0;

  get size(): number {
    return this.s.length;
  }

  private less(a: number, b: number): boolean {
    if (this.f[a] !== this.f[b]) return this.f[a]! < this.f[b]!;
    if (this.h[a] !== this.h[b]) return this.h[a]! < this.h[b]!;
    return this.n[a]! < this.n[b]!;
  }

  private swap(a: number, b: number): void {
    for (const x of [this.f, this.h, this.n, this.s]) {
      const t = x[a]!;
      x[a] = x[b]!;
      x[b] = t;
    }
  }

  push(f: number, h: number, state: number): void {
    let i = this.s.length;
    this.f.push(f);
    this.h.push(h);
    this.n.push(this.count++);
    this.s.push(state);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (!this.less(i, up)) break;
      this.swap(i, up);
      i = up;
    }
  }

  pop(): number {
    const top = this.s[0]!;
    const last = this.s.length - 1;
    this.swap(0, last);
    for (const x of [this.f, this.h, this.n, this.s]) x.pop();
    let i = 0;
    for (;;) {
      const a = 2 * i + 1;
      if (a >= last) break;
      const least = a + 1 < last && this.less(a + 1, a) ? a + 1 : a;
      if (!this.less(least, i)) break;
      this.swap(i, least);
      i = least;
    }
    return top;
  }
}

/** One search: what `expand` reads and writes. */
interface Run {
  l: Lattice;
  ws: Workspace;
  q: Query;
  heap: Heap;
  goals: Map<number, number>;
  /** The cheapest state so far that ends the route, or -1. */
  best: number;
}

/**
 * The least a route that runs in direction `dir` at crossing `v` still costs to the goal box:
 * the distance to the box, and a turn for each turn it cannot do without. It needs none where
 * its run ends on the box, one where a turn brings it onto such a run, and else two.
 */
function left(l: Lattice, q: Query, v: number, dir: number): number {
  if (q.inside) return 0;
  const g = q.goal;
  const x = l.xs[v % l.nx]!;
  const y = l.ys[(v / l.nx) | 0]!;
  const dx = Math.max(g.x0 - x, 0, x - g.x1);
  const dy = Math.max(g.y0 - y, 0, y - g.y1);
  // Along the run and across it: how far the box is, and whether the run points away from it.
  const level = (dir & 1) === 0;
  const forward = dir < 2 ? 1 : -1;
  const [at, lo, hi, across] = level ? [x, g.x0, g.x1, dy] : [y, g.y0, g.y1, dx];
  const behind = forward > 0 ? at > hi : at < lo;
  let turns = 2;
  if (across === 0) turns = behind ? 2 : 0;
  else if (!behind) turns = 1;
  return dx + dy + turns * COST.turn;
}

/** How far the crossing next to `v` in direction `dir` is in the lattice arrays; 0 off the lattice. */
function step(l: Lattice, v: number, dir: number): number {
  const i = v % l.nx;
  if (dir === 0) return i + 1 < l.nx ? 1 : 0;
  if (dir === 2) return i > 0 ? -1 : 0;
  if (dir === 1) return v + l.nx < l.nx * l.ny ? l.nx : 0;
  return v >= l.nx ? -l.nx : 0;
}

/** Whether a route may turn at crossing `v` out of a run in direction `dir`: a track crosses the run there. */
function crossed(l: Lattice, v: number, dir: number): boolean {
  const box = (dir & 1) === 0 ? l.boxV : l.boxH;
  const d = (dir & 1) === 0 ? l.nx : 1;
  return box[v] !== SHUT || (v >= d && box[v - d] !== SHUT);
}

/** What the move along `arc` to crossing `to` costs beyond its length and its turn. */
function traffic(r: Run, level: boolean, arc: number, to: number, length: number): number {
  const { l, q } = r;
  let cost = 0;
  if ((level ? l.usedH : l.usedV)[arc]! > 0) cost += COST.share + COST.sharePx * length;
  const label = (level ? l.labelH : l.labelV)[arc]!;
  if (label !== 0 && label !== q.self) cost += COST.label;
  if ((level ? l.uprightAt : l.levelAt)[to]! > 0) cost += COST.cross;
  return cost;
}

/** Whether the route may turn at crossing `v` (`Query.turns`). */
function mayTurn(r: Run, v: number): boolean {
  const turns = r.q.turns;
  if (!turns) return true;
  const x = r.l.xs[v % r.l.nx]!;
  const y = r.l.ys[(v / r.l.nx) | 0]!;
  return turns.some((t) => x >= t.x0 && x <= t.x1 && y >= t.y0 && y <= t.y1);
}

/** Writes a cheaper way to `target` and queues it. */
function reach(
  r: Run,
  target: number,
  from: number,
  cost: number,
  run: number,
  flags: number
): void {
  const { ws } = r;
  const now = ws.now;
  if (ws.epoch[target] === now && ((ws.flags[target]! & CLOSED) !== 0 || ws.cost[target]! <= cost))
    return;
  ws.epoch[target] = now;
  ws.cost[target] = cost;
  ws.parent[target] = from;
  ws.run[target] = run;
  ws.flags[target] = flags;
  if ((flags & GOAL) !== 0 && (r.best < 0 || cost < ws.cost[r.best]!)) r.best = target;
  const h = (flags & GOAL) !== 0 ? 0 : left(r.l, r.q, target >> 2, target & 3);
  r.heap.push(cost + h, h, target);
}

/** What a turn at `state` costs. */
function turnCost(r: Run, state: number): number {
  const { l, ws } = r;
  const at = state >> 2;
  let cost = COST.turn;
  if ((ws.flags[state]! & FIRST) !== 0 && ws.run[state]! < STUB) cost += COST.stub;
  if (l.levelAt[at]! > 0 || l.uprightAt[at]! > 0) cost += COST.touch;
  return cost;
}

/** Whether the route may run along `arc`: no wall is on it, and no box that is shut to this edge. */
function passable(r: Run, level: boolean, arc: number): boolean {
  const owner = (level ? r.l.boxH : r.l.boxV)[arc]!;
  return owner === 0 || (owner > 0 && r.ws.open[owner] === r.ws.now);
}

/** The length of the arc from crossing `at` by the step `d`. */
function arcLength(l: Lattice, level: boolean, at: number, d: number): number {
  const lines = level ? l.xs : l.ys;
  const k = level ? at % l.nx : (at / l.nx) | 0;
  return Math.abs(lines[d > 0 ? k + 1 : k - 1]! - lines[k]!);
}

/**
 * Reaches `target` from `state` if the route can end or turn there, and says whether it did.
 * `flags` are those of a state the route passes on from.
 */
function arrive(
  r: Run,
  state: number,
  target: number,
  cost: number,
  run: number,
  flags: number
): boolean {
  const goal = r.goals.get(target);
  if (goal !== undefined) {
    reach(r, target, state, cost + goal + (run < STUB ? COST.stub : 0), run, GOAL);
    return true;
  }
  if (!crossed(r.l, target >> 2, target & 3) || !mayTurn(r, target >> 2)) return false;
  reach(r, target, state, cost, run, flags);
  return true;
}

/**
 * Follows the run out of `state` in direction `dir` to the next crossing where the route can
 * end or turn, and reaches that. Crossings a run can only pass are not states of their own.
 */
function follow(r: Run, state: number, dir: number): void {
  const { l, ws } = r;
  const turn = dir !== (state & 3);
  const level = (dir & 1) === 0;
  const flags = turn ? 0 : ws.flags[state]! & FIRST;
  let at = state >> 2;
  let cost = ws.cost[state]! + (turn ? turnCost(r, state) : 0);
  let run = turn ? 0 : ws.run[state]!;
  for (;;) {
    const d = step(l, at, dir);
    const arc = d > 0 ? at : at + d;
    if (d === 0 || !passable(r, level, arc)) return;
    const length = arcLength(l, level, at, d);
    at += d;
    cost += length + traffic(r, level, arc, at, length);
    run += length;
    if (arrive(r, state, at * 4 + dir, cost, run, flags)) return;
  }
}

/** Relaxes the three or fewer runs out of `state`. */
function expand(r: Run, state: number): void {
  const dir = state & 3;
  const start = (r.ws.flags[state]! & START) !== 0;
  for (let next = 0; next < 4; next++) {
    if (next === (dir ^ 2) || (start && next !== dir)) continue;
    follow(r, state, next);
  }
}

/** The crossings from the port the route left to `state`, one per arc. */
function trace(l: Lattice, ws: Workspace, state: number): number[] {
  const out: number[] = [state >> 2];
  for (let s = state; ws.parent[s]! >= 0; s = ws.parent[s]!) {
    const to = ws.parent[s]! >> 2;
    const d = step(l, to, s & 3);
    for (let v = (s >> 2) - d; v !== to; v -= d) out.push(v);
    out.push(to);
  }
  return out.reverse();
}

/** Queues the ports the route may leave from. */
function seed(r: Run): void {
  const { l, ws, q } = r;
  for (const p of q.from) {
    const state = p.at * 4 + p.dir;
    if (ws.epoch[state] === ws.now && ws.cost[state]! <= p.cost) continue;
    ws.epoch[state] = ws.now;
    ws.cost[state] = p.cost;
    ws.parent[state] = -1;
    ws.run[state] = 0;
    ws.flags[state] = FIRST | START;
    const h = left(l, q, p.at, p.dir);
    r.heap.push(p.cost + h, h, state);
  }
}

/**
 * The cheapest route for `q` as its crossings, one per arc; `'none'` when there is no route at
 * all; `'budget'` when the search ran out of `budget` before it knew. The caller sets
 * `ws.open` for the boxes the edge may run through, with the value `ws.now + 1`.
 */
export function search(
  l: Lattice,
  ws: Workspace,
  q: Query,
  budget: Budget
): number[] | 'none' | 'budget' {
  ws.now++;
  const r: Run = { l, ws, q, heap: new Heap(), goals: new Map(), best: -1 };
  for (const p of q.to) r.goals.set(p.at * 4 + p.dir, p.cost);
  seed(r);
  for (let expanded = 0; r.heap.size > 0; ) {
    const state = r.heap.pop();
    const flags = ws.flags[state]!;
    if ((flags & CLOSED) !== 0) continue;
    if ((flags & GOAL) !== 0) return trace(l, ws, state);
    expanded++;
    // A route that is there is taken once the search has done `enough`: it may not be the cheapest.
    if (r.best >= 0 && (expanded > budget.enough || budget.total <= 0)) return trace(l, ws, r.best);
    if (expanded > budget.search || budget.total <= 0) return 'budget';
    budget.total--;
    ws.flags[state] = flags | CLOSED;
    expand(r, state);
  }
  return 'none';
}
