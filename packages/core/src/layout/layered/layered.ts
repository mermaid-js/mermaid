// Changes from the reference implementation: `const enum`s are `as const` objects, and index reads
// carry `!` for noUncheckedIndexedAccess. `NODE_INPUTS`/`EDGE_INPUTS`/`layoutInputs` are new.
// Length constants come from `opt.metrics` (D77), and `opt.grid` puts the layout on a grid (D140).
// `LEdge.heads` is new, and the label rank's `headRoom` shift skips the grid, not `tracks` (D682).
// The algorithm is otherwise unchanged.
// cspell:ignore lnode lnodes indeg topo cand maxs Köpf
//
// Layered (Sugiyama-style) layout of one flat graph. Ranks run down the y axis; callers
// rotate the result for other directions.
//
// What the layout of edges aims for, most important first. Where two aims pull apart, the one
// higher up decides, and each names where it is carried out.
//
// 1. Lines can be told apart. No two touch or run along each other, and none runs through a
//    node or a label. Ends on one side of a node have places of their own (`spread`), and
//    curves that would pass within a few pixels turn at levels of their own (`assignTracks`).
// 2. Lines cross as little as the order of the nodes allows (`reduceCrossings`, and the order
//    of the levels in `assignTracks`).
// 3. An edge takes the shortest and simplest way: straight if it can, else one curve, else a
//    curve with a level run. One that passes several ranks runs in line with one of its ends
//    and turns once, at the other (`alignLabels`, `straighten`). Ends slide along their sides,
//    and nodes move a little, where that makes an edge straight (`settle`, `snap`).
// 4. An edge meets the middle of a side. An end with a side to itself stays there, and ends
//    that share a side sit around the middle in the order of where they lead. An end moves off
//    the middle only for the aims above (`settle`).
// 5. The drawing is balanced, and what is alike is drawn alike. A label sits midway along the
//    line that shows, the curves either side of it have much the same room to turn in, and a gap
//    whose curves mostly cross has them all as the same plain curve rather than each on a
//    level of its own (`headRoom` in `layered`, the crossed gaps in `assignTracks`).
// 6. An edge leaves and reaches a node square to it, and an arrowhead points straight at the
//    node (`routePath` in svg/edges.ts, which draws the routes).
// 7. Nodes keep the order they were written in, where nothing above says otherwise.
// 8. The drawing stays compact. A gap between ranks grows only to hold the levels in it, or
//    to let curves that cross do so at a clear angle.

import { pxProfile, type LayoutMetrics } from '../units.ts';
import { f64, i32, scratch, u8 } from './scratch.ts';
import type { GridHooks } from './grid.ts';

const KIND_NODE = 0;
const KIND_DUMMY = 1;
const KIND_LABEL = 2;
const KIND_START = 3;
const KIND_END = 4;
export const Kind = {
  Node: KIND_NODE,
  Dummy: KIND_DUMMY,
  Label: KIND_LABEL,
  StartPort: KIND_START,
  EndPort: KIND_END,
} as const;
export type Kind = (typeof Kind)[keyof typeof Kind];

export interface LNode {
  w: number;
  h: number;
  kind: Kind;
  pin: number;
  // Port's cross-flow destination; NaN if unknown. Fully hinted port ranks keep this order.
  hint: number;
  // Initial cross-flow position; NaN if unknown. Used only when every node in a rank has one.
  key: number;
  // How much of the side that edges meet may be shared out between them; 0 keeps them all at its middle.
  span: number;
  // How far the middle of the room `w` lies from the node's middle `x`, across the flow: a room
  // that holds more on one side than the other (a self-loop's, which is drawn on one side).
  bias: number;
  x: number;
  y: number;
  rank: number;
}

export interface LEdge {
  tail: number;
  head: number;
  minlen: number;
  labelW: number;
  labelH: number;
  tailDx: number;
  headDx: number;
  // An end that is held where its offset puts it, and takes no part in sharing out a node's side.
  tailFixed: boolean;
  headFixed: boolean;
  // Room an edge-end label takes along the flow next to each end (D102); its gap grows to it.
  tailEnd: number;
  headEnd: number;
  // The ends with an arrowhead: 1 the head, 2 the tail, both or neither 3 or 0 (D682).
  heads: number;
  // An end of the edge is an edge port (D794): its pieces keep half a track pitch clear of the
  // pieces of other edges, so that two ports' routes never share a track.
  port: boolean;
  reversed: boolean;
  points: number[];
  labelX: number;
  labelY: number;
}

export interface LayeredOptions {
  nodeSep: number;
  edgeSep: number;
  rankSep: number;
  portSep: number;
  // Route edges at right angles, each on a track of its own across the gap between two ranks.
  tracks?: boolean;
  // Draw every edge straight from point to point: none is given a level to turn onto.
  straight?: boolean;
  // The caller sets the ends of the edges on one side of a node apart itself, so two edges
  // between the same two nodes need no bend to keep them from being drawn as one.
  apart?: boolean;
  // The room that the marker at the head of an edge takes. A rank of labels whose edges all have
  // a head at the same one end (`LEdge.heads`) sits half of this nearer their other ends, so that
  // each label is midway along the line that shows, and the curves either side of it have the
  // same room to turn in (D682). Not on the grid, whose gaps are whole cells.
  headRoom?: number;
  // Keep each group contiguous within ranks. `of` maps nodes to groups; `parent` maps groups
  // to parents. Both use -1 for none.
  groups?: { of: Int32Array; parent: Int32Array };
  // Compute cross-flow positions in `x` without full routing.
  orderOnly?: boolean;
  // The length constants (D77); the px profile's when absent.
  metrics?: LayoutMetrics;
  // The grid mode (D78, D140), absent in px. Box edges land on whole multiples of its cell and
  // every line (edge ends, bends, tracks) on the middle of a cell, and each end on a side gets a
  // cell of its own. `layered` and `compoundLayout` call a hook where a mode differs.
  grid?: GridHooks;
}

export interface LayeredResult {
  width: number;
  height: number;
  // With `orderOnly`: final crossings and crossings before grouping or reordering.
  crossings?: number;
  declared?: number;
}

/**
 * The fields of {@link LNode} and {@link LEdge} that `layered` reads. The others are its output.
 * `layoutInputs` reads these fields itself, in this order; inputs.spec.ts holds the two to each other.
 */
export const NODE_INPUTS = [
  'w',
  'h',
  'kind',
  'pin',
  'hint',
  'key',
  'span',
  'bias',
] as const satisfies readonly (keyof LNode)[];
export const EDGE_INPUTS = [
  'tail',
  'head',
  'minlen',
  'labelW',
  'labelH',
  'tailDx',
  'headDx',
  'tailFixed',
  'headFixed',
  'tailEnd',
  'headEnd',
  'heads',
  'port',
] as const satisfies readonly (keyof LEdge)[];

/** Every input `layered` reads from `nodes` and `edges`. Equal inputs and options give equal layouts. */
export function layoutInputs(nodes: readonly LNode[], edges: readonly LEdge[]): number[] {
  // The fields of NODE_INPUTS and EDGE_INPUTS, in that order, read directly (inputs.spec.ts).
  const inputs: number[] = [];
  for (const n of nodes) inputs.push(n.w, n.h, n.kind, n.pin, n.hint, n.key, n.span, n.bias);
  for (const e of edges)
    inputs.push(
      e.tail,
      e.head,
      e.minlen,
      e.labelW,
      e.labelH,
      e.tailDx,
      e.headDx,
      +e.tailFixed,
      +e.headFixed,
      e.tailEnd,
      e.headEnd,
      e.heads,
      +e.port
    );
  return inputs;
}

export function lnode(w: number, h: number, kind: Kind = Kind.Node): LNode {
  return { w, h, kind, pin: 0, hint: NaN, key: NaN, span: 0, bias: 0, x: 0, y: 0, rank: 0 };
}

export function ledge(tail: number, head: number, minlen = 1, labelW = 0, labelH = 0): LEdge {
  return {
    tail,
    head,
    minlen,
    labelW,
    labelH,
    tailDx: 0,
    headDx: 0,
    tailFixed: false,
    headFixed: false,
    tailEnd: 0,
    headEnd: 0,
    heads: 1,
    port: false,
    reversed: false,
    points: [],
    labelX: 0,
    labelY: 0,
  };
}

const MAX_SWEEPS = 24;

// Up to this many ends in a gap, `crossed` counts pair by pair rather than with the tree: fewer
// steps for the few ends most gaps have. Exported for tests, which pin it.
export const FEW_ENDS = 16;

// An edge gets a bend point in every rank it skips. Past this many, the longest edges are
// drawn as one direct curve instead, which keeps huge graphs from exhausting time and memory.
const MAX_DUMMIES = 20000;

// Length constants come from `LayoutMetrics` (D77): `opt.metrics`, or the px profile's. Their px
// values are the reference implementation's. `portPitch`/`minPitch`: the room between two edges
// that meet one side of a node, and the least that keeps their arrowheads apart.

// Where edges are not given levels, a gap between ranks grows to keep the edges that cross it at
// least this steep, up to this many times its usual height. Shallower than that, the edges of a
// wide rank are hard to tell apart.
const MIN_SLOPE = 0.125;
const MAX_GAP = 3;

// Tracks (`trackMargin`, `trackPitch`, `trackSpread`): the room kept clear between a rank and the
// nearest track, the room between two tracks when the gap has to grow to hold them, and the most
// they spread to when it has room to spare.
// A curve is one plain S unless it runs more than this many times as far across as the gap is
// high, and so does another that it would run along. Then each turns onto a level of its own
// to run across on. The levels of a gap keep this far from its ranks, to leave room to turn
// in (`levelMargin`), and from each other (`levelPitch`).
const LEVEL_WIDE = 2;
// Two plain curves that would pass too near each other turn at levels of their own as well:
// nearer than `levelClear` where one of them runs far across, since it stays near the other for
// a long way, and otherwise nearer than `levelTouch`. `levelLead` is the room a plain curve is
// taken to keep straight at each end of its gap.
// Levels tell apart curves that run alongside each other. Where the curves of a gap cross each
// other more often than that, runs along levels only make the crossings long and shallow, so
// each curve is one plain S instead, and the gap is made this many times as tall as its widest
// curve runs across (and no taller than MAX_GAP allows), for them to cross at a clear angle.
const CROSSED_SLOPE = 0.5;
// How far out of line two points may be and still count as in line.
const IN_LINE = 0.5;
// How far apart two edges may be at both ends and still count as twins.
const TWIN = 1;
// `snap`: a node, with whatever it is already in line with, moves this far at most to bring one
// more of its edges into line. `bendSnap`: bends with no node in line with them move this far at
// most to bring an edge into line. `leanClear`: an end that cannot be brought into line leans
// towards where its edge goes, but keeps this far from the ends of the part of its side that
// edges spread along. On a narrow node that leaves it in the middle.
// Past this many edges across one gap, tracks are given out in a plain order: weighing every
// pair of edges against each other would take too long.
const MAX_WEIGHED = 400;
// Reuse curve-sampling buffers across layouts.
const SAMPLES = 16;
const LINE_A = new Float64Array(2 * SAMPLES + 2);
const LINE_B = new Float64Array(2 * SAMPLES + 2);
const POS_BOUNDS = new Float64Array(8);

// Stack-pooled typed arrays for non-recursive phases; capped so huge graphs do not retain memory.
const POOL_CAP = 4096;
const TI: Int32Array[] = [];
const TF: Float64Array[] = [];
let ip = 0;
let fp = 0;

function i32p(n: number, z?: 1): Int32Array {
  if (n > POOL_CAP) return i32(n);
  let a = TI[ip];
  if (!a || a.length < n) TI[ip] = a = new Int32Array(n < 64 ? 64 : n * 2);
  else if (z) a.fill(0, 0, n);
  ip++;
  return a;
}

function f64p(n: number, z?: 1): Float64Array {
  if (n > POOL_CAP) return f64(n);
  let a = TF[fp];
  if (!a || a.length < n) TF[fp] = a = new Float64Array(n < 64 ? 64 : n * 2);
  else if (z) a.fill(0, 0, n);
  fp++;
  return a;
}

function copyN(dst: Int32Array, src: Int32Array, n: number): void {
  for (let i = 0; i < n; i++) dst[i] = src[i]!;
}

const END_HELD = 0;
const END_LEAVES = 1;
const END_ARRIVES = 2;

function isDummy(kind: number): boolean {
  return kind === KIND_DUMMY || kind === KIND_LABEL;
}

// Avoid the comparator overhead of built-in sort.
function sortByBary(
  list: Int32Array,
  count: number,
  bary: Float64Array,
  right: boolean,
  spare: Int32Array
): void {
  const RUN = 16;
  for (let s = 0; s < count; s += RUN) {
    const end = s + RUN < count ? s + RUN : count;
    for (let i = s + 1; i < end; i++) {
      const item = list[i]!;
      const bi = bary[item]!;
      let j = i - 1;
      while (j >= s && (right ? bi <= bary[list[j]!]! : bi < bary[list[j]!]!)) {
        list[j + 1] = list[j]!;
        j--;
      }
      list[j + 1] = item;
    }
  }
  if (count <= RUN) return;
  let from = list;
  let to = spare;
  for (let width = RUN; width < count; width <<= 1) {
    for (let s = 0; s < count; s += width << 1) {
      const mid = s + width < count ? s + width : count;
      const end = s + (width << 1) < count ? s + (width << 1) : count;
      let i = s;
      let j = mid;
      let k = s;
      while (i < mid && j < end) {
        const bj = bary[from[j]!]!;
        const bi = bary[from[i]!]!;
        to[k++] = (right ? bj <= bi : bj < bi) ? from[j++]! : from[i++]!;
      }
      while (i < mid) to[k++] = from[i++]!;
      while (j < end) to[k++] = from[j++]!;
    }
    const t = from;
    from = to;
    to = t;
  }
  if (from !== list) copyN(list, from, count);
}

// Sorts `order[s..e)` by key, keeping the given order between equal keys (the sort is stable),
// and leaves a layer already in that order as it is. Does nothing and returns false for a layer
// of fewer than two nodes or with a NaN key. Exported for tests.
export function sortLayer(
  order: Int32Array,
  s: number,
  e: number,
  key: (v: number) => number
): boolean {
  const len = e - s;
  if (len < 2) return false;
  let sorted = true;
  for (let i = s, last = -Infinity; i < e; i++) {
    const k = key(order[i]!);
    if (Number.isNaN(k)) return false;
    if (k < last) sorted = false;
    last = k;
  }
  if (!sorted) {
    if (len <= 16) {
      for (let i = s + 1; i < e; i++) {
        const ov = order[i]!;
        const kv = key(ov);
        let j = i - 1;
        while (j >= s && key(order[j]!) > kv) {
          order[j + 1] = order[j]!;
          j--;
        }
        order[j + 1] = ov;
      }
    } else {
      order.set(
        Array.from(order.subarray(s, e)).sort((a, b) => key(a) - key(b)),
        s
      );
    }
  }
  return true;
}

function setPositions({ maxRank, layerStart, order, pos }: Graph): void {
  for (let r = 0; r <= maxRank; r++) {
    const s = layerStart[r]!;
    for (let i = s, e = layerStart[r + 1]!; i < e; i++) pos[order[i]!] = i - s;
  }
}

// Its scratch arrays live until it returns (see scratch.ts); none is kept in what it gives back.
export function layered(nodes: LNode[], edges: LEdge[], opt: LayeredOptions): LayeredResult {
  if (nodes.length === 0) return { width: 0, height: 0 };
  if (nodes.length === 1 && edges.length === 0 && nodes[0]!.kind === KIND_NODE) {
    const node = nodes[0]!;
    node.rank = 0;
    node.x = node.w / 2 - node.bias;
    node.y = node.h / 2;
    return { width: node.w, height: node.h };
  }
  const ip0 = ip;
  const fp0 = fp;
  try {
    return nodes.length > POOL_CAP || edges.length > POOL_CAP
      ? scratch(() => layOut(nodes, edges, opt))
      : layOut(nodes, edges, opt);
  } finally {
    ip = ip0;
    fp = fp0;
  }
}

function orderInitial(
  { maxRank, real, KIND, layerStart, order, fixed }: Graph,
  nodes: LNode[],
  KEY: Float64Array | undefined,
  pinned: boolean,
  hasPorts: boolean
): void {
  if (KEY)
    for (let r = 0; r <= maxRank; r++)
      sortLayer(order, layerStart[r]!, layerStart[r + 1]!, (v) => KEY[v]!);
  if (pinned)
    for (let r = 0; r <= maxRank; r++)
      sortLayer(order, layerStart[r]!, layerStart[r + 1]!, (v) => (v < real ? nodes[v]!.pin : 0));
  if (hasPorts) {
    const hintOf = (v: number): number =>
      v < real && (KIND[v]! === KIND_START || KIND[v]! === KIND_END) ? nodes[v]!.hint : NaN;
    if (sortLayer(order, layerStart[0]!, layerStart[1]!, hintOf)) fixed[0] = 1;
    if (maxRank > 0 && sortLayer(order, layerStart[maxRank]!, layerStart[maxRank + 1]!, hintOf))
      fixed[maxRank] = 1;
  }
}

function portOnly({ layerStart, KIND, order }: Graph, r: number, kind: Kind): boolean {
  let found = false;
  for (let i = layerStart[r]!; i < layerStart[r + 1]!; i++) {
    const k = KIND[order[i]!]!;
    if (k === kind) found = true;
    else if (k !== KIND_DUMMY) return false;
  }
  return found;
}

function makeTrackY(
  bandTop: Float64Array,
  bandBottom: Float64Array,
  below: Int32Array,
  marked: Uint8Array | undefined,
  dims: readonly [number, number, number]
): (r: number, count: number, onTrack: number) => number {
  const [margin, mostPitch, headRoom] = dims;
  return (r, count, onTrack) => {
    const top = bandBottom[r]!;
    const bottom = bandTop[below[r]!]!;
    const ends = marked ? marked[r]! : 0;
    const min = top + margin + (ends & 1) * headRoom;
    const max = bottom - margin - (ends >> 1) * headRoom;
    const pitch = count > 1 ? Math.min(mostPitch, Math.max(0, max - min) / (count - 1)) : 0;
    if (!ends) return (top + bottom) / 2 + (onTrack - (count - 1) / 2) * pitch;
    const width = (count - 1) * pitch;
    return Math.max(min, Math.min(max - width, (top + bottom - width) / 2)) + onTrack * pitch;
  };
}

function layOut(nodes: LNode[], edges: LEdge[], opt: LayeredOptions): LayeredResult {
  const M = opt.metrics ?? pxProfile.engine;
  const real = nodes.length;
  const m = edges.length;

  // Every edge gets a middle rank of its own when labels or parallel edges need the room.
  let step = 1;
  let anyFixed = false;
  let hasEndLabels = false;
  for (let i = 0; i < m; i++) {
    const e = edges[i]!;
    if (e.labelW > 0) step = 2;
    if (e.tailFixed || e.headFixed) anyFixed = true;
    if (e.tailEnd > 0 || e.headEnd > 0) hasEndLabels = true;
  }
  if (step === 1 && m > 1) {
    const seen = new Set<number>();
    for (let i = 0; i < m; i++) {
      const e = edges[i]!;
      const key = Math.min(e.tail, e.head) * real + Math.max(e.tail, e.head);
      if (seen.has(key)) {
        step = 2;
        break;
      }
      seen.add(key);
    }
  }

  orient(nodes, edges);
  rank(nodes, edges, step);

  const span = i32p(m);
  let dummies = 0;
  for (let ei = 0; ei < m; ei++) {
    const e = edges[ei]!;
    const sp = Math.abs(nodes[e.head]!.rank - nodes[e.tail]!.rank);
    span[ei] = sp;
    if (sp > 1) dummies += sp - 1;
  }
  let direct: Uint8Array | undefined;
  if (dummies > MAX_DUMMIES) {
    direct = u8(m);
    const longest: number[] = [];
    for (let ei = 0; ei < m; ei++) if (span[ei]! > 1) longest.push(ei);
    longest.sort((a, b) => span[b]! - span[a]! || a - b);
    for (const ei of longest) {
      if (dummies <= MAX_DUMMIES) break;
      direct[ei] = 1;
      dummies -= span[ei]! - 1;
    }
  }

  const n = real + dummies;
  const W = f64p(n, 1);
  const H = f64p(n, 1);
  const KIND = u8(n);
  const RANK = i32p(n);
  let maxRank = 0;
  let spans = false;
  let pinned = false;
  let hasKey = false;
  let hasPorts = false;
  for (let i = 0; i < real; i++) {
    const node = nodes[i]!;
    W[i] = node.w;
    H[i] = node.h;
    const k = node.kind;
    KIND[i] = k;
    RANK[i] = node.rank;
    if (node.rank > maxRank) maxRank = node.rank;
    if (k === KIND_NODE) {
      if (node.span > 0) spans = true;
    } else if (k === KIND_START || k === KIND_END) {
      hasPorts = true;
    }
    if (node.pin !== 0) pinned = true;
    if (!Number.isNaN(node.key)) hasKey = true;
  }

  // The graph that gets ordered and positioned: every edge cut into rank-to-rank segments.
  let segments = 0;
  for (let ei = 0; ei < m; ei++) if (!direct?.[ei]) segments += span[ei]!;
  const EF = i32p(segments);
  const ET = i32p(segments);
  const EFD = f64p(segments, 1);
  const ETD = f64p(segments, 1);
  const orderOnly = Boolean(opt.orderOnly);
  const hasDummies = dummies > 0;
  const firstDummy = hasDummies ? i32(m).fill(-1) : undefined;
  // Which way the edges with a label in each rank head: 1 down, 2 up, 3 both.
  const heads = !orderOnly && hasDummies ? u8(maxRank + 1) : undefined;
  const labelNode = !orderOnly && hasDummies ? i32p(m).fill(-1, 0, m) : undefined;
  // What each segment's end is to the node it meets, for the ends that may move along the node's side.
  const EFK = !orderOnly && spans && segments > 0 ? u8(segments) : undefined;
  const ETK = !orderOnly && spans && segments > 0 ? u8(segments) : undefined;
  const firstSeg = orderOnly ? undefined : i32p(m);
  const lastSeg = orderOnly ? undefined : i32p(m);
  // Segment ends held where their offset puts them (grid mode moves only the others).
  const needHeld = !orderOnly && (anyFixed || Boolean(opt.grid));
  const EFH = needHeld ? u8(segments) : undefined;
  const ETH = needHeld ? u8(segments) : undefined;
  const KEY = hasKey ? f64p(n).fill(NaN, 0, n) : undefined;
  if (KEY) for (let i = 0; i < real; i++) KEY[i] = nodes[i]!.key;
  let offsets = false;
  let hasHeld = false;
  {
    let next = real;
    let ce = 0;
    for (let ei = 0; ei < m; ei++) {
      if (direct?.[ei]) continue;
      const e = edges[ei]!;
      const rev = e.reversed;
      const a = rev ? e.head : e.tail;
      const b = rev ? e.tail : e.head;
      const aDx = rev ? e.headDx : e.tailDx;
      const bDx = rev ? e.tailDx : e.headDx;
      if (aDx !== 0 || bDx !== 0) offsets = true;
      const ra = RANK[a]!;
      const rb = RANK[b]!;
      if (firstSeg) firstSeg[ei] = ce;
      if (!orderOnly) {
        const aFixed = rev ? e.headFixed : e.tailFixed;
        if (aFixed) {
          EFH![ce] = 1;
          hasHeld = true;
        } else if (EFK) {
          EFK[ce] = rev ? END_ARRIVES : END_LEAVES;
        }
      }
      let prev = a;
      if (rb - ra > 1) {
        firstDummy![ei] = next;
        let labelRank = -1;
        if (e.labelW > 0) {
          labelRank = ra + ((rb - ra) >> 1);
          if (step === 2 && rb - ra >= 4) {
            if ((labelRank & 1) === 1) labelRank += rev ? 1 : -1;
          } else if (step === 2 && (labelRank & 1) === 0) labelRank += rev ? 1 : -1;
        }
        const keyA = KEY ? KEY[a]! : 0;
        const keyDiff = KEY ? KEY[b]! - keyA : 0;
        const rSpan = rb - ra;
        for (let r = ra + 1; r < rb; r++) {
          const d = next++;
          RANK[d] = r;
          if (KEY) KEY[d] = keyA + (keyDiff * (r - ra)) / rSpan;
          if (r === labelRank) {
            W[d] = e.labelW;
            H[d] = e.labelH;
            KIND[d] = KIND_LABEL;
            if (labelNode) {
              labelNode[ei] = d;
              if (e.heads === 1 || e.heads === 2) heads![r]! |= (e.heads === 2) !== rev ? 2 : 1;
              else heads![r]! |= 3;
            }
          } else {
            KIND[d] = KIND_DUMMY;
          }
          EF[ce] = prev;
          ET[ce] = d;
          EFD[ce] = prev === a ? aDx : 0;
          ce++;
          prev = d;
        }
      }
      EF[ce] = prev;
      ET[ce] = b;
      EFD[ce] = prev === a ? aDx : 0;
      ETD[ce] = bDx;
      if (!orderOnly) {
        const bFixed = rev ? e.tailFixed : e.headFixed;
        if (bFixed) {
          ETH![ce] = 1;
          hasHeld = true;
        } else if (ETK) {
          ETK[ce] = rev ? END_LEAVES : END_ARRIVES;
        }
        lastSeg![ei] = ce;
      }
      ce++;
    }
  }

  // Bends belong to the innermost group containing both edge endpoints.
  let GRP: Int32Array | undefined;
  if (opt.groups) {
    const { of, parent } = opt.groups;
    GRP = i32p(n);
    for (let i = 0; i < real; i++) GRP[i] = of[i]!;
    if (firstDummy) {
      for (let ei = 0; ei < m; ei++) {
        const d0 = firstDummy[ei]!;
        if (d0 < 0) continue;
        const e = edges[ei]!;
        let x = of[e.tail]!;
        let y = of[e.head]!;
        let dx = 0;
        for (let p = x; p >= 0; p = parent[p]!) dx++;
        let dy = 0;
        for (let p = y; p >= 0; p = parent[p]!) dy++;
        for (; dx > dy; dx--) x = parent[x]!;
        for (; dy > dx; dy--) y = parent[y]!;
        while (x !== y) {
          x = parent[x]!;
          y = parent[y]!;
        }
        for (let d = d0, end = d0 + span[ei]! - 1; d < end; d++) GRP[d] = x;
      }
    }
  }

  const succStart = i32p(n + 1, 1);
  const predStart = i32p(n + 1, 1);
  for (let e = 0; e < segments; e++) {
    succStart[EF[e]! + 1]!++;
    predStart[ET[e]! + 1]!++;
  }
  for (let i = 0; i < n; i++) {
    succStart[i + 1]! += succStart[i]!;
    predStart[i + 1]! += predStart[i]!;
  }
  const succE = i32p(segments);
  const predE = i32p(segments);
  for (let e = 0; e < segments; e++) {
    succE[succStart[EF[e]!]!++] = e;
    predE[predStart[ET[e]!]!++] = e;
  }
  for (let i = n - 1; i > 0; i--) {
    succStart[i] = succStart[i - 1]!;
    predStart[i] = predStart[i - 1]!;
  }
  succStart[0] = 0;
  predStart[0] = 0;

  const layerStart = i32p(maxRank + 2, 1);
  for (let i = 0; i < n; i++) layerStart[RANK[i]! + 1]!++;
  for (let r = 0; r <= maxRank; r++) layerStart[r + 1]! += layerStart[r]!;
  const order = i32p(n);
  const pos = i32p(n);

  // Initial order: depth-first from the top so that subtrees start out contiguous.
  {
    const byRank = i32p(n);
    const fill = i32p(maxRank + 1);
    copyN(fill, layerStart, maxRank + 1);
    for (let i = 0; i < n; i++) byRank[fill[RANK[i]!]!++] = i;
    copyN(fill, layerStart, maxRank + 1);
    const visited = u8(n);
    const stack = i32p(n);
    for (let k = 0; k < n; k++) {
      const startNode = byRank[k]!;
      if (visited[startNode]!) continue;
      let sp = 1;
      stack[0] = startNode;
      while (sp > 0) {
        const v = stack[--sp]!;
        if (visited[v]!) continue;
        visited[v] = 1;
        order[fill[RANK[v]!]!++] = v;
        for (let j = succStart[v + 1]! - 1; j >= succStart[v]!; j--) {
          const w = ET[succE[j]!]!;
          if (!visited[w]!) stack[sp++] = w;
        }
      }
    }
  }

  // Preserve port order to avoid crossings outside the group.
  const fixed = u8(maxRank + 1);
  const LEFT = f64p(n);
  const RIGHT = f64p(n);
  for (let i = 0; i < n; i++) {
    const half = W[i]! / 2;
    const bias = i < real ? nodes[i]!.bias : 0;
    LEFT[i] = half - bias;
    RIGHT[i] = half + bias;
  }
  const g: Graph = {
    n,
    real,
    segCount: segments,
    maxRank,
    W,
    LEFT,
    RIGHT,
    KIND,
    RANK,
    EF,
    ET,
    EFD,
    ETD,
    succStart,
    succE,
    predStart,
    predE,
    layerStart,
    order,
    pos,
    offsets,
    fixed,
    GRP,
    groupParent: opt.groups?.parent,
    M,
  };
  if (KEY || pinned || hasPorts) orderInitial(g, nodes, KEY, pinned, hasPorts);
  setPositions(g);

  let crossings = 0;
  let declared = 0;
  if (segments > 0 && maxRank > 0) [crossings, declared] = reduceCrossings(g, nodes);
  // The order is final: from here on the neighbour lists are read left to right.
  if (segments > 0) sortNeighbours(g);
  if (orderOnly) {
    // Points are (rank, cross-flow position) pairs.
    const at = position(g, opt);
    for (let i = 0; i < real; i++) nodes[i]!.x = at[i]!;
    for (let ei = 0; ei < m; ei++) {
      const e = edges[ei]!;
      const a = e.reversed ? e.head : e.tail;
      const b = e.reversed ? e.tail : e.head;
      const pts = [RANK[a]!, at[a]!];
      if (!direct?.[ei] && firstDummy && firstDummy[ei]! >= 0)
        for (let d = firstDummy[ei]!, end = d + span[ei]! - 1; d < end; d++)
          pts.push(RANK[d]!, at[d]!);
      pts.push(RANK[b]!, at[b]!);
      e.points = pts;
    }
    return { width: 0, height: 0, crossings, declared };
  }

  const hooks = opt.grid;
  const tracks = Boolean(opt.tracks);
  const sides = EFK && ETK ? spread(g, nodes, EFK, ETK) : undefined;

  const xs = position(g, opt);
  if (!hooks && hasHeld) pullToHeld(g, opt, xs, EFH!, ETH!);

  let empty: Uint8Array | undefined;
  if (hasDummies) {
    const eRanks = u8(maxRank + 1);
    for (let r = 1; r < maxRank; r++) {
      let only = layerStart[r + 1]! > layerStart[r]!;
      for (let i = layerStart[r]!; only && i < layerStart[r + 1]!; i++)
        if (KIND[order[i]!]! !== KIND_DUMMY) only = false;
      if (only) {
        eRanks[r] = 1;
        empty = eRanks;
      }
    }
  }
  if (EFK && ETK) {
    const free: [Int32Array, Int32Array] = [i32p(n, 1), i32p(n, 1)];
    for (let e = 0; e < segments; e++) {
      if (ETK[e]! !== END_HELD) free[0][ET[e]!]!++;
      if (EFK[e]! !== END_HELD) free[1][EF[e]!]!++;
    }
    if (hasDummies) alignLabels(g, nodes, xs, free, opt, empty);
    settle(g, nodes, xs, EFK, ETK, free, empty, sides!);
    snap(g, xs, empty, opt);
    writeBackEnds(edges, direct, firstSeg!, lastSeg!, g);
  }

  if (hasPorts) alignPorts(g, xs, empty);
  // In grid mode a label's line runs through the middle of a cell inside the label's box, and the
  // box itself sits on the grid: `labelAt` holds the box's middle.
  const labelAt = hooks?.cross(g, nodes, xs, EFH!, ETH!);
  if (labelAt) writeBackEnds(edges, direct, firstSeg!, lastSeg!, g);

  // A rank that holds nothing but the bends of edges is only there because some other edge has a
  // label or a twin. Its bends move onto the straight line between the ends of their edges, and
  // one that gets there is left out of the route, so that the edge is drawn as a single curve.
  const onLine = hasDummies ? u8(n) : undefined;
  if (empty && !tracks)
    straighten(g, xs, empty, firstDummy!, span, opt.apart ? 0 : opt.edgeSep, onLine!);
  if (!tracks && hasDummies) pastLabels(g, xs, firstDummy!, span, opt.edgeSep, onLine!);
  // An edge is cut where it passes a rank that holds something, and each piece crosses one gap.
  const usePieces = segments > 0 && (tracks || (EFK !== undefined && !opt.straight));
  let pieceStart: Int32Array | undefined;
  let pieces: Pieces | undefined;
  let trackCount: Int32Array | undefined;
  if (usePieces) {
    pieceStart = i32p(m + 1);
    pieces = {
      from: f64p(segments),
      to: f64p(segments),
      rank: i32p(segments),
      lower: i32p(segments),
      track: i32p(segments),
      levels: i32p(segments, 1),
      wide: u8(segments),
      port: u8(segments),
      count: 0,
    };
    let pc = 0;
    for (let ei = 0; ei < m; ei++) {
      pieceStart[ei] = pc;
      if (direct?.[ei]) continue;
      const d0 = firstDummy ? firstDummy[ei]! : -1;
      const dEnd = d0 < 0 ? d0 : d0 + span[ei]! - 1;
      let twin = false;
      if (!tracks && d0 >= 0) {
        for (let d = d0; d < dEnd; d++) {
          const bare = empty !== undefined && empty[RANK[d]!]! === 1;
          if (bare !== (onLine![d]! === 1)) {
            twin = true;
            break;
          }
        }
      }
      if (twin) continue;
      const port = +edges[ei]!.port;
      const fs = firstSeg![ei]!;
      let x = xs[EF[fs]!]! + EFD[fs]!;
      let r0 = RANK[EF[fs]!]!;
      for (let d = d0; d < dEnd; d++) {
        if (empty?.[RANK[d]!]) continue;
        pieces.from[pc] = x;
        pieces.to[pc] = xs[d]!;
        pieces.rank[pc] = r0;
        pieces.lower[pc] = d;
        pieces.port[pc] = port;
        pc++;
        x = xs[d]!;
        r0 = RANK[d]!;
      }
      const ls = lastSeg![ei]!;
      pieces.from[pc] = x;
      pieces.to[pc] = xs[ET[ls]!]! + ETD[ls]!;
      pieces.rank[pc] = r0;
      pieces.lower[pc] = -1;
      pieces.port[pc] = port;
      pc++;
    }
    pieces.count = pc;
    pieceStart[m] = pc;
    trackCount = i32(maxRank + 1);
  }

  // Ranks that hold only border ports or their pass-through dummies need little room of their own.
  const startRanks = hasPorts && portOnly(g, 0, KIND_START) ? step : 0;
  const endRanks = hasPorts && portOnly(g, maxRank, KIND_END) ? step : 0;
  const bandTop = f64p(maxRank + 1);
  const bandBottom = f64p(maxRank + 1);
  // The room under each rank. Edges that are not cut into pieces need more where they run far across.
  const gapUnder = f64p(maxRank + 1, 1);
  const portGap = opt.portSep / step;
  const rankGap = opt.rankSep / step;
  const endStart = maxRank - endRanks;
  if (pieces) {
    for (let r = 0; r < maxRank; r++)
      gapUnder[r] = r < startRanks || r >= endStart ? portGap : rankGap;
  } else {
    const run = f64p(maxRank + 1, 1);
    for (let e = 0; e < segments; e++) {
      const across = Math.abs(xs[EF[e]!]! + EFD[e]! - xs[ET[e]!]! - ETD[e]!);
      const rf = RANK[EF[e]!]!;
      if (across > run[rf]!) run[rf] = across;
    }
    const maxGap = (MAX_GAP * opt.rankSep) / step;
    for (let r = 0; r < maxRank; r++) {
      const u = r < startRanks || r >= endStart ? portGap : rankGap;
      gapUnder[r] = Math.max(u, Math.min(maxGap, run[r]! * MIN_SLOPE));
    }
  }
  // A rank between two ranks of nodes, which holds labels and bends only.
  const headRoom = opt.headRoom ?? 0;
  const between = hasDummies ? u8(maxRank + 1).fill(1) : undefined;
  if (between) {
    for (let i = 0; i < real; i++) between[RANK[i]!] = 0;
    if (!hooks) {
      const halfHead = headRoom / 2;
      for (let r = 1; r < maxRank; r++) {
        const hr = heads![r]!;
        if (!between[r]! || (hr !== 1 && hr !== 2)) continue;
        const shift = Math.min(halfHead, gapUnder[hr === 1 ? r - 1 : r]! / 2);
        gapUnder[r - 1]! += hr === 1 ? -shift : shift;
        gapUnder[r]! += hr === 1 ? shift : -shift;
      }
    }
  }
  const margin = tracks ? M.trackMargin : M.levelMargin;
  const leastPitch = tracks ? M.trackPitch : M.levelPitch;
  const mostPitch = tracks ? M.trackSpread : M.levelPitch;
  let below: Int32Array | undefined;
  const marked = tracks && !hooks && headRoom ? u8(maxRank + 1) : undefined;
  if (pieces) {
    below = i32p(maxRank + 1, 1);
    const room = f64p(maxRank + 1, 1);
    for (let r = 0; r < maxRank; r++) {
      if (empty?.[r]) continue;
      let next = r + 1;
      let rm = gapUnder[r]!;
      while (next < maxRank && empty?.[next]) rm += gapUnder[next++]!;
      room[r] = rm;
      below[r] = next;
    }
    for (let k = 0; k < pieces.count; k++) {
      pieces.wide[k] =
        Math.abs(pieces.from[k]! - pieces.to[k]!) > LEVEL_WIDE * room[pieces.rank[k]!]! ? 1 : 0;
    }
    const tall = f64p(maxRank + 1, 1);
    assignTracks(pieces, trackCount!, !tracks, room, tall, M);
    if (marked) {
      for (let i = 0; i < m; i++) {
        const first = pieceStart![i]!;
        const last = pieceStart![i + 1]! - 1;
        if (first > last) continue;
        const edge = edges[i]!;
        const top = pieces.rank[first]!;
        const bottom = pieces.rank[last]!;
        if (
          trackCount![top]! > 1 &&
          pieces.track[first] === 0 &&
          edge.heads & (edge.reversed ? 1 : 2)
        )
          marked[top]! |= 1;
        if (
          trackCount![bottom]! > 1 &&
          pieces.track[last] === trackCount![bottom]! - 1 &&
          edge.heads & (edge.reversed ? 2 : 1)
        )
          marked[bottom]! |= 2;
      }
    }
    for (let r = 0; r < maxRank; r++) {
      const tc = trackCount![r]!;
      if (tc > 0) {
        const ends = marked ? marked[r]! : 0;
        const extra = ((ends & 1) + (ends >> 1)) * headRoom;
        gapUnder[r]! += Math.max(0, 2 * margin + extra + (tc - 1) * leastPitch - room[r]!);
      } else if (tall[r]! > 0) {
        gapUnder[r]! += Math.max(0, Math.min(MAX_GAP * opt.rankSep, tall[r]!) - room[r]!);
      }
    }
  }
  if (hasEndLabels) roomForEnds(edges, RANK, direct, empty, gapUnder);
  if (hooks) for (let r = 0; r < maxRank; r++) gapUnder[r] = hooks.ceil(gapUnder[r]!);
  let y = 0;
  for (let r = 0; r <= maxRank; r++) {
    let h = 0;
    for (let i = layerStart[r]!; i < layerStart[r + 1]!; i++) h = Math.max(h, H[order[i]!]!);
    bandTop[r] = y;
    bandBottom[r] = y + h;
    y += h + gapUnder[r]!;
  }
  const height = y;
  const rawTrackY = below
    ? makeTrackY(bandTop, bandBottom, below, marked, [margin, mostPitch, headRoom])
    : undefined;
  const rowY = hooks && below ? hooks.tracks(bandTop, bandBottom, below, rawTrackY!) : rawTrackY;

  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, xs[i]! - LEFT[i]!);
    maxX = Math.max(maxX, xs[i]! + RIGHT[i]!);
  }
  if (hooks) {
    minX = hooks.floor(minX);
    maxX = hooks.ceil(maxX);
  }
  const endMask = EFK ? u8(maxRank + 1) : undefined;
  if (endMask) {
    for (let i = 0; i < real; i++) {
      if (KIND[i]! !== KIND_NODE) continue;
      if (predStart[i + 1]! > predStart[i]!) endMask[RANK[i]!]! |= 1;
      if (succStart[i + 1]! > succStart[i]!) endMask[RANK[i]!]! |= 2;
    }
  }
  for (let i = 0; i < real; i++) {
    const node = nodes[i]!;
    const r = node.rank;
    const top = bandTop[r]!;
    const bot = bandBottom[r]!;
    const mask = endMask && KIND[i]! === KIND_NODE ? endMask[r]! : 0;
    node.x = xs[i]! - minX;
    if (mask === 2) node.y = bot - node.h / 2;
    else if (mask === 1) node.y = top + node.h / 2;
    else if (hooks) node.y = top + hooks.floor((bot - top - node.h) / 2) + node.h / 2;
    else node.y = (top + bot) / 2;
  }
  const dummyBands = [bandTop, bandBottom, minX, between, tracks] as const;
  for (let ei = 0; ei < m; ei++) {
    const e = edges[ei]!;
    const rev = e.reversed;
    const first = nodes[rev ? e.head : e.tail]!;
    const last = nodes[rev ? e.tail : e.head]!;
    const x0 = first.x + (rev ? e.headDx : e.tailDx);
    const y0 = first.y + first.h / 2;
    const x1 = last.x + (rev ? e.tailDx : e.headDx);
    const y1 = last.y - last.h / 2;
    let pts: number[] | undefined;
    const d0 = firstDummy ? firstDummy[ei]! : -1;
    if (pieces && pieceStart![ei + 1]! > pieceStart![ei]!) {
      for (let k = pieceStart![ei]!, kEnd = pieceStart![ei + 1]!; k < kEnd; k++) {
        const tk = pieces.track[k]!;
        const wide = tracks || pieces.wide[k]! === 1;
        if (tk >= 0 && (wide || tk > 0)) {
          const r = pieces.rank[k]!;
          const across = rowY!(r, tracks ? trackCount![r]! : pieces.levels[k]!, wide ? tk : tk - 1);
          (pts ??= [x0, y0]).push(pieces.from[k]! - minX, across);
          if (wide) pts.push(pieces.to[k]! - minX, across);
        }
        const d = pieces.lower[k]!;
        if (d >= 0) pushDummy((pts ??= [x0, y0]), d, g, xs, dummyBands);
      }
    } else if (d0 >= 0) {
      for (let d = d0, end = d0 + span[ei]! - 1; d < end; d++) {
        if (!onLine![d]!) pushDummy((pts ??= [x0, y0]), d, g, xs, dummyBands);
      }
    }
    if (!pts) {
      pts = rev ? [x1, y1, x0, y0] : [x0, y0, x1, y1];
    } else {
      pts.push(x1, y1);
      if (rev) {
        for (let i = 0, j = pts.length - 2; i < j; i += 2, j -= 2) {
          const tx = pts[i]!;
          const ty = pts[i + 1]!;
          pts[i] = pts[j]!;
          pts[i + 1] = pts[j + 1]!;
          pts[j] = tx;
          pts[j + 1] = ty;
        }
      }
    }
    e.points = pts;
    const ln = labelNode ? labelNode[ei]! : -1;
    if (ln >= 0) {
      const rl = RANK[ln]!;
      e.labelX = (labelAt ? labelAt[ln]! : xs[ln]!) - minX;
      e.labelY = hooks
        ? bandTop[rl]! + hooks.floor((bandBottom[rl]! - bandTop[rl]! - e.labelH) / 2) + e.labelH / 2
        : (bandTop[rl]! + bandBottom[rl]!) / 2;
    } else if (e.labelW > 0) {
      e.labelX = (pts[0]! + pts[pts.length - 2]!) / 2;
      e.labelY = (pts[1]! + pts[pts.length - 1]!) / 2;
    }
  }

  return { width: maxX - minX, height };
}

function pushDummy(
  pts: number[],
  d: number,
  g: Graph,
  xs: Float64Array,
  bands: readonly [Float64Array, Float64Array, number, Uint8Array | undefined, boolean]
): void {
  const rd = g.RANK[d]!;
  const [bandTop, bandBottom, minX, between, tracks] = bands;
  const top = bandTop[rd]!;
  const bottom = bandBottom[rd]!;
  const ins = g.KIND[d]! === KIND_DUMMY && between?.[rd] && !tracks ? (bottom - top) / 4 : 0;
  const x = xs[d]! - minX;
  pts.push(x, top + ins);
  if (bottom > top) pts.push(x, bottom - ins);
}

// Writes the offsets the ends settled on back to the edges that run through segments.
function writeBackEnds(
  edges: readonly LEdge[],
  direct: Uint8Array | undefined,
  firstSeg: Int32Array,
  lastSeg: Int32Array,
  { EFD, ETD }: Graph
): void {
  for (let ei = 0; ei < edges.length; ei++) {
    if (direct?.[ei]) continue;
    const e = edges[ei]!;
    const aDx = EFD[firstSeg[ei]!]!;
    const bDx = ETD[lastSeg[ei]!]!;
    e.tailDx = e.reversed ? bDx : aDx;
    e.headDx = e.reversed ? aDx : bDx;
  }
}

// Edge-end labels (D102) sit beside an edge next to its ends, each in the stretch of gaps between
// its end's rank and the next rank that holds more than bends. A stretch too short for its
// labels grows, at the gap next to the end. Graphs without end labels are left as they are.
function roomForEnds(
  edges: readonly LEdge[],
  RANK: Int32Array,
  direct: Uint8Array | undefined,
  empty: Uint8Array | undefined,
  gapUnder: Float64Array
): void {
  const grow = (lo: number, hi: number, need: number, at: number): void => {
    let sum = 0;
    for (let r = lo; r < hi; r++) sum += gapUnder[r]!;
    if (need > sum) gapUnder[at]! += need - sum;
  };
  const below = new Map<number, number>();
  const above = new Map<number, number>();
  const add = (m: Map<number, number>, node: number, v: number): void => {
    if (v > 0) m.set(node, (m.get(node) ?? 0) + v);
  };
  edges.forEach((e, ei) => {
    if (direct?.[ei]) return;
    add(below, e.reversed ? e.head : e.tail, e.reversed ? e.headEnd : e.tailEnd);
    add(above, e.reversed ? e.tail : e.head, e.reversed ? e.tailEnd : e.headEnd);
  });
  edges.forEach((e, ei) => {
    if (direct?.[ei] || (e.tailEnd <= 0 && e.headEnd <= 0)) return;
    const a = e.reversed ? e.head : e.tail;
    const b = e.reversed ? e.tail : e.head;
    const ra = RANK[a]!;
    const rb = RANK[b]!;
    if (rb <= ra) return;
    const upper = below.get(a) ?? 0;
    const lower = above.get(b) ?? 0;
    let next = ra + 1;
    while (next < rb && empty?.[next]) next++;
    let prev = rb - 1;
    while (prev > ra && empty?.[prev]) prev--;
    if (next === rb) grow(ra, rb, upper + lower, ra);
    else {
      grow(ra, next, upper, ra);
      grow(prev, rb, lower, rb - 1);
    }
  });
}

// The pieces of edges that each cross one gap: where they leave the rank above and reach the
// one below, the rank above, the bend they end at (or -1 at the edge's last node), and the
// track they run across on (or -1 when they have none). Where only some pieces are given a
// level to turn onto, `wide` marks those that run far across, `levels` is how many tracks the
// group a piece belongs to takes, or 0 for a piece that needs none, and each piece's track
// counts from its group's first. A piece that is not `wide` curves from the level above its own.
interface Pieces {
  from: Float64Array;
  to: Float64Array;
  rank: Int32Array;
  lower: Int32Array;
  track: Int32Array;
  levels: Int32Array;
  wide: Uint8Array;
  // 1 for a piece of an edge with a port (D794), which keeps half a pitch from other pieces.
  port: Uint8Array;
  count: number;
}

// Exported for tests.
export interface Graph {
  n: number;
  real: number;
  segCount?: number;
  maxRank: number;
  W: Float64Array;
  // How far each node's room reaches left and right of its middle: `W` / 2 less and plus its
  // `LNode.bias`.
  LEFT: Float64Array;
  RIGHT: Float64Array;
  KIND: Uint8Array;
  RANK: Int32Array;
  // Segment endpoints, and where each segment attaches on them.
  EF: Int32Array;
  ET: Int32Array;
  EFD: Float64Array;
  ETD: Float64Array;
  succStart: Int32Array;
  succE: Int32Array;
  predStart: Int32Array;
  predE: Int32Array;
  layerStart: Int32Array;
  order: Int32Array;
  pos: Int32Array;
  offsets: boolean;
  // Ranks whose order must remain fixed.
  fixed: Uint8Array;
  GRP?: Int32Array;
  groupParent?: Int32Array;
  M: LayoutMetrics;
}

// Reverses the edges that close a cycle, found by depth-first search (#1215, D717). The search
// starts from the sources, in the order their first edge was written, then from the nodes not yet
// reached, in declaration order: a node declared before the edge into it no longer becomes the
// top of its cycle, and a cycle with no source is oriented from its node declared first, as
// before. An acyclic graph has no edge to reverse, so the order of the roots does not change it.
export function orient(nodes: LNode[], edges: LEdge[]): void {
  if (edges.length === 0) return;
  const ip0 = ip;
  try {
    orientGraph(nodes, edges);
  } finally {
    ip = ip0;
  }
}

function orientGraph(nodes: LNode[], edges: LEdge[]): void {
  const n = nodes.length;
  const m = edges.length;
  const start = i32p(n + 1, 1);
  // 1 for a node with an incoming edge: not a source.
  const fed = u8(n);
  for (let i = 0; i < m; i++) {
    const e = edges[i]!;
    e.reversed = nodes[e.head]!.kind === KIND_START || nodes[e.tail]!.kind === KIND_END;
    if (!e.reversed) {
      start[e.tail + 1]!++;
      fed[e.head] = 1;
    }
  }
  const cursor = i32p(n);
  for (let i = 0; i < n; i++) {
    const s = start[i]!;
    cursor[i] = s;
    start[i + 1]! += s;
  }
  const out = i32p(start[n]!);
  for (let i = 0; i < m; i++) if (!edges[i]!.reversed) out[start[edges[i]!.tail]!++] = i;
  for (let i = n - 1; i > 0; i--) start[i] = start[i - 1]!;
  start[0] = 0;
  const state = u8(n);
  const stack = i32p(n);
  // The sources first, in the order of their first edge, then every node not yet reached.
  for (let k = 0; k < m + n; k++) {
    const root = k < m ? edges[k]!.tail : k - m;
    if (state[root]! !== 0 || (k < m && fed[root]! === 1)) continue;
    let sp = 1;
    stack[0] = root;
    state[root] = 1;
    while (sp > 0) {
      const v = stack[sp - 1]!;
      const cur = cursor[v]!;
      if (cur < start[v + 1]!) {
        cursor[v] = cur + 1;
        const e = edges[out[cur]!]!;
        const w = e.head;
        const sw = state[w]!;
        if (sw === 1) e.reversed = true;
        else if (sw === 0) {
          state[w] = 1;
          stack[sp++] = w;
        }
      } else {
        state[v] = 2;
        sp--;
      }
    }
  }
}

export function rank(nodes: LNode[], edges: LEdge[], step: number): void {
  const ip0 = ip;
  try {
    rankGraph(nodes, edges, step);
  } finally {
    ip = ip0;
  }
}

function rankGraph(nodes: LNode[], edges: LEdge[], step: number): void {
  const n = nodes.length;
  const m = edges.length;
  const from = i32p(m);
  const to = i32p(m);
  const len = i32p(m);
  const outStart = i32p(n + 1, 1);
  const inStart = i32p(n + 1, 1);
  for (let i = 0; i < m; i++) {
    const e = edges[i]!;
    const a = e.reversed ? e.head : e.tail;
    const b = e.reversed ? e.tail : e.head;
    from[i] = a;
    to[i] = b;
    len[i] = (e.minlen > 1 ? e.minlen : 1) * step;
    outStart[a + 1]!++;
    inStart[b + 1]!++;
  }
  const indeg = i32p(n);
  const r = i32p(n);
  const topo = i32p(n);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const degIn = inStart[i + 1]!;
    outStart[i + 1]! += outStart[i]!;
    inStart[i + 1]! += inStart[i]!;
    // Start ports go above every node later, so they don't push their targets down a rank.
    r[i] = nodes[i]!.kind === KIND_START ? -step : 0;
    indeg[i] = degIn;
    if (degIn === 0) topo[count++] = i;
  }
  const outE = i32p(m);
  const inE = i32p(m);
  for (let i = 0; i < m; i++) {
    outE[outStart[from[i]!]!++] = i;
    inE[inStart[to[i]!]!++] = i;
  }
  for (let i = n - 1; i > 0; i--) {
    outStart[i] = outStart[i - 1]!;
    inStart[i] = inStart[i - 1]!;
  }
  outStart[0] = 0;
  inStart[0] = 0;

  for (let q = 0; q < count; q++) {
    const v = topo[q]!;
    const rv = r[v]!;
    for (let k = outStart[v]!, kEnd = outStart[v + 1]!; k < kEnd; k++) {
      const ei = outE[k]!;
      const w = to[ei]!;
      const cand = rv + len[ei]!;
      if (cand > r[w]!) r[w] = cand;
      if (--indeg[w]! === 0) topo[count++] = w;
    }
  }

  // Longest-path ranking leaves loosely attached nodes far from their neighbours.
  // Move each node toward the side that has more edges.
  for (let pass = 0; pass < 8; pass++) {
    let changed = false;
    for (let q = count - 1; q >= 0; q--) {
      const v = topo[q]!;
      const ins = inStart[v + 1]! - inStart[v]!;
      const outs = outStart[v + 1]! - outStart[v]!;
      // Only the side with more edges is read, and it has one at least.
      if (ins === outs) continue;
      let next = outs > ins ? Infinity : -Infinity;
      if (outs > ins)
        for (let k = outStart[v]!, kEnd = outStart[v + 1]!; k < kEnd; k++)
          next = Math.min(next, r[to[outE[k]!]!]! - len[outE[k]!]!);
      else
        for (let k = inStart[v]!, kEnd = inStart[v + 1]!; k < kEnd; k++)
          next = Math.max(next, r[from[inE[k]!]!]! + len[inE[k]!]!);
      if (next !== r[v]!) {
        r[v] = next;
        changed = true;
      }
    }
    if (!changed) break;
  }

  normalizeRanks(nodes, r, step);
}

function normalizeRanks(nodes: LNode[], r: Int32Array, step: number): void {
  const n = nodes.length;
  let min = Infinity;
  let max = -Infinity;
  let startPorts = false;
  for (let i = 0; i < n; i++) {
    const k = nodes[i]!.kind;
    if (k === KIND_START) startPorts = true;
    else if (k !== KIND_END) {
      min = Math.min(min, r[i]!);
      max = Math.max(max, r[i]!);
    }
  }
  if (min === Infinity) min = max = 0;
  const base = startPorts ? min - step : min;
  for (let i = 0; i < n; i++) {
    const k = nodes[i]!.kind;
    let ri = r[i]!;
    if (k === KIND_START) ri = min - step;
    if (k === KIND_END) ri = max + step;
    nodes[i]!.rank = ri - base;
  }
}

// The ends of edges that may move along one side of a node (0 the side its edges arrive at, 1 the
// other), ordered by their opposite nodes to avoid crossings. `ids` and `room` must start empty.
// `ids` receives the ends; `room` receives their minimum gaps. Returns the sum of the gaps.
// When there is too little room for a full pitch between each pair, the edges that leave side by
// side move closer together, since they have no arrowheads to keep apart. With less room still,
// neighbours that run the same way share a place, which keeps an arrowhead apart from an edge
// that leaves beside it.
function sideEnds(
  g: Graph,
  v: number,
  side: number,
  span: number,
  kinds: Uint8Array,
  ids: number[],
  room: number[]
): number {
  const { M } = g;
  const start = side === 0 ? g.predStart : g.succStart;
  const list = side === 0 ? g.predE : g.succE;
  // Left to right, ties by segment: the lists are in that order (`sortNeighbours`).
  for (let k = start[v]!, kEnd = start[v + 1]!; k < kEnd; k++)
    if (kinds[list[k]!]! !== END_HELD) ids.push(list[k]!);
  const len = ids.length;
  if (len < 2) return 0;
  let total = len - 1;
  room[0] = 0;
  for (let k = 1; k < len; k++) room[k] = 1;
  if (span / total < M.minPitch) {
    const fill = (onlyLeaves: boolean): number => {
      let sum = 0;
      for (let k = 1; k < len; k++) {
        const same = kinds[ids[k]!]! === kinds[ids[k - 1]!]!;
        let r = 1;
        if (same) {
          if (!onlyLeaves) r = 0;
          else if (kinds[ids[k]!]! === END_LEAVES) r = 0.5;
        }
        room[k] = r;
        sum += room[k]!;
      }
      return sum;
    };
    total = fill(true);
    if (span / total < M.minPitch) total = fill(false);
    if (total === 0) return 0;
  }
  const pitch = Math.min(M.portPitch, span / total);
  for (let k = 1; k < len; k++) room[k]! *= pitch;
  return total * pitch;
}

/** The ends on one side of a node, as `settle` goes over them; `sideEnds` gives `ids` and `room`. */
interface Side {
  v: number;
  side: number;
  span: number;
  ids: number[];
  room: number[];
  all: number[];
}

// Gives the edges that meet one side of a node places of their own along it, around its middle.
// Returns the sides with ends that may move, for `settle`: the lists and kinds do not change
// between the two.
function spread(g: Graph, nodes: LNode[], EFK: Uint8Array, ETK: Uint8Array): Side[] {
  const { real, W, EFD, ETD, succStart, succE, predStart, predE } = g;
  const sides: Side[] = [];
  for (let v = 0; v < real; v++) {
    const span = Math.min(nodes[v]!.span, W[v]!);
    if (span <= 0 || nodes[v]!.kind !== KIND_NODE) continue;
    for (let side = 0; side < 2; side++) {
      const start = side === 0 ? predStart : succStart;
      const s0 = start[v]!;
      const s1 = start[v + 1]!;
      if (s0 === s1) continue;
      const list = side === 0 ? predE : succE;
      const kinds = side === 0 ? ETK : EFK;
      const dx = side === 0 ? ETD : EFD;
      if (s1 - s0 === 1 && (kinds[list[s0]!]! === END_HELD || dx[list[s0]!]! === 0)) continue;
      const ids: number[] = [];
      const room: number[] = [];
      const total = sideEnds(g, v, side, span, kinds, ids, room);
      if (ids.length === 0) continue;
      if (total !== 0) {
        g.offsets = true;
        let at = -total / 2;
        for (let k = 0; k < ids.length; k++) {
          at += room[k]!;
          dx[ids[k]!] = at;
        }
      }
      if (ids.length === 1) room[0] = 0;
      let all = ids;
      if (ids.length !== s1 - s0) {
        all = [];
        for (let k = s0; k < s1; k++) all.push(list[k]!);
      }
      sides.push({ v, side, span, ids, room, all });
    }
  }
  return sides;
}

// The segment of an edge that reaches the next point held in place, on the way up from segment
// `e` (side 0) or down: past the bends in ranks that hold nothing else.
function follow(g: Graph, empty: Uint8Array | undefined, e: number, side: number): number {
  if (!empty) return e;
  const { KIND, RANK, EF, ET, succStart, succE, predStart, predE } = g;
  for (let hops = 0; hops < 100000; hops++) {
    const u = side === 0 ? EF[e]! : ET[e]!;
    if (KIND[u]! !== KIND_DUMMY || !empty[RANK[u]!]!) break;
    e = side === 0 ? predE[predStart[u]!]! : succE[succStart[u]!]!;
  }
  return e;
}

// Aligns border ports with the ends on their nodes so edges run straight across the gap.
// Ports are kept `edgeSep` apart while placed, more than ends on a short side get, so
// without this an edge turns outside the border and again in the gap.
// Leaves a rank alone unless every port can move without passing or meeting its neighbors.
function alignPorts(g: Graph, xs: Float64Array, empty: Uint8Array | undefined): void {
  const { maxRank, KIND, EF, ET, EFD, ETD, succStart, succE, predStart, predE, layerStart, order } =
    g;
  for (let side = 0; side < 2; side++) {
    const start = side === 0;
    const r = start ? 0 : maxRank;
    const kind = start ? KIND_START : KIND_END;
    const starts = start ? succStart : predStart;
    const list = start ? succE : predE;
    const s = layerStart[r]!;
    const end = layerStart[r + 1]!;
    const to: number[] = [];
    for (let i = s; i < end; i++) {
      const v = order[i]!;
      if (KIND[v]! !== kind || starts[v + 1]! - starts[v]! !== 1) break;
      const e = follow(g, empty, list[starts[v]!]!, 1 - side);
      const at = start ? xs[ET[e]!]! + ETD[e]! : xs[EF[e]!]! + EFD[e]!;
      if (to.length > 0 && at < to[to.length - 1]! + TWIN) break;
      to.push(at);
    }
    if (to.length === 0 || to.length !== end - s) continue;
    for (let i = s; i < end; i++) xs[order[i]!] = to[i - s]!;
  }
}

// How far along the flow the handles of a plain S reach, as a share of the way it travels along
// it. Half gives an even S. One that runs more than eight times as far across as along turns
// sooner and crosses in a straighter line, down to a quarter at sixteen times. The layout uses
// this to tell how near two curves will pass, and the drawing to draw them.
export function ease(across: number, along: number): number {
  return Math.max(0.25, Math.min(0.5, (4 * Math.abs(along)) / (Math.abs(across) || 1)));
}

// Brings the labels and bends of each edge into line with an end of the edge, so that it runs
// straight from that end and turns once, at the other: with the end that has fewer edges beside
// it on its node, which is the one nearer the middle of its side, or else with the other, and
// as near to that as what is beside them in their ranks leaves room. The other end may then move
// along its node to meet the line. Bends in ranks that hold nothing else are left to `straighten`.
// An edge with no one line that all of its labels and bends have room on has each brought into
// line with the nearest point above or below that is held in place.
function alignLabels(
  g: Graph,
  nodes: LNode[],
  xs: Float64Array,
  free: [Int32Array, Int32Array],
  opt: LayeredOptions,
  empty: Uint8Array | undefined
): void {
  const {
    n,
    real,
    maxRank,
    W,
    LEFT,
    RIGHT,
    KIND,
    RANK,
    EF,
    ET,
    EFD,
    ETD,
    succStart,
    succE,
    predStart,
    predE,
    layerStart,
    order,
    pos,
  } = g;
  if (n === real) return;
  const done = u8(n);
  const chain: number[] = [];
  const inPlace = (v: number): boolean =>
    KIND[v]! === KIND_LABEL || (KIND[v]! === KIND_DUMMY && !empty?.[RANK[v]!]);
  const choose = (x: number, upE: number, downE: number, lo: number, hi: number): number => {
    const u0 = EF[upE]!;
    const u1 = ET[downE]!;
    const upX = xs[u0]! + EFD[upE]!;
    const downX = xs[u1]! + ETD[downE]!;
    const upC = u0 < real && nodes[u0]!.kind === KIND_NODE ? free[1][u0]! : 0;
    const downC = u1 < real && nodes[u1]!.kind === KIND_NODE ? free[0][u1]! : 0;
    const upFirst = upC !== downC ? upC < downC : Math.abs(upX - x) <= Math.abs(downX - x);
    const first = upFirst ? upX : downX;
    const second = upFirst ? downX : upX;
    if (first >= lo && first <= hi) return first;
    if (second >= lo && second <= hi) return second;
    return Math.max(lo, Math.min(hi, first));
  };
  const bound = (v: number, dir: number): number => {
    const r = RANK[v]!;
    const s = layerStart[r]!;
    const i = s + pos[v]!;
    const left = dir < 0;
    if (left ? i <= s : i + 1 >= layerStart[r + 1]!) return left ? -Infinity : Infinity;
    const o = order[i + dir]!;
    const ko = KIND[o]!;
    let gap = opt.edgeSep / 2;
    if (ko === KIND_NODE) gap = (opt.nodeSep + opt.edgeSep) / 2;
    else if (ko === KIND[v]!) gap = opt.edgeSep;
    return xs[o]! - dir * ((left ? RIGHT[o]! : LEFT[o]!) + W[v]! / 2 + gap);
  };
  const alignEdge = (v: number): void => {
    let top = v;
    for (;;) {
      const u = EF[predE[predStart[top]!]!]!;
      if (!isDummy(KIND[u]!)) break;
      top = u;
    }
    let bottom = top;
    let lo = -Infinity;
    let hi = Infinity;
    chain.length = 0;
    for (let d = top; isDummy(KIND[d]!); d = ET[succE[succStart[d]!]!]!) {
      bottom = d;
      if (!inPlace(d)) continue;
      done[d] = 1;
      chain.push(d);
      lo = Math.max(lo, bound(d, -1));
      hi = Math.min(hi, bound(d, 1));
    }
    if (lo <= hi) {
      const x = choose(xs[chain[0]!]!, predE[predStart[top]!]!, succE[succStart[bottom]!]!, lo, hi);
      for (const d of chain) xs[d] = x;
      return;
    }
    for (const d of chain) {
      const least = bound(d, -1);
      const most = bound(d, 1);
      if (least <= most)
        xs[d] = choose(
          xs[d]!,
          follow(g, empty, predE[predStart[d]!]!, 0),
          follow(g, empty, succE[succStart[d]!]!, 1),
          least,
          most
        );
    }
  };
  for (let r = 1; r < maxRank; r++) {
    for (let i = layerStart[r]!, iEnd = layerStart[r + 1]!; i < iEnd; i++) {
      const v = order[i]!;
      if (!done[v]! && inPlace(v)) alignEdge(v);
    }
  }
}

// Once the nodes have their places, moves an end along its side when that lets its edge run
// straight: when the point the edge runs to, or some part of the side it runs to, is in line
// with the end's own side. Any other end leans towards the point its edge runs to, where its
// side is long enough, and an end with a side to itself stays in the middle. On a group, the
// ends keep clear of the points where other edges pass through its border.
type SettleCtx = [
  Graph,
  LNode[],
  Float64Array,
  Uint8Array,
  Uint8Array,
  [Int32Array, Int32Array],
  Uint8Array | undefined,
  Float64Array,
  Int32Array,
  boolean,
];

function wantedOffset(ctx: SettleCtx, e0: number, s: Side): number {
  const [g, nodes, xs, EFK, ETK, free, empty, , , again] = ctx;
  const { side, v, span } = s;
  if (free[side]![v]! < 2) return 0;
  const { real, W, EF, ET, EFD, ETD, M } = g;
  const e = empty ? follow(g, empty, e0, side) : e0;
  const u = side === 0 ? EF[e]! : ET[e]!;
  const point = side === 0 ? xs[u]! + EFD[e]! : xs[u]! + ETD[e]!;
  const xv = xs[v]!;
  const halfSpan = span / 2;
  if (again && Math.abs(point - xv) <= halfSpan + IN_LINE)
    return Math.max(-halfSpan, Math.min(halfSpan, point - xv));
  let middle = point;
  let width = 0;
  if (
    u < real &&
    nodes[u]!.kind === KIND_NODE &&
    (side === 0 ? EFK : ETK)[e]! !== END_HELD &&
    free[1 - side]![u]! >= 2
  ) {
    width = Math.max(0, Math.min(nodes[u]!.span, W[u]!));
    if (width > 0) middle = xs[u]!;
  }
  const lo = Math.max(xv - halfSpan, middle - width / 2);
  const hi = Math.min(xv + halfSpan, middle + width / 2);
  if (lo > hi + IN_LINE) {
    const lean = Math.max(0, halfSpan - M.leanClear);
    return Math.max(-lean, Math.min(lean, point - xv));
  }
  const place = (xv * width + middle * span) / (width + span);
  return Math.max(lo, Math.min(hi, place)) - xv;
}

function fitIsotonicRun(
  ctx: SettleCtx,
  s: Side,
  k: number,
  size: number,
  lo: number,
  hi: number
): boolean {
  const [g, , , , , , , sum, count] = ctx;
  const { side, ids, room } = s;
  const dx = side === 0 ? g.ETD : g.EFD;
  let len = 0;
  let before = 0;
  for (let j = 0; j < size; j++) {
    if (j > 0) before += room[k + j]!;
    sum[len] = wantedOffset(ctx, ids[k + j]!, s) - before;
    count[len] = 1;
    len++;
    let together = j > 0 && room[k + j]! === 0;
    while (
      len > 1 &&
      (together || sum[len - 2]! / count[len - 2]! > sum[len - 1]! / count[len - 1]!)
    ) {
      together = false;
      len--;
      sum[len - 1]! += sum[len]!;
      count[len - 1]! += count[len]!;
    }
  }
  const total = before;
  let j = 0;
  before = 0;
  let moved = false;
  for (let b = 0; b < len; b++) {
    const cb = count[b]!;
    const avg = cb === 1 ? sum[b]! : sum[b]! / cb;
    const level = hi - total < lo ? (lo + hi - total) / 2 : Math.max(lo, Math.min(hi - total, avg));
    for (let c = 0; c < cb; c++, j++) {
      if (j > 0) before += room[k + j]!;
      const id = ids[k + j]!;
      if (Math.abs(dx[id]! - level - before) > 0.01) moved = true;
      dx[id] = level + before;
    }
  }
  return moved;
}

function settle(
  g: Graph,
  nodes: LNode[],
  xs: Float64Array,
  EFK: Uint8Array,
  ETK: Uint8Array,
  free: [Int32Array, Int32Array],
  empty: Uint8Array | undefined,
  sides: Side[]
): void {
  if (sides.length === 0) return;
  const { EFD, ETD, M } = g;
  let maxIds = 1;
  for (const s of sides) if (s.ids.length > maxIds) maxIds = s.ids.length;
  const ctx: SettleCtx = [g, nodes, xs, EFK, ETK, free, empty, f64p(maxIds), i32p(maxIds), false];

  for (let pass = 0, moved = true; moved && pass < 6; pass++) {
    moved = false;
    ctx[9] = pass > 0;
    for (const s of sides) {
      const { side, span, ids, all } = s;
      const half = span / 2;
      if (all === ids) {
        if (fitIsotonicRun(ctx, s, 0, ids.length, -half, half)) moved = true;
        continue;
      }
      const dx = side === 0 ? ETD : EFD;
      const kinds = side === 0 ? ETK : EFK;
      let k = 0;
      let lo = -half;
      for (let i = 0; i <= all.length; i++) {
        const held = i < all.length && kinds[all[i]!]! === END_HELD;
        if (i < all.length && !held) continue;
        let size = 0;
        for (let j = i - 1; j >= 0 && kinds[all[j]!]! !== END_HELD; j--) size++;
        const hi = held ? dx[all[i]!]! - M.portPitch : half;
        if (size > 0 && fitIsotonicRun(ctx, s, k, size, lo, hi)) moved = true;
        k += size;
        if (held) lo = dx[all[i]!]! + M.portPitch;
      }
    }
  }
}

// Brings edges that are nearly straight into line, by moving a node or bend a little across the
// flow along with everything it is in line with already, where the nodes beside them leave room.
// What is in line stays in line, so each move leaves one more edge straight.
function snap(
  g: Graph,
  xs: Float64Array,
  empty: Uint8Array | undefined,
  opt: LayeredOptions
): void {
  const { n, KIND, RANK, EF, ET, EFD, ETD, layerStart, order, pos, M } = g;
  const segCount = g.segCount ?? EF.length;
  if (segCount === 0) return;
  let a = EF;
  let b = ET;
  let da = EFD;
  let db = ETD;
  let ec = segCount;
  if (empty) {
    a = i32p(segCount);
    b = i32p(segCount);
    da = f64p(segCount);
    db = f64p(segCount);
    ec = 0;
    for (let e = 0; e < segCount; e++) {
      const u = EF[e]!;
      if (KIND[u]! === KIND_DUMMY && empty[RANK[u]!]! === 1) continue;
      const f = follow(g, empty, e, 1);
      a[ec] = u;
      b[ec] = ET[f]!;
      da[ec] = EFD[e]!;
      db[ec] = ETD[f]!;
      ec++;
    }
  }
  let hasNear = false;
  for (let k = 0; k < ec; k++) {
    const d = Math.abs(xs[b[k]!]! + db[k]! - xs[a[k]!]! - da[k]!);
    if (d >= 0.01 && d <= M.bendSnap) {
      hasNear = true;
      break;
    }
  }
  if (!hasNear) return;
  const off = (k: number): number => xs[b[k]!]! + db[k]! - xs[a[k]!]! - da[k]!;
  const block = i32p(n);
  const members: number[][] = new Array<number[]>(n);
  for (let i = 0; i < n; i++) {
    block[i] = i;
    members[i] = [i];
  }
  const join = (x: number, y: number): void => {
    let keep = block[x]!;
    let drop = block[y]!;
    if (keep === drop) return;
    if (members[keep]!.length < members[drop]!.length) {
      const t = keep;
      keep = drop;
      drop = t;
    }
    const list = members[keep]!;
    for (const v of members[drop]!) {
      block[v] = keep;
      list.push(v);
    }
    members[drop] = [];
  };
  const roomTo = (id: number, v: number, w: number, side: number, shift: number): boolean =>
    block[w]! === id ||
    !(
      side * (xs[w]! - xs[v]! - shift) <
      halfRoom(g, opt, v, side) + halfRoom(g, opt, w, -side) - 0.01
    );
  const shiftBlock = (id: number, shift: number, d: number): boolean => {
    const list = members[id]!;
    if (Math.abs(d) > M.snap && list.some((v) => KIND[v]! !== KIND_DUMMY)) return false;
    for (const v of list) {
      const start = layerStart[RANK[v]!]!;
      const end = layerStart[RANK[v]! + 1]!;
      const i = start + pos[v]!;
      if (
        (i > start && !roomTo(id, v, order[i - 1]!, -1, shift)) ||
        (i + 1 < end && !roomTo(id, v, order[i + 1]!, 1, shift))
      )
        return false;
    }
    for (const v of list) xs[v]! += shift;
    return true;
  };
  const near: number[] = [];
  for (let k = 0; k < ec; k++) {
    const d = Math.abs(off(k));
    if (d < 0.01) join(a[k]!, b[k]!);
    else if (d <= M.bendSnap) near.push(k);
  }
  near.sort((x, y) => Math.abs(off(x)) - Math.abs(off(y)) || x - y);
  for (const k of near) {
    const d = off(k);
    if (Math.abs(d) < 0.01) {
      join(a[k]!, b[k]!);
      continue;
    }
    const upper = block[a[k]!]!;
    const lower = block[b[k]!]!;
    if (Math.abs(d) > M.bendSnap || upper === lower) continue;
    const first = members[upper]!.length <= members[lower]!.length ? upper : lower;
    const second = first === upper ? lower : upper;
    if (
      shiftBlock(first, first === upper ? d : -d, d) ||
      shiftBlock(second, second === upper ? d : -d, d)
    )
      join(a[k]!, b[k]!);
  }
}

function nearCurves(
  from: Float64Array,
  to: Float64Array,
  a: number,
  b: number,
  h: number,
  limit: number
): boolean {
  const sample = (k: number, out: Float64Array): void => {
    const fk = from[k]!;
    const dx = to[k]! - fk;
    const c = ease(dx, h);
    for (let i = 0; i <= SAMPLES; i++) {
      const t = i / SAMPLES;
      const u = 1 - t;
      out[2 * i] = fk + dx * t * t * (3 - 2 * t);
      out[2 * i + 1] = h * (3 * c * t * u * u + 3 * (1 - c) * t * t * u + t * t * t);
    }
  };
  const reaches = (pts: Float64Array, line: Float64Array): boolean => {
    // Allow rounding error in the cheap distance check before calling Math.hypot.
    const bound = limit * limit * (1 + 1e-9);
    for (let i = 0; i <= SAMPLES; i++) {
      const px = pts[2 * i]!;
      const py = pts[2 * i + 1]!;
      for (let j = 0; j < SAMPLES; j++) {
        const lx = line[2 * j]!;
        const ly = line[2 * j + 1]!;
        const dx = line[2 * j + 2]! - lx;
        const dy = line[2 * j + 3]! - ly;
        const t = Math.max(
          0,
          Math.min(1, ((px - lx) * dx + (py - ly) * dy) / (dx * dx + dy * dy || 1))
        );
        const ex = px - lx - t * dx;
        const ey = py - ly - t * dy;
        if (ex * ex + ey * ey < bound && Math.hypot(ex, ey) < limit) return true;
      }
    }
    return false;
  };
  sample(a, LINE_A);
  sample(b, LINE_B);
  return reaches(LINE_A, LINE_B) || reaches(LINE_B, LINE_A);
}

type TrackBuffers = [
  group: Int32Array,
  seq: Int32Array,
  waiting: Int32Array,
  placed: Uint8Array,
  byLo: Int32Array,
  stamp: Int32Array,
  stampId: number,
  pairs: number[],
];

function nearPairs(
  list: number[],
  loHi: readonly [Float64Array, Float64Array],
  byLo: Int32Array,
  pad: number,
  pairs: number[]
): number[] {
  const [LO, HI] = loHi;
  const len = list.length;
  for (let i = 0; i < len; i++) byLo[i] = i;
  for (let i = 1; i < len; i++) {
    const idx = byLo[i]!;
    const lv = LO[list[idx]!]!;
    let j = i - 1;
    while (j >= 0 && LO[list[byLo[j]!]!]! > lv) {
      byLo[j + 1] = byLo[j]!;
      j--;
    }
    byLo[j + 1] = idx;
  }
  pairs.length = 0;
  for (let x = 0; x < len; x++) {
    const ix = byLo[x]!;
    const reach = HI[list[ix]!]! + pad;
    for (let y = x + 1; y < len; y++) {
      const iy = byLo[y]!;
      if (LO[list[iy]!]! > reach) break;
      const a = Math.min(ix, iy);
      pairs.push(a, ix + iy - a);
    }
  }
  return pairs;
}

function ufFind(group: Int32Array, i: number): number {
  while (group[i]! !== i) i = group[i] = group[group[i]!]!;
  return i;
}

function trackOverlap(
  p: Pieces,
  loHi: readonly [Float64Array, Float64Array],
  half: number,
  a: number,
  b: number
): boolean {
  const d = p.port[a]! || p.port[b]! ? half : -IN_LINE;
  return loHi[0][a]! < loHi[1][b]! + d && loHi[0][b]! < loHi[1][a]! + d;
}

function trackMates(p: Pieces, a: number, b: number): boolean {
  return Math.abs(p.from[a]! - p.from[b]!) < IN_LINE || Math.abs(p.to[a]! - p.to[b]!) < IN_LINE;
}

function trackCross(
  p: Pieces,
  loHi: readonly [Float64Array, Float64Array],
  half: number,
  a: number,
  b: number
): number {
  const d = p.port[a]! || p.port[b]! ? half : IN_LINE;
  const x0 = p.to[a]!;
  const x1 = p.from[b]!;
  return (
    (x0 >= loHi[0][b]! - d && x0 <= loHi[1][b]! + d ? 1 : 0) +
    (x1 >= loHi[0][a]! - d && x1 <= loHi[1][a]! + d ? 1 : 0)
  );
}

function weighPairs(
  p: Pieces,
  loHi: readonly [Float64Array, Float64Array],
  opts: readonly [number, number, boolean],
  list: number[],
  trackBuf: TrackBuffers
): [(number[] | undefined)[], (number[] | undefined)[]] {
  const count = list.length;
  const [half, pad] = opts;
  const [group, seq, waiting, placed, byLo] = trackBuf;
  const clashes = new Array<number[] | undefined>(count);
  const above = new Array<number[] | undefined>(count);
  const after = new Array<number[] | undefined>(count);
  waiting.fill(0, 0, count);
  placed.fill(0, 0, count);
  const pairs = nearPairs(list, loHi, byLo, pad, trackBuf[7]);
  for (let pi = 0; pi < pairs.length; pi += 2) {
    const i = pairs[pi]!;
    const j = pairs[pi + 1]!;
    const a = list[i]!;
    const b = list[j]!;
    const ov = trackOverlap(p, loHi, half, a, b);
    if (ov && !trackMates(p, a, b)) {
      (clashes[i] ??= []).push(j);
      (clashes[j] ??= []).push(i);
    }
    const ab = trackCross(p, loHi, half, a, b);
    const ba = trackCross(p, loHi, half, b, a);
    if (!ov && ab + ba === 0) continue;
    group[ufFind(group, i)] = ufFind(group, j);
    if (ab === ba) continue;
    const f = ab < ba ? i : j;
    const sc = ab < ba ? j : i;
    (above[sc] ??= []).push(f);
    (after[f] ??= []).push(sc);
    waiting[sc]!++;
  }
  for (let done = 0; done < count; done++) {
    let pick = -1;
    for (let i = 0; i < count; i++) {
      if (placed[i]!) continue;
      if (pick < 0 || waiting[i]! < waiting[pick]!) pick = i;
      if (waiting[i]! === 0) break;
    }
    placed[pick] = 1;
    seq[done] = pick;
    const afterPick = after[pick];
    if (afterPick) for (const next of afterPick) waiting[next]!--;
  }
  return [clashes, above];
}

// Gives the pieces of one gap in `list` their tracks, and each the number of tracks that the
// pieces it has to do with take between them, counting its own from the first of those.
function layTracks(
  p: Pieces,
  loHi: readonly [Float64Array, Float64Array],
  opts: readonly [number, number, boolean],
  list: number[],
  trackBuf: TrackBuffers
): number {
  const count = list.length;
  const { track, levels } = p;
  if (count === 0) return 0;
  if (count === 1) {
    track[list[0]!] = 0;
    levels[list[0]!] = 1;
    return 1;
  }
  const [LO, HI] = loHi;
  const [half, , curved] = opts;
  const [group, seq, waiting, , , stamp] = trackBuf;

  list.sort((a, b) => HI[b]! - LO[b]! - (HI[a]! - LO[a]!) || LO[a]! - LO[b]! || a - b);
  for (let i = 0; i < count; i++) group[i] = i;
  const weighed = count <= MAX_WEIGHED;
  let clashes: (number[] | undefined)[] | undefined;
  let above: (number[] | undefined)[] | undefined;
  if (weighed) [clashes, above] = weighPairs(p, loHi, opts, list, trackBuf);
  else for (let i = 0; i < count; i++) seq[i] = i;
  const onTrack: number[][] | undefined = weighed ? undefined : [];
  let rows = 0;
  for (let s = 0; s < count; s++) {
    const at = seq[s]!;
    const k = list[at]!;
    let t = 0;
    const aboveAt = above?.[at];
    if (aboveAt) {
      for (const prev of aboveAt) {
        const ti = track[list[prev]!]!;
        if (ti >= t) t = ti + 1;
      }
    }
    const clashAt = weighed ? clashes![at] : undefined;
    if (clashAt) {
      const sid = ++trackBuf[6];
      for (const other of clashAt) {
        const ti = track[list[other]!]!;
        if (ti >= 0) stamp[ti] = sid;
      }
      while (stamp[t]! === sid) t++;
    } else if (onTrack) {
      while (
        onTrack[t]?.some(
          (other) => trackOverlap(p, loHi, half, k, other) && !trackMates(p, k, other)
        )
      )
        t++;
      (onTrack[t] ??= []).push(k);
    }
    track[k] = t;
    if (t >= rows) rows = t + 1;
  }
  waiting.fill(rows, 0, count);
  seq.fill(-1, 0, count);
  for (let i = 0; i < count; i++) {
    const root = ufFind(group, i);
    const ti = track[list[i]!]!;
    if (ti < waiting[root]!) waiting[root] = ti;
    if (ti > seq[root]!) seq[root] = ti;
  }
  for (let i = 0; i < count; i++) {
    const root = ufFind(group, i);
    const li = list[i]!;
    levels[li] = seq[root]! - waiting[root]! + 1;
    if (curved) track[li]! -= waiting[root]!;
  }
  return rows;
}

type CurvedState = readonly [
  Int32Array,
  Float64Array,
  Float64Array,
  Uint8Array,
  Uint8Array,
  number[],
  LayoutMetrics,
];

function assignCurvedRank(
  pieces: Pieces,
  loHi: readonly [Float64Array, Float64Array],
  opts: readonly [number, number, boolean],
  rankAll: readonly [number, number[]],
  trackBuf: TrackBuffers,
  st: CurvedState
): void {
  const [r, all] = rankAll;
  const { from, to, track, levels, wide } = pieces;
  const [LO, HI] = loHi;
  const [half, pad] = opts;
  const [trackCount, room, tall, inLevel, inBeside, rankPairs, M] = st;
  const len = all.length;
  if (len < 2 || len > MAX_WEIGHED) return;
  const far = all.filter((k) => wide[k]! === 1);
  let levelCount = 0;
  if (far.length >= 2) {
    layTracks(pieces, loHi, opts, far, trackBuf);
    for (const k of far) {
      if (levels[k]! > 1) {
        inLevel[k] = 1;
        levelCount++;
      }
      track[k] = -1;
      levels[k] = 0;
    }
  }
  const pairs = nearPairs(all, loHi, trackBuf[4], pad, rankPairs);
  const curveH = Math.max(room[r]! / 2, room[r]! - 2 * M.levelLead);
  for (let pi = 0; pi < pairs.length; pi += 2) {
    const a = all[pairs[pi]!]!;
    const b = all[pairs[pi + 1]!]!;
    if (
      (inLevel[a]! && inLevel[b]!) ||
      !trackOverlap(pieces, loHi, half, a, b) ||
      trackMates(pieces, a, b) ||
      from[a]! < to[a]! !== from[b]! < to[b]!
    )
      continue;
    if (
      nearCurves(
        from,
        to,
        a,
        b,
        curveH,
        wide[a]! === 1 || wide[b]! === 1 ? M.levelClear : M.levelTouch
      )
    ) {
      levelCount += 1 - inLevel[a]! + (1 - inLevel[b]!);
      inLevel[a] = 1;
      inLevel[b] = 1;
    }
  }
  if (levelCount === 0) return;
  let crossing = 0;
  let alongside = 0;
  for (let pi = 0; pi < pairs.length; pi += 2) {
    const a = all[pairs[pi]!]!;
    const b = all[pairs[pi + 1]!]!;
    const aLvl = inLevel[a]! === 1;
    const bLvl = inLevel[b]! === 1;
    if (aLvl && bLvl) {
      if (!trackOverlap(pieces, loHi, half, a, b)) continue;
      if (from[a]! < to[a]! !== from[b]! < to[b]!) crossing++;
      else if (!trackMates(pieces, a, b)) alongside++;
    } else if (
      (aLvl || bLvl) &&
      (trackOverlap(pieces, loHi, half, a, b) ||
        trackCross(pieces, loHi, half, a, b) + trackCross(pieces, loHi, half, b, a) > 0)
    ) {
      inBeside[a] = 1;
      inBeside[b] = 1;
    }
  }
  if (crossing > alongside) {
    let tr = tall[r]!;
    for (let i = 0; i < len; i++) tr = Math.max(tr, (HI[all[i]!]! - LO[all[i]!]!) * CROSSED_SLOPE);
    tall[r] = tr;
    return;
  }
  const members = all.filter((k) => inLevel[k]! || (wide[k]! !== 1 && inBeside[k]!));
  layTracks(pieces, loHi, opts, members, trackBuf);
  let most = 0;
  for (const k of members) if (levels[k]! > most) most = levels[k]!;
  trackCount[r] = most;
}

// Gives every piece that does not run straight down a track across its gap, and counts the
// tracks of each gap.
function assignTracks(
  pieces: Pieces,
  trackCount: Int32Array,
  curved: boolean,
  room: Float64Array,
  tall: Float64Array,
  M: LayoutMetrics
): void {
  const { from, to, rank, track, port, count: total } = pieces;
  if (total === 0) return;
  track.fill(-1, 0, total);
  const half = M.trackPitch / 2;
  const pad = Math.max(4 * IN_LINE, half);
  const rankCount = trackCount.length;
  const byRank: (number[] | undefined)[] = new Array<number[] | undefined>(rankCount);
  let maxLen = 0;
  for (let k = 0; k < total; k++) {
    if (Math.abs(from[k]! - to[k]!) < (port[k]! ? 1e-9 : IN_LINE)) continue;
    const rk = rank[k]!;
    let list = byRank[rk];
    if (!list) byRank[rk] = list = [];
    list.push(k);
    if (list.length > maxLen) maxLen = list.length;
  }
  if (maxLen < (curved ? 2 : 1)) return;
  const LO = f64p(total);
  const HI = f64p(total);
  for (let k = 0; k < total; k++) {
    LO[k] = Math.min(from[k]!, to[k]!);
    HI[k] = Math.max(from[k]!, to[k]!);
  }
  const loHi = [LO, HI] as const;
  const opts = [half, pad, curved] as const;
  const trackBuf: TrackBuffers = [
    i32p(maxLen),
    i32p(maxLen),
    i32p(maxLen),
    u8(maxLen),
    i32p(maxLen),
    i32p(maxLen + 1, 1),
    0,
    [],
  ];
  const st: CurvedState | undefined = curved
    ? [trackCount, room, tall, u8(total), u8(total), [], M]
    : undefined;
  for (let r = 0; r < rankCount; r++) {
    const all = byRank[r];
    if (!all) continue;
    if (st) assignCurvedRank(pieces, loHi, opts, [r, all], trackBuf, st);
    else trackCount[r] = layTracks(pieces, loHi, opts, all, trackBuf);
  }
}

// Moves the bends in ranks that hold only bends onto the straight line between the nearest points
// of their edges that are held in place, and marks the ones that can be left out of the route.
// `firstDummy` and `span` give each edge's run of bends, one in every rank. `sep` is the room
// kept between the bends of twin edges, or 0 to leave those out as well.
function straighten(
  g: Graph,
  xs: Float64Array,
  empty: Uint8Array,
  firstDummy: Int32Array,
  span: Int32Array,
  sep: number,
  onLine: Uint8Array
): void {
  const { n, maxRank, EF, ET, EFD, ETD, succStart, succE, predStart, predE, layerStart, order } = g;
  const want = f64p(n);
  // The points that each bend's edge runs between, across the ranks that hold only bends.
  const from = f64p(n);
  const to = f64p(n);
  for (let ei = 0; ei < firstDummy.length; ei++) {
    const d0 = firstDummy[ei]!;
    if (d0 < 0) continue;
    const end = d0 + span[ei]! - 1;
    // A bend's rank is its place in the run, counted from the rank after the edge's first node.
    const base = g.RANK[d0]!;
    for (let d = d0; d < end; d++) {
      if (!empty[base + d - d0]!) continue;
      let last = d;
      while (last + 1 < end && empty[base + last + 1 - d0]!) last++;
      const above = predE[predStart[d]!]!;
      const below = succE[succStart[last]!]!;
      const x0 = xs[EF[above]!]! + EFD[above]!;
      const x1 = xs[ET[below]!]! + ETD[below]!;
      const steps = last - d + 2;
      for (let k = d; k <= last; k++) {
        want[k] = x0 + ((x1 - x0) * (k - d + 1)) / steps;
        from[k] = x0;
        to[k] = x1;
      }
      d = last;
    }
  }

  // Nothing in such a rank is in a bend's way, so each one goes onto its line and out of the
  // route. Only twins stay: bends of edges that run between the same two points, which would
  // otherwise be drawn as one. They take places a little apart, around the line.
  const twins: number[] = [];
  for (let r = 1; r < maxRank; r++) {
    if (!empty[r]!) continue;
    const s = layerStart[r]!;
    const end = layerStart[r + 1]!;
    const row = Array.from(order.subarray(s, end)).sort(
      (a, b) => from[a]! - from[b]! || to[a]! - to[b]! || a - b
    );
    for (let i = 0; i < row.length; ) {
      twins.length = 0;
      const ri = row[i]!;
      let j = i;
      for (
        ;
        j < row.length &&
        Math.abs(from[row[j]!]! - from[ri]!) < TWIN &&
        Math.abs(to[row[j]!]! - to[ri]!) < TWIN;
        j++
      )
        twins.push(row[j]!);
      // The twins keep the order the rank gave them, so that two edges do not swap sides on the way.
      twins.sort((a, b) => g.pos[a]! - g.pos[b]!);
      for (let k = 0; k < twins.length; k++) {
        const d = twins[k]!;
        xs[d] = want[d]! + (k - (twins.length - 1) / 2) * sep;
        if (twins.length === 1 || sep === 0) onLine[d] = 1;
      }
      i = j;
    }
  }
}

// In a rank that holds labels and bends but no nodes, a bend is there to take its edge straight
// through between the labels. Where the edge would pass clear of every label anyway, the bend
// is left out, and the edge turns in the whole height between the ranks on either side.
function pastLabels(
  g: Graph,
  xs: Float64Array,
  firstDummy: Int32Array,
  span: Int32Array,
  clear: number,
  onLine: Uint8Array
): void {
  const {
    maxRank,
    W,
    KIND,
    RANK,
    EF,
    ET,
    EFD,
    ETD,
    succStart,
    succE,
    predStart,
    predE,
    layerStart,
    order,
  } = g;
  const labelled = u8(maxRank + 1);
  let any = false;
  for (let r = 1; r < maxRank; r++) {
    if (portOnly(g, r, KIND_LABEL)) {
      labelled[r] = 1;
      any = true;
    }
  }
  if (!any) return;
  for (let ei = 0; ei < firstDummy.length; ei++) {
    const d0 = firstDummy[ei]!;
    if (d0 < 0) continue;
    for (let d = d0, end = d0 + span[ei]! - 1; d < end; d++) {
      if (KIND[d]! !== KIND_DUMMY || !labelled[RANK[d]!]!) continue;
      // The points on either side that the edge is held at, past any bends already left out.
      let first = d;
      let last = d;
      while (first > d0 && onLine[first - 1]!) first--;
      while (last + 1 < end && onLine[last + 1]!) last++;
      const above = predE[predStart[first]!]!;
      const below = succE[succStart[last]!]!;
      const from = xs[EF[above]!]! + EFD[above]!;
      const to = xs[ET[below]!]! + ETD[below]!;
      const lo = Math.min(from, to) - clear;
      const hi = Math.max(from, to) + clear;
      let free = true;
      const r = RANK[d]!;
      for (let i = layerStart[r]!; free && i < layerStart[r + 1]!; i++) {
        const label = order[i]!;
        if (
          KIND[label]! === KIND_LABEL &&
          xs[label]! + W[label]! / 2 > lo &&
          xs[label]! - W[label]! / 2 < hi
        )
          free = false;
      }
      if (!free) continue;
      onLine[d] = 1;
      // The bends left out between the two points lie on the line between them.
      const steps = last - first + 2;
      for (let k = first; k <= last; k++) xs[k] = from + ((to - from) * (k - first + 1)) / steps;
    }
  }
}

function insertGroupOrder(
  order: Int32Array,
  s: number,
  e: number,
  same: boolean,
  key: Float64Array,
  compare: (a: number, b: number) => number
): boolean {
  let moved = false;
  if (same) {
    for (let i = s + 1; i < e; i++) {
      const item = order[i]!;
      const ki = key[item]!;
      let j = i - 1;
      while (j >= s && ki < key[order[j]!]!) {
        order[j + 1] = order[j]!;
        j--;
        moved = true;
      }
      order[j + 1] = item;
    }
    return moved;
  }
  for (let i = s + 1; i < e; i++) {
    const item = order[i]!;
    let j = i - 1;
    while (j >= s && compare(item, order[j]!) < 0) {
      order[j + 1] = order[j]!;
      j--;
      moved = true;
    }
    order[j + 1] = item;
  }
  return moved;
}

// Keep groups contiguous, ordering each by its mean key. Exported for tests.
export function groupArranger(
  n: number,
  layerStart: Int32Array,
  order: Int32Array,
  pos: Int32Array,
  GRP: Int32Array | undefined,
  groupParent: Int32Array | undefined
): (r: number, key: Float64Array) => boolean {
  if (!GRP) return () => false;
  const groups = groupParent ? groupParent.length : 0;
  const depth = i32(groups);
  for (let gr = 0; gr < groups; gr++) for (let p = gr; p >= 0; p = groupParent![p]!) depth[gr]!++;
  const groupSum = f64(groups);
  const groupMean = f64(groups);
  const groupCount = i32(groups);
  const groupFirst = i32(groups);
  const touched = i32(groups);
  let curKey: Float64Array;
  let curS = 0;
  // Compare siblings in their nearest common group; group items use n + group ID.
  const compare = (a: number, b: number): number => {
    let ca = GRP[a]!;
    let cb = GRP[b]!;
    if (ca === cb) return curKey[a]! - curKey[b]! || pos[a]! - pos[b]!;
    let ia = a;
    let ib = b;
    let da = ca < 0 ? 0 : depth[ca]!;
    let db = cb < 0 ? 0 : depth[cb]!;
    for (; da > db; da--) {
      ia = n + ca;
      ca = groupParent![ca]!;
    }
    for (; db > da; db--) {
      ib = n + cb;
      cb = groupParent![cb]!;
    }
    while (ca !== cb) {
      ia = n + ca;
      ca = groupParent![ca]!;
      ib = n + cb;
      cb = groupParent![cb]!;
    }
    return (
      (ia >= n ? groupMean[ia - n]! : curKey[ia]!) - (ib >= n ? groupMean[ib - n]! : curKey[ib]!) ||
      (ia >= n ? groupFirst[ia - n]! : curS + pos[ia]!) -
        (ib >= n ? groupFirst[ib - n]! : curS + pos[ib]!)
    );
  };
  return (r: number, key: Float64Array): boolean => {
    const s = layerStart[r]!;
    const e = layerStart[r + 1]!;
    const len = e - s;
    if (len < 2) {
      if (len === 1) pos[order[s]!] = 0;
      return false;
    }
    const g0 = GRP[order[s]!]!;
    let same = true;
    let odd = false;
    for (let i = s; i < e; i++) {
      const v = order[i]!;
      if (GRP[v]! !== g0) same = false;
      if (key[v]! - key[v]! !== 0 || pos[v]! !== i - s) odd = true;
    }
    if (!same) {
      let tc = 0;
      for (let i = s; i < e; i++) {
        const v = order[i]!;
        const kv = key[v]!;
        for (let gr = GRP[v]!; gr >= 0; gr = groupParent![gr]!) {
          if (groupCount[gr]! === 0) {
            groupFirst[gr] = i;
            groupSum[gr] = 0;
            touched[tc++] = gr;
          }
          groupSum[gr]! += kv;
          groupCount[gr]!++;
        }
      }
      for (let t = 0; t < tc; t++) {
        const gr = touched[t]!;
        const m = groupSum[gr]! / groupCount[gr]!;
        groupMean[gr] = m;
        groupCount[gr] = 0;
        if (m - m !== 0) odd = true;
      }
    }
    curKey = key;
    curS = s;
    if (!odd && len <= 24) {
      if (!insertGroupOrder(order, s, e, same, key, compare)) return false;
    } else {
      let k = s + 1;
      if (!odd) while (k < e && compare(order[k - 1]!, order[k]!) < 0) k++;
      if (!odd && k === e) return false;
      order.set(Array.from(order.subarray(s, e)).sort(compare), s);
    }
    for (let i = s; i < e; i++) pos[order[i]!] = i - s;
    return true;
  };
}

// The pairs out of order in `targets[0..t)`: the crossings in a gap between two ranks, where
// `places` is how many places its ends may take in the lower rank. Few ends are counted pair by
// pair, more with an accumulator tree, which `tree` (at least `places + 1` long) holds.
// Exported for tests.
export function crossed(targets: Int32Array, t: number, places: number, tree: Int32Array): number {
  if (t < 2) return 0;
  let total = 0;
  if (t <= FEW_ENDS) {
    let max = targets[0]!;
    for (let a = 1; a < t; a++) {
      const x = targets[a]!;
      if (x >= max) {
        max = x;
        continue;
      }
      for (let b = 0; b < a; b++) if (targets[b]! > x) total++;
    }
    return total;
  }
  tree.fill(0, 1, places + 1);
  let max = -1;
  for (let k = 0; k < t; k++) {
    const x = targets[k]!;
    const rev = places - x;
    if (x < max) {
      for (let i = rev - 1; i > 0; i &= i - 1) total += tree[i]!;
    } else {
      max = x;
    }
    for (let i = rev; i <= places; i += i & -i) tree[i]!++;
  }
  return total;
}

function offsetCounter(g: Graph, targets: Int32Array, tree: Int32Array): () => number {
  const { n, maxRank, EF, EFD, ETD, succStart, succE, predStart, predE, layerStart, order } = g;
  const segCount = g.segCount ?? EF.length;
  const place = i32p(segCount);
  const placeIn = i32p(segCount, 1);
  const places = i32p(n);
  const leaving = i32p(segCount);
  copyN(leaving, succE, segCount);
  const mixed = u8(n);
  const arriving = i32p(segCount);
  copyN(arriving, predE, segCount);
  const byOffset = (list: Int32Array, from: number, to: number, dx: Float64Array): boolean => {
    for (let k = from + 1; k < to; k++) {
      if (dx[list[k]!]! === dx[list[from]!]!) continue;
      list.subarray(from, to).sort((a, b) => dx[a]! - dx[b]!);
      return true;
    }
    return false;
  };
  for (let v = 0; v < n; v++) {
    places[v] = 1;
    if (byOffset(arriving, predStart[v]!, predStart[v + 1]!, ETD)) {
      for (let k = predStart[v]! + 1; k < predStart[v + 1]!; k++) {
        if (ETD[arriving[k]!]! !== ETD[arriving[k - 1]!]!) places[v]!++;
        placeIn[arriving[k]!] = places[v]! - 1;
      }
    }
    if (byOffset(leaving, succStart[v]!, succStart[v + 1]!, EFD)) mixed[v] = 1;
  }
  return function countOffsetCrossings(): number {
    let total = 0;
    for (let r = 0; r < maxRank; r++) {
      const rStart = layerStart[r]!;
      const rEnd = layerStart[r + 1]!;
      let next = 0;
      for (let i = rEnd, iEnd = layerStart[r + 2]!; i < iEnd; i++) {
        const v = order[i]!;
        for (let k = predStart[v]!, kEnd = predStart[v + 1]!; k < kEnd; k++)
          place[predE[k]!] = next + placeIn[predE[k]!]!;
        next += places[v]!;
      }
      if (next < 2) continue;
      let t = 0;
      for (let i = rStart; i < rEnd; i++) {
        const v = order[i]!;
        const from = succStart[v]!;
        const to = succStart[v + 1]!;
        const t0 = t;
        for (let k = from; k < to; k++) targets[t++] = place[leaving[k]!]!;
        if (t - t0 < 2) continue;
        const mv = mixed[v]!;
        if (!mv && t - t0 > 12) {
          targets.subarray(t0, t).sort();
          continue;
        }
        for (let a = t0 + 1; a < t; a++) {
          const item = targets[a]!;
          const dx = mv ? EFD[leaving[from + a - t0]!]! : 0;
          let b = a - 1;
          while (b >= t0 && (!mv || EFD[leaving[from + b - t0]!]! === dx) && targets[b]! > item) {
            targets[b + 1] = targets[b]!;
            b--;
          }
          targets[b + 1] = item;
        }
      }
      if (t > 1) total += crossed(targets, t, next, tree);
    }
    return total;
  };
}

function countPlainCrossings(
  g: Graph,
  targets: Int32Array,
  tree: Int32Array,
  succTarget: Int32Array
): number {
  const { maxRank, succStart, layerStart, order, pos } = g;
  let total = 0;
  for (let r = 0; r < maxRank; r++) {
    const rStart = layerStart[r]!;
    const rEnd = layerStart[r + 1]!;
    const southLen = layerStart[r + 2]! - rEnd;
    if (southLen < 2) continue;
    let t = 0;
    let max = -1;
    let inv = false;
    for (let i = rStart; i < rEnd; i++) {
      const v = order[i]!;
      const from = succStart[v]!;
      const to = succStart[v + 1]!;
      if (to === from) continue;
      if (to - from === 1) {
        const p = pos[succTarget[from]!]!;
        targets[t++] = p;
        if (p < max) inv = true;
        else max = p;
        continue;
      }
      const t0 = t;
      for (let k = from; k < to; k++) targets[t++] = pos[succTarget[k]!]!;
      const big = t - t0 > 12;
      if (big) targets.subarray(t0, t).sort();
      for (let a = big ? t : t0 + 1; a < t; a++) {
        const item = targets[a]!;
        let b = a - 1;
        while (b >= t0 && targets[b]! > item) {
          targets[b + 1] = targets[b]!;
          b--;
        }
        targets[b + 1] = item;
      }
      if (targets[t0]! < max) inv = true;
      const last = targets[t - 1]!;
      if (last > max) max = last;
    }
    if (inv) total += crossed(targets, t, southLen, tree);
  }
  return total;
}

type CrossAdj = readonly [
  Int32Array,
  Int32Array,
  Float64Array | undefined,
  Float64Array | undefined,
];

function transposePass(cx: SweepCtx): void {
  const [g, nodes, adj, , , , pinned] = cx;
  const { real, maxRank, predStart, succStart, layerStart, order, pos, fixed, GRP } = g;
  const saved = (side: 0 | 1, a: number, b: number): number => {
    const starts = side ? succStart : predStart;
    const list = adj[side];
    const off = adj[side + 2];
    let c = 0;
    for (let k = starts[a]!, a1 = starts[a + 1]!; k < a1; k++) {
      const x = pos[list[k]!]! + (off ? off[k]! : 0);
      for (let j = starts[b]!, b1 = starts[b + 1]!; j < b1; j++) {
        const y = pos[list[j]!]! + (off ? off[j]! : 0);
        if (x > y) c++;
        else if (y > x) c--;
      }
    }
    return c;
  };
  setPositions(g);
  for (let pass = 0; pass < 8; pass++) {
    let improved = false;
    for (let r = 0; r <= maxRank; r++) {
      if (fixed[r]!) continue;
      const s = layerStart[r]!;
      for (let i = s, last = layerStart[r + 1]! - 1; i < last; i++) {
        const a = order[i]!;
        const b = order[i + 1]!;
        if (pinned && (a < real ? nodes[a]!.pin : 0) !== (b < real ? nodes[b]!.pin : 0)) continue;
        if (GRP && GRP[a]! !== GRP[b]!) continue;
        if (saved(0, a, b) + saved(1, a, b) <= 0) continue;
        order[i] = b;
        order[i + 1] = a;
        pos[b] = i - s;
        pos[a] = i + 1 - s;
        improved = true;
      }
    }
    if (!improved) break;
  }
}

type SweepCtx = readonly [
  Graph,
  LNode[],
  CrossAdj,
  Float64Array,
  Int32Array,
  Int32Array,
  boolean,
  ((r: number, key: Float64Array) => boolean) | undefined,
];

function meanPos(
  from: number,
  to: number,
  list: Int32Array,
  pos: Int32Array,
  off: Float64Array | undefined
): number {
  const deg = to - from;
  if (deg === 1) return off ? pos[list[from]!]! + off[from]! : pos[list[from]!]!;
  let sum = 0;
  if (off) {
    for (let k = from; k < to; k++) {
      sum += pos[list[k]!]!;
      sum += off[k]!;
    }
  } else {
    for (let k = from; k < to; k++) sum += pos[list[k]!]!;
  }
  return sum / deg;
}

function sweepPass(cx: SweepCtx, down: boolean, biasRight: boolean): boolean {
  const [g, nodes, adj, bary, moving, spare, pinned, arrange] = cx;
  const { real, maxRank, predStart, succStart, layerStart, order, pos, fixed, GRP } = g;
  const starts = down ? predStart : succStart;
  const list = down ? adj[0] : adj[1];
  const off = down ? adj[2] : adj[3];
  let changed = false;
  for (let step = 1; step <= maxRank; step++) {
    const r = down ? step : maxRank - step;
    const s = layerStart[r]!;
    const e = layerStart[r + 1]!;
    if (fixed[r]! || e - s < 2) continue;
    const adjLen = down ? s - layerStart[r - 1]! : layerStart[r + 2]! - e;
    let movable = 0;
    let prevB = -Infinity;
    let sorted = true;
    for (let i = s; i < e; i++) {
      const v = order[i]!;
      const from = starts[v]!;
      const to = starts[v + 1]!;
      const pin = pinned && v < real ? nodes[v]!.pin : 0;
      let bv: number;
      if (pin !== 0) {
        bv = pin * 1e9;
      } else if (to === from) {
        bary[v] = GRP ? ((i - s) * adjLen) / (e - s) : -1;
        continue;
      } else {
        bv = meanPos(from, to, list, pos, off);
      }
      bary[v] = bv;
      if (biasRight ? bv <= prevB : bv < prevB) sorted = false;
      prevB = bv;
      moving[movable++] = v;
    }
    if (arrange) {
      if (arrange(r, bary)) changed = true;
      continue;
    }
    if (sorted) continue;
    sortByBary(moving, movable, bary, biasRight, spare);
    for (let i = s, k = 0; i < e; i++) {
      if (bary[order[i]!]! === -1) continue;
      const v = moving[k++]!;
      order[i] = v;
      pos[v] = i - s;
    }
    changed = true;
  }
  return changed;
}

function countOutOfOrder({ maxRank, real, layerStart, order }: Graph): number {
  let total = 0;
  for (let r = 0; r <= maxRank; r++) {
    const end = layerStart[r + 1]!;
    for (let i = layerStart[r]!; i < end; i++) {
      const oi = order[i]!;
      if (oi >= real) continue;
      for (let j = i + 1; j < end; j++) if (order[j]! < oi) total++;
    }
  }
  return total;
}

function tryMirrorOrder(
  g: Graph,
  chosen: Int32Array,
  best: number,
  chosenOut: number,
  crossings: () => number
): void {
  const { n, maxRank, layerStart, order } = g;
  for (let r = 0; r <= maxRank; r++) order.subarray(layerStart[r], layerStart[r + 1]).reverse();
  setPositions(g);
  if (crossings() > best || countOutOfOrder(g) >= chosenOut) {
    copyN(order, chosen, n);
    setPositions(g);
  }
}

function buildSweepAdj(
  { W, EF, ET, EFD, ETD, succE, predE, offsets, segCount: sLen }: Graph,
  succTarget: Int32Array
): CrossAdj {
  const segCount = sLen ?? EF.length;
  const predSource = i32p(segCount);
  const succOff = offsets ? f64p(segCount, 1) : undefined;
  const predOff = offsets ? f64p(segCount, 1) : undefined;
  for (let k = 0; k < segCount; k++) {
    const se = succE[k]!;
    const st = offsets ? ET[se]! : succTarget[k]!;
    if (offsets) succTarget[k] = st;
    if (succOff && W[st]! > 0) succOff[k] = ETD[se]! / W[st]!;
    const pe = predE[k]!;
    const ps = EF[pe]!;
    predSource[k] = ps;
    if (predOff && W[ps]! > 0) predOff[k] = EFD[pe]! / W[ps]!;
  }
  return [predSource, succTarget, predOff, succOff];
}

function runSweeps(
  cx: SweepCtx,
  foundOrder: Int32Array,
  start: number,
  attempt: number,
  crossings: () => number
): number {
  const [g] = cx;
  const { n, order } = g;
  let found = start;
  for (let i = 0, stale = 0; stale < 4 && i < MAX_SWEEPS; i++, stale++) {
    if (!sweepPass(cx, (i + attempt) % 2 === 0, i % 4 >= 2)) continue;
    const c = crossings();
    if (c < found) {
      found = c;
      copyN(foundOrder, order, n);
      stale = 0;
      if (c === 0) break;
    }
  }
  copyN(order, foundOrder, n);
  if (n <= 600 && found > 0) {
    setPositions(g);
    transposePass(cx);
    const c = crossings();
    if (c < found) {
      found = c;
      copyN(foundOrder, order, n);
    }
  }
  return found;
}

// Returns [final crossings, crossings before grouping or reordering]. Exported for tests.
export function reduceCrossings(g: Graph, nodes: LNode[]): [number, number] {
  const { maxRank, layerStart } = g;
  let widest = 0;
  for (let r = 0; r <= maxRank; r++) widest = Math.max(widest, layerStart[r + 1]! - layerStart[r]!);
  if (widest < 2) return [0, 0];
  const ip0 = ip;
  const fp0 = fp;
  try {
    return reduceCrossingsBody(g, nodes, widest);
  } finally {
    ip = ip0;
    fp = fp0;
  }
}

function reduceCrossingsBody(g: Graph, nodes: LNode[], widest: number): [number, number] {
  const {
    n,
    real,
    maxRank,
    EF,
    ET,
    succE,
    layerStart,
    order,
    pos,
    offsets,
    fixed,
    GRP,
    groupParent,
  } = g;
  const segCount = g.segCount ?? EF.length;
  const tree = i32p((offsets ? widest + segCount : widest) + 1);
  const targets = i32p(segCount);
  const succTarget = i32p(segCount);
  if (!offsets) for (let k = 0; k < segCount; k++) succTarget[k] = ET[succE[k]!]!;
  const offCount = offsets ? offsetCounter(g, targets, tree) : undefined;
  const crossings = offCount ?? (() => countPlainCrossings(g, targets, tree, succTarget));
  const declared = crossings();
  const arrange = GRP ? groupArranger(n, layerStart, order, pos, GRP, groupParent) : undefined;
  let best = declared;
  if (arrange) {
    const at = f64p(n);
    for (let r = 0; r <= maxRank; r++) {
      for (let i = layerStart[r]!, iEnd = layerStart[r + 1]!; i < iEnd; i++)
        at[order[i]!] = i - layerStart[r]!;
      arrange(r, at);
    }
    best = crossings();
  }
  if (best === 0) return [0, declared];
  let pinned = false;
  for (let i = 0; !pinned && i < real; i++) if (nodes[i]!.pin !== 0) pinned = true;
  const cx: SweepCtx = [
    g,
    nodes,
    buildSweepAdj(g, succTarget),
    f64p(n),
    i32p(widest),
    i32p(widest),
    pinned,
    arrange,
  ];
  const start = Math.min(best, declared);
  const initial = i32p(n);
  copyN(initial, order, n);
  const small = n <= 600;
  let chosen = initial;
  let chosenOut = Infinity;
  const buf0 = i32p(n);
  const buf1 = small ? i32p(n) : buf0;
  for (let attempt = 0; attempt < (small ? 2 : 1); attempt++) {
    if (attempt > 0) {
      copyN(order, initial, n);
      setPositions(g);
    }
    const foundOrder = attempt === 0 ? buf0 : buf1;
    copyN(foundOrder, initial, n);
    const found = runSweeps(cx, foundOrder, start, attempt, crossings);
    const out = small ? countOutOfOrder(g) : 0;
    if (attempt === 0 || found < best || (found === best && out < chosenOut)) {
      best = found;
      chosen = foundOrder;
      chosenOut = out;
    }
    if (best === 0 && chosenOut === 0) break;
  }
  copyN(order, chosen, n);
  setPositions(g);
  if (arrange) best = crossings();
  if (small && !pinned && chosenOut > 0 && !fixed[0]! && !fixed[maxRank]!)
    tryMirrorOrder(g, chosen, best, chosenOut, crossings);
  return [best, declared];
}

// The room a node, bend or port takes across the flow from its middle towards `side` (-1 left, 1
// right), with its share of the gap beside it. A port on a group's border is a point that an
// edge passes through, and needs no more than a bend.
function halfRoom(g: Graph, opt: LayeredOptions, v: number, side: number): number {
  const sep = g.KIND[v]! === KIND_NODE ? opt.nodeSep : opt.edgeSep;
  return (side < 0 ? g.LEFT[v]! : g.RIGHT[v]!) + sep / 2;
}

// Pulls what leads to a held end towards it (#650, new in v13). Brandes-Köpf lines up only one
// bend with each node, so the ends held along a group's side leave the rest of their bends
// packed together, and the nodes they come from stacked in the middle of the side. Sweeping up
// the ranks from the held heads, then down from the held tails: a bend, or a node with no edges
// on the far side, moves to the median of where its edges end on the near side, when one of
// those is held or was pulled in the same sweep. A rank with something more than `IN_LINE` out
// of place is then placed again, in order and no closer than `position` keeps it: each node goes
// as far towards its place as it can pushed from the left, and from the right, and takes the
// middle of the two.
function sweep(
  g: Graph,
  opt: LayeredOptions,
  xs: Float64Array,
  held: Uint8Array,
  pulled: Uint8Array,
  bit: number
): void {
  const { maxRank, KIND, EF, ET, EFD, ETD, succStart, succE, predStart, predE, layerStart, order } =
    g;
  const down = bit > 1;
  // The side the pull comes from, and the one a node must have no edges on to be pulled.
  const from = down ? predStart : succStart;
  const list = down ? predE : succE;
  const other = down ? EF : ET;
  const away = down ? succStart : predStart;
  const ends: number[] = [];
  for (let step = 1; step <= maxRank; step++) {
    const r = down ? step : maxRank - step;
    const s = layerStart[r]!;
    const end = layerStart[r + 1]!;
    const lo: number[] = [];
    let any = false;
    for (let i = s; i < end; i++) {
      const v = order[i]!;
      lo.push(xs[v]!);
      if (pulled[v] || KIND[v]! > KIND_LABEL || (!KIND[v] && away[v + 1]! > away[v]!)) continue;
      ends.length = 0;
      let pull = false;
      for (let k = from[v]!; k < from[v + 1]!; k++) {
        const e = list[k]!;
        const w = other[e]!;
        if (held[e] || pulled[w] === bit) pull = true;
        ends.push(xs[w]! + (down ? EFD[e]! - ETD[e]! : ETD[e]! - EFD[e]!));
      }
      if (!pull) continue;
      if (ends.length > 2) ends.sort((a, b) => a - b);
      const m = (ends[(ends.length - 1) >> 1]! + ends[ends.length >> 1]!) / 2;
      lo[i - s] = m;
      pulled[v] = bit;
      if (Math.abs(m - xs[v]!) > IN_LINE) any = true;
    }
    if (!any) continue;
    const hi = [...lo];
    for (let i = s + 1; i < end; i++) {
      const gap = halfRoom(g, opt, order[i - 1]!, 1) + halfRoom(g, opt, order[i]!, -1);
      lo[i - s] = Math.max(lo[i - s]!, lo[i - s - 1]! + gap);
    }
    for (let i = end - 1; i > s; i--) {
      const gap = halfRoom(g, opt, order[i - 1]!, 1) + halfRoom(g, opt, order[i]!, -1);
      hi[i - s - 1] = Math.min(hi[i - s - 1]!, hi[i - s]! - gap);
    }
    for (let i = s; i < end; i++) xs[order[i]!] = (lo[i - s]! + hi[i - s]!) / 2;
  }
}

function pullToHeld(
  g: Graph,
  opt: LayeredOptions,
  xs: Float64Array,
  EFH: Uint8Array,
  ETH: Uint8Array
): void {
  const pulled = u8(g.n);
  sweep(g, opt, xs, ETH, pulled, 1);
  sweep(g, opt, xs, EFH, pulled, 2);
}

// The order of the neighbour lists, once the order of the nodes is final. Each node's segments
// in `succE` and in `predE` are put in the order of where their other ends sit in the next or the
// previous rank (`pos`), ties by segment. Nothing reorders the nodes or the lists after this, so
// what reads them takes that order as given: `position` reads the medians off directly, and
// `spread` (through `sideEnds`) takes the ends on a side left to right, and `settle` keeps its order.
// Called once in `layOut`, between `reduceCrossings` and the first of those.
function sortRange(
  list: Int32Array,
  from: number,
  to: number,
  end: Int32Array,
  pos: Int32Array
): void {
  for (let i = from + 1; i < to; i++) {
    const item = list[i]!;
    const k = pos[end[item]!]!;
    let j = i - 1;
    while (j >= from) {
      const lj = list[j]!;
      const kj = pos[end[lj]!]!;
      if (kj > k || (kj === k && lj > item)) {
        list[j + 1] = lj;
        j--;
      } else break;
    }
    list[j + 1] = item;
  }
}

function sortNeighbours({ n, EF, ET, succStart, succE, predStart, predE, pos }: Graph): void {
  for (let side = 0; side < 2; side++) {
    const starts = side ? predStart : succStart;
    const list = side ? predE : succE;
    const end = side ? EF : ET;
    for (let v = 0; v < n; v++) {
      if (starts[v + 1]! - starts[v]! > 1) sortRange(list, starts[v]!, starts[v + 1]!, end, pos);
    }
  }
}

function flagSpan(
  g: Graph,
  conflict: Uint8Array,
  scan: number,
  i: number,
  k0: number,
  k1: number
): void {
  const { KIND, EF, predStart, predE, order, pos } = g;
  for (let j = scan; j <= i; j++) {
    const w = order[j]!;
    const wDummy = isDummy(KIND[w]!);
    for (let k = predStart[w]!, kEnd = predStart[w + 1]!; k < kEnd; k++) {
      const e = predE[k]!;
      const u = EF[e]!;
      const up = pos[u]!;
      if ((up < k0 || k1 < up) && !(wDummy && isDummy(KIND[u]!))) conflict[e] = 1;
    }
  }
}

function markConflicts(g: Graph): Uint8Array {
  const { maxRank, KIND, EF, predStart, predE, layerStart, order, pos } = g;
  const conflict = u8(g.segCount ?? EF.length);
  for (let r = 1; r <= maxRank; r++) {
    const prevLen = layerStart[r]! - layerStart[r - 1]!;
    const s = layerStart[r]!;
    const end = layerStart[r + 1]!;
    let k0 = 0;
    let scan = s;
    for (let i = s; i < end; i++) {
      const v = order[i]!;
      let inner = -1;
      if (isDummy(KIND[v]!)) {
        const u = EF[predE[predStart[v]!]!]!;
        if (isDummy(KIND[u]!)) inner = u;
      }
      const k1 = inner >= 0 ? pos[inner]! : prevLen;
      if (inner < 0 && i !== end - 1) continue;
      flagSpan(g, conflict, scan, i, k0, k1);
      scan = i + 1;
      k0 = k1;
    }
  }
  return conflict;
}

// Brandes-Köpf horizontal coordinate assignment: four aligned layouts, balanced.
function position(g: Graph, opt: LayeredOptions): Float64Array {
  const {
    n,
    real,
    maxRank,
    LEFT,
    RIGHT,
    KIND,
    EF,
    ET,
    EFD,
    ETD,
    succStart,
    succE,
    predStart,
    predE,
    layerStart,
    order,
    pos,
    offsets: hasDx,
  } = g;
  const r0 = opt.grid ? f64(n) : f64p(n, 1);
  if (!hasDx) {
    let widest = 0;
    for (let r = 0; r <= maxRank; r++) {
      const len = layerStart[r + 1]! - layerStart[r]!;
      if (len > widest) widest = len;
    }
    if (widest <= 1) return r0;
  }

  const gapL = f64p(n);
  const gapR = f64p(n);
  const halfNode = opt.nodeSep / 2;
  const halfEdge = opt.edgeSep / 2;
  for (let i = 0; i < n; i++) {
    const half = KIND[i]! === KIND_NODE ? halfNode : halfEdge;
    gapL[i] = LEFT[i]! + half;
    gapR[i] = RIGHT[i]! + half;
  }

  // An edge between two real nodes may not cross a dummy-to-dummy segment; mark those that would.
  const conflict = n > real ? markConflicts(g) : undefined;

  const r1 = f64p(n);
  const r2 = f64p(n);
  const r3 = f64p(n);
  const results = [r0, r1, r2, r3] as const;
  const root = i32p(n);
  const shift = hasDx ? f64p(n) : undefined;
  const head = i32p(n);
  const next = i32p(n);
  const eTo = i32p(n);
  const eW = f64p(n);
  const indeg = i32p(n);
  const topo = i32p(n);
  const roots = i32p(n);
  const x = f64p(n);
  let narrowest = 0;
  let bestWidth = Infinity;

  for (let variant = 0; variant < 4; variant++) {
    const up = variant < 2;
    const right = (variant & 1) === 1;
    for (let i = 0; i < n; i++) {
      root[i] = i;
      head[i] = -1;
      indeg[i] = 0;
      x[i] = 0;
      if (shift) shift[i] = 0;
    }

    const start = up ? predStart : succStart;
    const list = up ? predE : succE;
    const other = up ? EF : ET;
    const ownDx = up ? ETD : EFD;
    const otherDx = up ? EFD : ETD;
    const stepDir = right ? -1 : 1;
    for (let step = 1; step <= maxRank; step++) {
      const r = up ? step : maxRank - step;
      const s = layerStart[r]!;
      const end = layerStart[r + 1]!;
      const adj = up ? r - 1 : r + 1;
      const adjLast = layerStart[adj + 1]! - layerStart[adj]! - 1;
      let prevIdx = -1;
      for (let i = right ? end - 1 : s, iStop = right ? s - 1 : end; i !== iStop; i += stepDir) {
        const v = order[i]!;
        const from = start[v]!;
        const d = start[v + 1]! - from;
        if (d === 0) continue;
        if (d === 1) {
          const e = list[from]!;
          const w = other[e]!;
          const idx = right ? adjLast - pos[w]! : pos[w]!;
          if (prevIdx >= idx || (conflict && conflict[e]! !== 0)) continue;
          root[v] = root[w]!;
          if (shift) shift[v] = shift[w]! + otherDx[e]! - ownDx[e]!;
          prevIdx = idx;
          continue;
        }
        const lo = from + ((d - 1) >> 1);
        const hi = from + (d >> 1);
        const e0 = list[right ? hi : lo]!;
        let chosen = -1;
        let idx = right ? adjLast - pos[other[e0]!]! : pos[other[e0]!]!;
        if (prevIdx < idx && (!conflict || conflict[e0]! === 0)) chosen = e0;
        else if (lo !== hi) {
          const e1 = list[right ? lo : hi]!;
          idx = right ? adjLast - pos[other[e1]!]! : pos[other[e1]!]!;
          if (prevIdx < idx && (!conflict || conflict[e1]! === 0)) chosen = e1;
        }
        if (chosen >= 0) {
          const w = other[chosen]!;
          root[v] = root[w]!;
          if (shift) shift[v] = shift[w]! + otherDx[chosen]! - ownDx[chosen]!;
          prevIdx = idx;
        }
      }
    }

    let blockEdges = 0;
    let rootCount = 0;
    for (let r = 0; r <= maxRank; r++) {
      const s = layerStart[r]!;
      const end = layerStart[r + 1]!;
      if (end - s < 2) continue;
      let prev = order[s]!;
      let prevRoot = root[prev]!;
      for (let i = s + 1; i < end; i++) {
        const cur = order[i]!;
        const curRoot = root[cur]!;
        const sep = gapR[prev]! + gapL[cur]!;
        const fa = right ? curRoot : prevRoot;
        const tb = right ? prevRoot : curRoot;
        eTo[blockEdges] = tb;
        let w = sep;
        if (shift) w = right ? sep - shift[cur]! + shift[prev]! : sep + shift[prev]! - shift[cur]!;
        eW[blockEdges] = w;
        const hf = head[fa]!;
        if (hf < 0) roots[rootCount++] = fa;
        next[blockEdges] = hf;
        head[fa] = blockEdges;
        indeg[tb]!++;
        blockEdges++;
        prev = cur;
        prevRoot = curRoot;
      }
    }
    let count = 0;
    for (let j = 0; j < rootCount; j++) {
      const r = roots[j]!;
      if (indeg[r]! === 0) topo[count++] = r;
    }
    for (let q = 0; q < count; q++) {
      const v = topo[q]!;
      const xv = x[v]!;
      for (let e = head[v]!; e >= 0; e = next[e]!) {
        const w = eTo[e]!;
        const cand = xv + eW[e]!;
        if (cand > x[w]!) x[w] = cand;
        if (--indeg[w]! === 0 && head[w]! >= 0) topo[count++] = w;
      }
    }
    for (let q = count - 1; q >= 0; q--) {
      const v = topo[q]!;
      let min = Infinity;
      for (let e = head[v]!; e >= 0; e = next[e]!) {
        const c = x[eTo[e]!]! - eW[e]!;
        if (c < min) min = c;
      }
      if (min > x[v]!) x[v] = min;
    }
    const xs = results[variant]!;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < n; i++) {
      const base = right ? 0 - x[root[i]!]! : x[root[i]!]!;
      const v = shift ? base + shift[i]! : base;
      xs[i] = v;
      const lv = v - LEFT[i]!;
      if (lv < lo) lo = lv;
      const rv = v + RIGHT[i]!;
      if (rv > hi) hi = rv;
    }
    POS_BOUNDS[variant] = lo;
    POS_BOUNDS[variant + 4] = hi;
    if (hi - lo < bestWidth) {
      bestWidth = hi - lo;
      narrowest = variant;
    }
  }

  const d0 = POS_BOUNDS[narrowest]! - POS_BOUNDS[0]!;
  const d1 = POS_BOUNDS[narrowest + 4]! - POS_BOUNDS[5]!;
  const d2 = POS_BOUNDS[narrowest]! - POS_BOUNDS[2]!;
  const d3 = POS_BOUNDS[narrowest + 4]! - POS_BOUNDS[7]!;
  for (let i = 0; i < n; i++) {
    let a = r0[i]! + d0;
    let b = r1[i]! + d1;
    let c = r2[i]! + d2;
    let d = r3[i]! + d3;
    let t: number;
    if (a > b) {
      t = a;
      a = b;
      b = t;
    }
    if (c > d) {
      t = c;
      c = d;
      d = t;
    }
    if (a > c) c = a;
    if (b > d) b = d;
    r0[i] = (b + c) / 2;
  }
  return r0;
}
