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
import { copy, f64, i32, scratch, u8 } from './scratch.ts';
import type { GridHooks } from './grid.ts';

export const Kind = { Node: 0, Dummy: 1, Label: 2, StartPort: 3, EndPort: 4 } as const;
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

const End = { Held: 0, Leaves: 1, Arrives: 2 } as const;
type End = (typeof End)[keyof typeof End];

function isDummy(kind: number): boolean {
  return kind === Kind.Dummy || kind === Kind.Label;
}

// The room a label or bend keeps from its neighbour: a full gap from a node or between two of a
// kind, half of one otherwise.
function gapBetween(other: number, self: number, nodeSep: number, sep: number): number {
  if (other === Kind.Node) return nodeSep / 2 + sep / 2;
  return other === self ? sep : sep / 2;
}

function sortRange(
  list: Int32Array,
  from: number,
  to: number,
  key: Int32Array | Float64Array
): void {
  for (let i = from + 1; i < to; i++) {
    const item = list[i]!;
    const k = key[item]!;
    let j = i - 1;
    while (j >= from && (key[list[j]!]! > k || (key[list[j]!]! === k && list[j]! > item))) {
      list[j + 1] = list[j]!;
      j--;
    }
    list[j + 1] = item;
  }
}

// Avoid the comparator overhead of built-in sort.
function sortByBary(
  list: Int32Array,
  count: number,
  bary: Float64Array,
  pos: Int32Array,
  right: boolean,
  spare: Int32Array
): void {
  const RUN = 16;
  const dir = right ? -1 : 1;
  for (let s = 0; s < count; s += RUN) {
    const end = Math.min(count, s + RUN);
    for (let i = s + 1; i < end; i++) {
      const item = list[i]!;
      const bi = bary[item]!;
      const pi = pos[item]!;
      let j = i - 1;
      while (j >= s) {
        const x = list[j]!;
        const bx = bary[x]!;
        if (bi < bx || (bi === bx && (pi - pos[x]!) * dir < 0)) {
          list[j + 1] = x;
          j--;
        } else break;
      }
      list[j + 1] = item;
    }
  }
  if (count <= RUN) return;
  let from = list;
  let to = spare;
  for (let width = RUN; width < count; width <<= 1) {
    for (let s = 0; s < count; s += width << 1) {
      const mid = Math.min(count, s + width);
      const end = Math.min(count, s + (width << 1));
      let i = s;
      let j = mid;
      let k = s;
      while (i < mid && j < end) {
        const fi = from[i]!;
        const fj = from[j]!;
        const bi = bary[fi]!;
        const bj = bary[fj]!;
        to[k++] =
          bj < bi || (bj === bi && (pos[fj]! - pos[fi]!) * dir < 0) ? from[j++]! : from[i++]!;
      }
      while (i < mid) to[k++] = from[i++]!;
      while (j < end) to[k++] = from[j++]!;
    }
    const t = from;
    from = to;
    to = t;
  }
  if (from !== list) for (let i = 0; i < count; i++) list[i] = from[i]!;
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
      const ks = f64(len);
      for (let i = 0; i < len; i++) ks[i] = key(order[s + i]!);
      for (let i = 1; i < len; i++) {
        const kv = ks[i]!;
        const ov = order[s + i]!;
        let j = i - 1;
        while (j >= 0 && ks[j]! > kv) {
          ks[j + 1] = ks[j]!;
          order[s + j + 1] = order[s + j]!;
          j--;
        }
        ks[j + 1] = kv;
        order[s + j + 1] = ov;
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

function detectStep(edges: readonly LEdge[], real: number): number {
  const m = edges.length;
  for (let i = 0; i < m; i++) if (edges[i]!.labelW > 0) return 2;
  if (m < 2) return 1;
  const seen = new Set<number>();
  for (let i = 0; i < m; i++) {
    const e = edges[i]!;
    const key = Math.min(e.tail, e.head) * real + Math.max(e.tail, e.head);
    if (seen.has(key)) return 2;
    seen.add(key);
  }
  return 1;
}

function groupDepth(parent: Int32Array, gr: number): number {
  let d = 0;
  for (; gr >= 0; gr = parent[gr]!) d++;
  return d;
}

function groupLca(parent: Int32Array, x: number, y: number): number {
  let dx = groupDepth(parent, x);
  let dy = groupDepth(parent, y);
  for (; dx > dy; dx--) x = parent[x]!;
  for (; dy > dx; dy--) y = parent[y]!;
  while (x !== y) {
    x = parent[x]!;
    y = parent[y]!;
  }
  return x;
}

function setPositions(
  maxRank: number,
  layerStart: Int32Array,
  order: Int32Array,
  pos: Int32Array
): void {
  for (let r = 0; r <= maxRank; r++) {
    const s = layerStart[r]!;
    for (let i = s, e = layerStart[r + 1]!; i < e; i++) pos[order[i]!] = i - s;
  }
}

function isPortOnly(
  layerStart: Int32Array,
  order: Int32Array,
  KIND: Uint8Array,
  r: number,
  kind: Kind
): boolean {
  let found = false;
  for (let i = layerStart[r]!; i < layerStart[r + 1]!; i++) {
    const k = KIND[order[i]!]!;
    if (k === kind) found = true;
    else if (k !== Kind.Dummy) return false;
  }
  return found;
}

type TrackGeom = readonly [
  bandTop: Float64Array,
  bandBottom: Float64Array,
  below: Int32Array | undefined,
  marked: Uint8Array | undefined,
  margin: number,
  mostPitch: number,
  headRoom: number,
];

function trackAtPos(tg: TrackGeom, r: number, count: number, onTrack: number): number {
  const [bandTop, bandBottom, below, marked, margin, mostPitch, headRoom] = tg;
  const top = bandBottom[r]!;
  const bottom = bandTop[below![r]!]!;
  const ends = marked ? marked[r]! : 0;
  const min = top + margin + (ends & 1) * headRoom;
  const max = bottom - margin - (ends >> 1) * headRoom;
  const pitch = count > 1 ? Math.min(mostPitch, Math.max(0, max - min) / (count - 1)) : 0;
  if (!ends) return (top + bottom) / 2 + (onTrack - (count - 1) / 2) * pitch;
  const trackWidth = (count - 1) * pitch;
  const first = Math.max(min, Math.min(max - trackWidth, (top + bottom - trackWidth) / 2));
  return first + onTrack * pitch;
}

type EdgeArrays = readonly [
  direct: Uint8Array,
  firstDummy: Int32Array,
  span: Int32Array,
  firstSeg: Int32Array,
  lastSeg: Int32Array,
  labelNode: Int32Array,
];

function buildPieces(
  g: Graph,
  edges: readonly LEdge[],
  ea: EdgeArrays,
  xs: Float64Array,
  flags: readonly [empty: Uint8Array | undefined, onLine: Uint8Array, tracks: boolean | undefined],
  pieceStart: Int32Array
): Pieces {
  const { EF, ET, EFD, ETD, RANK } = g;
  const [direct, firstDummy, span, firstSeg, lastSeg] = ea;
  const [empty, onLine, tracks] = flags;
  const segments = EF.length;
  const m = edges.length;
  const pieces: Pieces = {
    from: f64(segments),
    to: f64(segments),
    rank: i32(segments),
    lower: i32(segments),
    track: i32(segments),
    levels: i32(segments),
    wide: u8(segments),
    port: u8(segments),
    count: 0,
  };
  let pc = 0;
  for (let ei = 0; ei < m; ei++) {
    pieceStart[ei] = pc;
    if (direct[ei]!) continue;
    const d0 = firstDummy[ei]!;
    const dEnd = d0 < 0 ? d0 : d0 + span[ei]! - 1;
    let twin = false;
    if (!tracks && d0 >= 0) {
      for (let d = d0; d < dEnd; d++) {
        const bare = empty !== undefined && empty[RANK[d]!]! === 1;
        if (bare !== (onLine[d]! === 1)) {
          twin = true;
          break;
        }
      }
    }
    if (twin) continue;
    const port = +edges[ei]!.port;
    const fs = firstSeg[ei]!;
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
    const ls = lastSeg[ei]!;
    pieces.from[pc] = x;
    pieces.to[pc] = xs[ET[ls]!]! + ETD[ls]!;
    pieces.rank[pc] = r0;
    pieces.lower[pc] = -1;
    pieces.port[pc] = port;
    pc++;
  }
  pieces.count = pc;
  pieceStart[m] = pc;
  return pieces;
}

type RouteEmit = readonly [
  xs: Float64Array,
  labelAt: Float64Array | undefined,
  minX: number,
  onLine: Uint8Array,
  between: Uint8Array,
  pieces: Pieces | undefined,
  pieceStart: Int32Array | undefined,
  trackCount: Int32Array | undefined,
  tracks: boolean | undefined,
  hooks: GridHooks | undefined,
  gridRow: ((r: number, count: number, onTrack: number) => number) | undefined,
];

function emitRoutes(
  g: Graph,
  nodes: LNode[],
  edges: LEdge[],
  ea: EdgeArrays,
  tg: TrackGeom,
  re: RouteEmit
): void {
  const { RANK, KIND } = g;
  const [, firstDummy, span, , , labelNode] = ea;
  const [bandTop, bandBottom] = tg;
  const [
    xs,
    labelAt,
    minX,
    onLine,
    between,
    pieces,
    pieceStart,
    trackCount,
    tracks,
    hooks,
    gridRow,
  ] = re;
  const pushDummy = (pts: number[], d: number): void => {
    const rd = RANK[d]!;
    const top = bandTop[rd]!;
    const bottom = bandBottom[rd]!;
    const ins = KIND[d]! === Kind.Dummy && between[rd]! && !tracks ? (bottom - top) / 4 : 0;
    const x = xs[d]! - minX;
    pts.push(x, top + ins);
    if (bottom > top) pts.push(x, bottom - ins);
  };
  const yAt = (k: number, onTrack: number): number => {
    const r = pieces!.rank[k]!;
    const cnt = tracks ? trackCount![r]! : pieces!.levels[k]!;
    return gridRow ? gridRow(r, cnt, onTrack) : trackAtPos(tg, r, cnt, onTrack);
  };
  for (let ei = 0; ei < edges.length; ei++) {
    const e = edges[ei]!;
    const rev = e.reversed;
    const first = nodes[rev ? e.head : e.tail]!;
    const last = nodes[rev ? e.tail : e.head]!;
    const pts: number[] = [first.x + (rev ? e.headDx : e.tailDx), first.y + first.h / 2];
    const d0 = firstDummy[ei]!;
    if (pieces && pieceStart![ei + 1]! > pieceStart![ei]!) {
      for (let k = pieceStart![ei]!, kEnd = pieceStart![ei + 1]!; k < kEnd; k++) {
        const tk = pieces.track[k]!;
        if (tk >= 0 && (tracks || pieces.wide[k]! === 1)) {
          const across = yAt(k, tk);
          pts.push(pieces.from[k]! - minX, across, pieces.to[k]! - minX, across);
        } else if (tk > 0) {
          pts.push(pieces.from[k]! - minX, yAt(k, tk - 1));
        }
        const d = pieces.lower[k]!;
        if (d >= 0) pushDummy(pts, d);
      }
    } else if (d0 >= 0) {
      for (let d = d0, end = d0 + span[ei]! - 1; d < end; d++) if (!onLine[d]!) pushDummy(pts, d);
    }
    pts.push(last.x + (rev ? e.tailDx : e.headDx), last.y - last.h / 2);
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
    e.points = pts;
    const ln = labelNode[ei]!;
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
}

// Its scratch arrays live until it returns (see scratch.ts); none is kept in what it gives back.
export function layered(nodes: LNode[], edges: LEdge[], opt: LayeredOptions): LayeredResult {
  const real = nodes.length;
  if (real === 0) return { width: 0, height: 0 };
  if (real === 1 && edges.length === 0 && nodes[0]!.kind === Kind.Node) {
    const node = nodes[0]!;
    node.rank = 0;
    node.x = node.w / 2 - node.bias;
    node.y = node.h / 2;
    return { width: node.w, height: node.h };
  }
  return scratch(() => layOut(nodes, edges, opt));
}

function layOut(nodes: LNode[], edges: LEdge[], opt: LayeredOptions): LayeredResult {
  const M = opt.metrics ?? pxProfile.engine;
  const real = nodes.length;
  const m = edges.length;

  // Every edge gets a middle rank of its own when labels or parallel edges need the room.
  const step = m > 0 ? detectStep(edges, real) : 1;

  orient(nodes, edges);
  rank(nodes, edges, step);

  const span = i32(m);
  let dummies = 0;
  for (let ei = 0; ei < m; ei++) {
    const e = edges[ei]!;
    const sp = Math.abs(nodes[e.head]!.rank - nodes[e.tail]!.rank);
    span[ei] = sp;
    if (sp > 1) dummies += sp - 1;
  }
  const direct = u8(m);
  if (dummies > MAX_DUMMIES) {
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
  const W = f64(n);
  const H = f64(n);
  const KIND = u8(n);
  const RANK = i32(n);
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
    if (k === Kind.Node) {
      if (node.span > 0) spans = true;
    } else if (k === Kind.StartPort || k === Kind.EndPort) {
      hasPorts = true;
    }
    if (node.pin !== 0) pinned = true;
    if (!Number.isNaN(node.key)) hasKey = true;
  }

  // The graph that gets ordered and positioned: every edge cut into rank-to-rank segments.
  let segments = 0;
  for (let ei = 0; ei < m; ei++) if (!direct[ei]!) segments += span[ei]!;
  const EF = i32(segments);
  const ET = i32(segments);
  const EFD = f64(segments);
  const ETD = f64(segments);
  const firstDummy = i32(m).fill(-1);
  // Which way the edges with a label in each rank head: 1 down, 2 up, 3 both.
  const heads = u8(maxRank + 1);
  const labelNode = i32(m).fill(-1);
  // What each segment's end is to the node it meets, for the ends that may move along the node's side.
  const EFK = spans ? u8(segments) : undefined;
  const ETK = spans ? u8(segments) : undefined;
  const firstSeg = i32(m).fill(-1);
  const lastSeg = i32(m).fill(-1);
  // Segment ends held where their offset puts them (grid mode moves only the others).
  const EFH = u8(segments);
  const ETH = u8(segments);
  const KEY = hasKey ? f64(n).fill(NaN) : undefined;
  if (KEY) for (let i = 0; i < real; i++) KEY[i] = nodes[i]!.key;
  let offsets = false;
  let hasHeld = false;
  let hasEndLabels = false;
  {
    let next = real;
    let ce = 0;
    for (let ei = 0; ei < m; ei++) {
      if (direct[ei]!) continue;
      const e = edges[ei]!;
      if (e.tailEnd > 0 || e.headEnd > 0) hasEndLabels = true;
      const rev = e.reversed;
      const a = rev ? e.head : e.tail;
      const b = rev ? e.tail : e.head;
      const aDx = rev ? e.headDx : e.tailDx;
      const bDx = rev ? e.tailDx : e.headDx;
      if (aDx !== 0 || bDx !== 0) offsets = true;
      const ra = RANK[a]!;
      const rb = RANK[b]!;
      let labelRank = -1;
      if (e.labelW > 0) {
        // The label goes halfway along. An edge that passes ranks of nodes on its way has its
        // label in one of those, beside the nodes, where it takes no height of its own: the one
        // halfway, or of the two either side of halfway, the one nearer the node the edge starts
        // from, which is the lower when the edge runs against the flow. An edge between two
        // neighbouring ranks has its label in the rank between them.
        labelRank = ra + ((rb - ra) >> 1);
        if (step === 2 && rb - ra >= 4) {
          if ((labelRank & 1) === 1) labelRank += rev ? 1 : -1;
        } else if (step === 2 && (labelRank & 1) === 0) labelRank += rev ? 1 : -1;
      }
      let prev = a;
      if (rb - ra > 1) firstDummy[ei] = next;
      firstSeg[ei] = ce;
      const aFixed = rev ? e.headFixed : e.tailFixed;
      if (aFixed) {
        EFH[ce] = 1;
        hasHeld = true;
      } else if (EFK) {
        EFK[ce] = rev ? End.Arrives : End.Leaves;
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
          KIND[d] = Kind.Label;
          labelNode[ei] = d;
          // 1 where the label moves up the ranks, 2 down, 3 where it stays midway.
          if (e.heads === 1 || e.heads === 2) heads[r]! |= (e.heads === 2) !== rev ? 2 : 1;
          else heads[r]! |= 3;
        } else {
          KIND[d] = Kind.Dummy;
        }
        EF[ce] = prev;
        ET[ce] = d;
        EFD[ce] = prev === a ? aDx : 0;
        ce++;
        prev = d;
      }
      EF[ce] = prev;
      ET[ce] = b;
      EFD[ce] = prev === a ? aDx : 0;
      ETD[ce] = bDx;
      const bFixed = rev ? e.tailFixed : e.headFixed;
      if (bFixed) {
        ETH[ce] = 1;
        hasHeld = true;
      } else if (ETK) {
        ETK[ce] = rev ? End.Leaves : End.Arrives;
      }
      lastSeg[ei] = ce;
      ce++;
    }
  }

  // Bends belong to the innermost group containing both edge endpoints.
  let GRP: Int32Array | undefined;
  if (opt.groups) {
    const { of, parent } = opt.groups;
    GRP = i32(n);
    for (let i = 0; i < real; i++) GRP[i] = of[i]!;
    for (let ei = 0; ei < m; ei++) {
      const d0 = firstDummy[ei]!;
      if (d0 < 0) continue;
      const e = edges[ei]!;
      const gr = groupLca(parent, of[e.tail]!, of[e.head]!);
      for (let d = d0, end = d0 + span[ei]! - 1; d < end; d++) GRP[d] = gr;
    }
  }

  const succStart = i32(n + 1);
  const predStart = i32(n + 1);
  for (let e = 0; e < segments; e++) {
    succStart[EF[e]! + 1]!++;
    predStart[ET[e]! + 1]!++;
  }
  const sf = i32(n);
  const pf = i32(n);
  for (let i = 0; i < n; i++) {
    sf[i] = succStart[i]!;
    pf[i] = predStart[i]!;
    succStart[i + 1]! += succStart[i]!;
    predStart[i + 1]! += predStart[i]!;
  }
  const succE = i32(segments);
  const predE = i32(segments);
  for (let e = 0; e < segments; e++) {
    succE[sf[EF[e]!]!++] = e;
    predE[pf[ET[e]!]!++] = e;
  }

  const layerStart = i32(maxRank + 2);
  for (let i = 0; i < n; i++) layerStart[RANK[i]! + 1]!++;
  for (let r = 0; r <= maxRank; r++) layerStart[r + 1]! += layerStart[r]!;
  const order = i32(n);
  const pos = i32(n);

  // Initial order: depth-first from the top so that subtrees start out contiguous.
  {
    const byRank = i32(n);
    const fill = copy(layerStart, maxRank + 1);
    for (let i = 0; i < n; i++) byRank[fill[RANK[i]!]!++] = i;
    for (let r = 0; r <= maxRank; r++) fill[r] = layerStart[r]!;
    const visited = u8(n);
    const stack: number[] = [];
    for (let k = 0; k < n; k++) {
      const startNode = byRank[k]!;
      if (visited[startNode]!) continue;
      stack.push(startNode);
      while (stack.length > 0) {
        const v = stack.pop()!;
        if (visited[v]!) continue;
        visited[v] = 1;
        order[fill[RANK[v]!]!++] = v;
        for (let j = succStart[v + 1]! - 1; j >= succStart[v]!; j--) {
          const w = ET[succE[j]!]!;
          if (!visited[w]!) stack.push(w);
        }
      }
    }
  }

  if (KEY) {
    const keyOf = (v: number): number => KEY[v]!;
    for (let r = 0; r <= maxRank; r++) sortLayer(order, layerStart[r]!, layerStart[r + 1]!, keyOf);
  }

  if (pinned) {
    const pinOf = (v: number): number => (v < real ? nodes[v]!.pin : 0);
    for (let r = 0; r <= maxRank; r++) sortLayer(order, layerStart[r]!, layerStart[r + 1]!, pinOf);
  }
  // Preserve port order to avoid crossings outside the group.
  const fixed = u8(maxRank + 1);
  if (hasPorts) {
    const hintOf = (v: number): number =>
      v < real && (KIND[v]! === Kind.StartPort || KIND[v]! === Kind.EndPort) ? nodes[v]!.hint : NaN;
    if (sortLayer(order, layerStart[0]!, layerStart[1]!, hintOf)) fixed[0] = 1;
    if (maxRank > 0 && sortLayer(order, layerStart[maxRank]!, layerStart[maxRank + 1]!, hintOf))
      fixed[maxRank] = 1;
  }
  setPositions(maxRank, layerStart, order, pos);

  const [LEFT, RIGHT] = reachOf(nodes, W, real, n);
  const g: Graph = {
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
    offsets,
    fixed,
    GRP,
    groupParent: opt.groups?.parent,
    M,
  };

  let crossings = 0;
  let declared = 0;
  if (segments > 0 && maxRank > 0) {
    [crossings, declared] = reduceCrossings(g, nodes);
    setPositions(maxRank, layerStart, order, pos);
  }
  // The order is final: from here on the neighbour lists are read left to right.
  sortNeighbours(g);
  if (opt.orderOnly) {
    // Points are (rank, cross-flow position) pairs.
    const at = position(g, opt);
    for (let i = 0; i < real; i++) nodes[i]!.x = at[i]!;
    for (let ei = 0; ei < m; ei++) {
      const e = edges[ei]!;
      const a = e.reversed ? e.head : e.tail;
      const b = e.reversed ? e.tail : e.head;
      const pts = [RANK[a]!, at[a]!];
      if (!direct[ei]! && firstDummy[ei]! >= 0)
        for (let d = firstDummy[ei]!, end = d + span[ei]! - 1; d < end; d++)
          pts.push(RANK[d]!, at[d]!);
      pts.push(RANK[b]!, at[b]!);
      e.points = pts;
    }
    return { width: 0, height: 0, crossings, declared };
  }

  const sides = EFK && ETK ? spread(g, nodes, EFK, ETK) : undefined;

  const xs = position(g, opt);
  if (!opt.grid && hasHeld) pullToHeld(g, opt, xs, EFH, ETH);

  const empty = emptyRanks(g);
  if (EFK && ETK) {
    const free = freeEnds(g, EFK, ETK);
    alignLabels(g, nodes, xs, free, opt, empty);
    settle(g, nodes, xs, EFK, ETK, free, empty, sides!);
    snap(g, xs, empty, opt);
    writeBackEnds(edges, direct, firstSeg, lastSeg, g);
  }

  if (hasPorts) alignPorts(g, xs, empty);
  const hooks = opt.grid;
  // In grid mode a label's line runs through the middle of a cell inside the label's box, and the
  // box itself sits on the grid: `labelAt` holds the box's middle.
  const labelAt = hooks?.cross(g, nodes, xs, EFH, ETH);
  if (labelAt) writeBackEnds(edges, direct, firstSeg, lastSeg, g);

  // A rank that holds nothing but the bends of edges is only there because some other edge has a
  // label or a twin. Its bends move onto the straight line between the ends of their edges, and
  // one that gets there is left out of the route, so that the edge is drawn as a single curve.
  const onLine = u8(n);
  if (empty && !opt.tracks)
    straighten(g, xs, empty, firstDummy, span, opt.apart ? 0 : opt.edgeSep, onLine);
  if (!opt.tracks && n > real) pastLabels(g, xs, firstDummy, span, opt.edgeSep, onLine);
  // An edge is cut where it passes a rank that holds something, and each piece crosses one gap.
  // With `tracks`, every piece that does not run straight gets a track to run across on at
  // right angles. Otherwise, where edges spread along their nodes, a piece gets one only if it
  // needs a level to turn onto. `pieceStart` gives every edge's run of pieces.
  const usePieces = Boolean(opt.tracks) || (EFK !== undefined && !opt.straight);
  const ea: EdgeArrays = [direct, firstDummy, span, firstSeg, lastSeg, labelNode];
  const pieceStart = usePieces ? i32(m + 1) : undefined;
  const pieces = usePieces
    ? buildPieces(g, edges, ea, xs, [empty, onLine, opt.tracks], pieceStart!)
    : undefined;
  const trackCount = usePieces ? i32(maxRank + 1) : undefined;

  // Ranks that hold only border ports or their pass-through dummies need little room of their own.
  const startRanks = hasPorts && isPortOnly(layerStart, order, KIND, 0, Kind.StartPort) ? step : 0;
  const endRanks =
    hasPorts && isPortOnly(layerStart, order, KIND, maxRank, Kind.EndPort) ? step : 0;
  const bandTop = f64(maxRank + 1);
  const bandBottom = f64(maxRank + 1);
  // The room under each rank. Edges that are not cut into pieces need more where they run far across.
  const gapUnder = f64(maxRank + 1);
  if (pieces) {
    const portGap = opt.portSep / step;
    const rankGap = opt.rankSep / step;
    const endStart = maxRank - endRanks;
    for (let r = 0; r < maxRank; r++) {
      gapUnder[r] = r < startRanks || r >= endStart ? portGap : rankGap;
    }
  } else {
    // The longest way across that any edge travels in the gap below each rank.
    const run = f64(maxRank + 1);
    for (let e = 0; e < segments; e++) {
      const across = Math.abs(xs[EF[e]!]! + EFD[e]! - xs[ET[e]!]! - ETD[e]!);
      const rf = RANK[EF[e]!]!;
      if (across > run[rf]!) run[rf] = across;
    }
    const portGap = opt.portSep / step;
    const rankGap = opt.rankSep / step;
    const maxGap = (MAX_GAP * opt.rankSep) / step;
    const endStart = maxRank - endRanks;
    for (let r = 0; r < maxRank; r++) {
      const u = r < startRanks || r >= endStart ? portGap : rankGap;
      gapUnder[r] = Math.max(u, Math.min(maxGap, run[r]! * MIN_SLOPE));
    }
  }
  // A rank between two ranks of nodes, which holds labels and bends only.
  const between = u8(maxRank + 1).fill(1);
  for (let i = 0; i < real; i++) between[RANK[i]!] = 0;
  if (!hooks) {
    const halfHead = (opt.headRoom ?? 0) / 2;
    for (let r = 1; r < maxRank; r++) {
      const hr = heads[r]!;
      if (!between[r]! || (hr !== 1 && hr !== 2)) continue;
      const shift = Math.min(halfHead, gapUnder[hr === 1 ? r - 1 : r]! / 2);
      gapUnder[r - 1]! += hr === 1 ? -shift : shift;
      gapUnder[r]! += hr === 1 ? shift : -shift;
    }
  }
  // The rank that the pieces leaving each rank arrive at, past any that hold only bends, and
  // the room between the two, which grows to hold the gap's tracks or levels: these keep
  // `margin` from the ranks, and between `leastPitch` and `mostPitch` from each other.
  const margin = opt.tracks ? M.trackMargin : M.levelMargin;
  const leastPitch = opt.tracks ? M.trackPitch : M.levelPitch;
  const mostPitch = opt.tracks ? M.trackSpread : M.levelPitch;
  let below: Int32Array | undefined;
  // Only an outer track next to a marked endpoint needs extra room. Reserve
  // the graph's theme-independent headRoom (D154) on that side of the gap.
  const marked = opt.tracks && !hooks && opt.headRoom ? u8(maxRank + 1) : undefined;
  const headRoom = opt.headRoom ?? 0;
  if (pieces) {
    below = i32(maxRank + 1);
    const room = f64(maxRank + 1);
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
    const tall = f64(maxRank + 1);
    assignTracks(pieces, trackCount!, !opt.tracks, room, tall, M);
    if (marked) markOuterHeads(marked, pieces, pieceStart!, edges, trackCount!);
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
  const tg: TrackGeom = [bandTop, bandBottom, below, marked, margin, mostPitch, headRoom];
  const gridRow =
    hooks && below
      ? hooks.tracks(bandTop, bandBottom, below, (r, count, onTrack) =>
          trackAtPos(tg, r, count, onTrack)
        )
      : undefined;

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
  const arrives = EFK ? u8(maxRank + 1) : undefined;
  const leaves = EFK ? u8(maxRank + 1) : undefined;
  if (arrives && leaves) {
    for (let i = 0; i < real; i++) {
      if (KIND[i]! !== Kind.Node) continue;
      if (predStart[i + 1]! > predStart[i]!) arrives[RANK[i]!] = 1;
      if (succStart[i + 1]! > succStart[i]!) leaves[RANK[i]!] = 1;
    }
  }
  for (let i = 0; i < real; i++) {
    const node = nodes[i]!;
    const r = node.rank;
    node.x = xs[i]! - minX;
    if (arrives && leaves && KIND[i]! === Kind.Node && leaves[r]! && !arrives[r]!)
      node.y = bandBottom[r]! - node.h / 2;
    else if (arrives && leaves && KIND[i]! === Kind.Node && arrives[r]! && !leaves[r]!)
      node.y = bandTop[r]! + node.h / 2;
    else if (hooks)
      node.y = bandTop[r]! + hooks.floor((bandBottom[r]! - bandTop[r]! - node.h) / 2) + node.h / 2;
    else node.y = (bandTop[r]! + bandBottom[r]!) / 2;
  }
  emitRoutes(g, nodes, edges, ea, tg, [
    xs,
    labelAt,
    minX,
    onLine,
    between,
    pieces,
    pieceStart,
    trackCount,
    opt.tracks,
    hooks,
    gridRow,
  ]);

  return { width: maxX - minX, height };
}

// Writes the offsets the ends settled on back to the edges that run through segments.
function writeBackEnds(
  edges: readonly LEdge[],
  direct: Uint8Array,
  firstSeg: Int32Array,
  lastSeg: Int32Array,
  { EFD, ETD }: Graph
): void {
  for (let ei = 0; ei < edges.length; ei++) {
    if (direct[ei]!) continue;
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
  direct: Uint8Array,
  empty: Uint8Array | undefined,
  gapUnder: Float64Array
): void {
  const room = (lo: number, hi: number): number => {
    let sum = 0;
    for (let r = lo; r < hi; r++) sum += gapUnder[r]!;
    return sum;
  };
  const grow = (lo: number, hi: number, need: number, at: number): void => {
    const short = need - room(lo, hi);
    if (short > 0) gapUnder[at]! += short;
  };
  // The labels at the ends below and above each node may have to stand one past the other (the
  // placement moves a label out past one in its way), so each end makes room for all of them.
  const below = new Map<number, number>();
  const above = new Map<number, number>();
  const add = (m: Map<number, number>, node: number, v: number): void => {
    if (v > 0) m.set(node, (m.get(node) ?? 0) + v);
  };
  edges.forEach((e, ei) => {
    if (direct[ei]!) return;
    add(below, e.reversed ? e.head : e.tail, e.reversed ? e.headEnd : e.tailEnd);
    add(above, e.reversed ? e.tail : e.head, e.reversed ? e.tailEnd : e.headEnd);
  });
  edges.forEach((e, ei) => {
    if (direct[ei]! || (e.tailEnd <= 0 && e.headEnd <= 0)) return;
    const a = e.reversed ? e.head : e.tail;
    const b = e.reversed ? e.tail : e.head;
    const ra = RANK[a]!;
    const rb = RANK[b]!;
    // Every edge runs from a lower rank to a higher one once `orient` has run.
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

// A gap can contain pieces of long edges. Count a marker only at the piece
// touching its node, and only if its track is the one nearest that node.
function markOuterHeads(
  marked: Uint8Array,
  pieces: Pieces,
  starts: Int32Array,
  edges: LEdge[],
  counts: Int32Array
): void {
  for (let i = 0; i < edges.length; i++) {
    const first = starts[i]!;
    const last = starts[i + 1]! - 1;
    if (first > last) continue;
    const edge = edges[i]!;
    const top = pieces.rank[first]!;
    const bottom = pieces.rank[last]!;
    if (counts[top]! > 1 && pieces.track[first] === 0 && edge.heads & (edge.reversed ? 1 : 2))
      marked[top]! |= 1;
    if (
      counts[bottom]! > 1 &&
      pieces.track[last] === counts[bottom]! - 1 &&
      edge.heads & (edge.reversed ? 2 : 1)
    )
      marked[bottom]! |= 2;
  }
}

// Exported for tests.
export interface Graph {
  n: number;
  real: number;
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
  const n = nodes.length;
  const m = edges.length;
  if (m === 0) return;
  const start = i32(n + 1);
  // 1 for a node with an incoming edge: not a source.
  const fed = u8(n);
  for (let i = 0; i < m; i++) {
    const e = edges[i]!;
    e.reversed = nodes[e.head]!.kind === Kind.StartPort || nodes[e.tail]!.kind === Kind.EndPort;
    if (!e.reversed) {
      start[e.tail + 1]!++;
      fed[e.head] = 1;
    }
  }
  const fill = i32(n);
  const cursor = i32(n);
  for (let i = 0; i < n; i++) {
    const s = start[i]!;
    fill[i] = s;
    cursor[i] = s;
    start[i + 1]! += s;
  }
  const out = i32(start[n]!);
  for (let i = 0; i < m; i++) if (!edges[i]!.reversed) out[fill[edges[i]!.tail]!++] = i;
  const state = u8(n);
  const stack = i32(n);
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
  const n = nodes.length;
  const m = edges.length;
  const from = i32(m);
  const to = i32(m);
  const len = i32(m);
  const outStart = i32(n + 1);
  const inStart = i32(n + 1);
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
  const of = i32(n);
  const inf = i32(n);
  const indeg = i32(n);
  const r = i32(n);
  const topo = i32(n);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const os = outStart[i]!;
    const is = inStart[i]!;
    const degIn = inStart[i + 1]!;
    of[i] = os;
    inf[i] = is;
    outStart[i + 1]! += os;
    inStart[i + 1]! += is;
    // Start ports go above every node later, so they don't push their targets down a rank.
    if (nodes[i]!.kind === Kind.StartPort) r[i] = -step;
    indeg[i] = degIn;
    if (degIn === 0) topo[count++] = i;
  }
  const outE = i32(m);
  const inE = i32(m);
  for (let i = 0; i < m; i++) {
    outE[of[from[i]!]!++] = i;
    inE[inf[to[i]!]!++] = i;
  }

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

  let min = Infinity;
  let max = -Infinity;
  let startPorts = false;
  for (let i = 0; i < n; i++) {
    const kind = nodes[i]!.kind;
    if (kind === Kind.StartPort) startPorts = true;
    if (kind === Kind.StartPort || kind === Kind.EndPort) continue;
    const ri = r[i]!;
    if (ri < min) min = ri;
    if (ri > max) max = ri;
  }
  if (min === Infinity) {
    min = 0;
    max = 0;
  }
  const base = startPorts ? min - step : min;
  for (let i = 0; i < n; i++) {
    const kind = nodes[i]!.kind;
    let ri = r[i]!;
    if (kind === Kind.StartPort) ri = min - step;
    else if (kind === Kind.EndPort) ri = max + step;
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
  for (let k = start[v]!; k < start[v + 1]!; k++)
    if (kinds[list[k]!]! !== End.Held) ids.push(list[k]!);
  if (ids.length < 2) return 0;
  const fill = (share: (leaves: boolean, same: boolean) => number): number => {
    let total = 0;
    room[0] = 0;
    for (let k = 1; k < ids.length; k++) {
      const same = kinds[ids[k]!]! === kinds[ids[k - 1]!]!;
      room[k] = share(same && kinds[ids[k]!]! === End.Leaves, same);
      total += room[k]!;
    }
    return total;
  };
  let total = fill(() => 1);
  if (span / total < M.minPitch) total = fill((leaves) => (leaves ? 0.5 : 1));
  if (span / total < M.minPitch) total = fill((_leaves, same) => (same ? 0 : 1));
  if (total === 0) return 0;
  const pitch = Math.min(M.portPitch, span / total);
  for (let k = 1; k < ids.length; k++) room[k]! *= pitch;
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
    if (span <= 0 || nodes[v]!.kind !== Kind.Node) continue;
    for (let side = 0; side < 2; side++) {
      const ids: number[] = [];
      const room: number[] = [];
      const total = sideEnds(g, v, side, span, side === 0 ? ETK : EFK, ids, room);
      if (ids.length === 0) continue;
      if (total !== 0) {
        const dx = side === 0 ? ETD : EFD;
        let at = -total / 2;
        for (let k = 0; k < ids.length; k++) {
          at += room[k]!;
          dx[ids[k]!] = at;
        }
      }
      if (ids.length === 1) room[0] = 0;
      const start = side === 0 ? predStart : succStart;
      const list = side === 0 ? predE : succE;
      // Left to right, as `ids` is (`sortNeighbours`).
      const all: number[] = [];
      for (let k = start[v]!; k < start[v + 1]!; k++) all.push(list[k]!);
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
    if (KIND[u]! !== Kind.Dummy || !empty[RANK[u]!]!) break;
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
  for (const [r, kind] of [
    [0, Kind.StartPort],
    [maxRank, Kind.EndPort],
  ] as const) {
    const s = layerStart[r]!;
    const end = layerStart[r + 1]!;
    const to: number[] = [];
    for (let i = s; i < end; i++) {
      const v = order[i]!;
      const start = kind === Kind.StartPort;
      if (
        KIND[v]! !== kind ||
        (start ? succStart[v + 1]! - succStart[v]! : predStart[v + 1]! - predStart[v]!) !== 1
      )
        break;
      const e = follow(
        g,
        empty,
        start ? succE[succStart[v]!]! : predE[predStart[v]!]!,
        start ? 1 : 0
      );
      const at = start ? xs[ET[e]!]! + ETD[e]! : xs[EF[e]!]! + EFD[e]!;
      if (to.length > 0 && at < to[to.length - 1]! + TWIN) break;
      to.push(at);
    }
    if (to.length === 0 || to.length !== end - s) continue;
    for (let i = s; i < end; i++) xs[order[i]!] = to[i - s]!;
  }
}

// How many ends that may move along it each node has on the side its edges arrive at, and on
// the other. An end that has a side to itself keeps to the middle; ends that share one cannot
// all be there, so those may move.
function freeEnds(g: Graph, EFK: Uint8Array, ETK: Uint8Array): [Int32Array, Int32Array] {
  const free: [Int32Array, Int32Array] = [i32(g.n), i32(g.n)];
  for (let e = 0; e < g.EF.length; e++) {
    if (ETK[e]! !== End.Held) free[0][g.ET[e]!]!++;
    if (EFK[e]! !== End.Held) free[1][g.EF[e]!]!++;
  }
  return free;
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
  const { n, real, maxRank, layerStart, order } = g;
  if (n === real) return;
  const a: Align = { g, nodes, xs, free, opt, empty, done: u8(n), chain: [] };
  for (let r = 1; r < maxRank; r++) {
    for (let i = layerStart[r]!, iEnd = layerStart[r + 1]!; i < iEnd; i++) {
      const v = order[i]!;
      if (a.done[v]! || !inPlace(a, v)) continue;
      alignEdge(a, v);
    }
  }
}

// What `alignLabels` works on: the labels and bends already lined up (`done`), and those of the
// edge at hand (`chain`).
interface Align {
  g: Graph;
  nodes: LNode[];
  xs: Float64Array;
  free: [Int32Array, Int32Array];
  opt: LayeredOptions;
  empty: Uint8Array | undefined;
  done: Uint8Array;
  chain: number[];
}

// Whether `v` is a label, or a bend in a rank that holds something besides bends.
function inPlace({ g, empty }: Align, v: number): boolean {
  const k = g.KIND[v]!;
  return (
    k === Kind.Label || (k === Kind.Dummy && !(empty !== undefined && empty[g.RANK[v]!]! === 1))
  );
}

function endCount(a: Align, e: number, side: number): number {
  const { g, nodes, free } = a;
  const u = side === 0 ? g.EF[e]! : g.ET[e]!;
  return u < g.real && nodes[u]!.kind === Kind.Node ? free[1 - side]![u]! : 0;
}

function endX(a: Align, e: number, side: number): number {
  const { g, xs } = a;
  return side === 0 ? xs[g.EF[e]!]! + g.EFD[e]! : xs[g.ET[e]!]! + g.ETD[e]!;
}

// The place between `lo` and `hi` that is in line with one of two ends, or else nearest the first choice.
function choose(a: Align, x: number, upE: number, downE: number, lo: number, hi: number): number {
  const upX = endX(a, upE, 0);
  const upC = endCount(a, upE, 0);
  const downX = endX(a, downE, 1);
  const downC = endCount(a, downE, 1);
  const upFirst = upC !== downC ? upC < downC : Math.abs(upX - x) <= Math.abs(downX - x);
  const first = upFirst ? upX : downX;
  const second = upFirst ? downX : upX;
  if (first >= lo && first <= hi) return first;
  if (second >= lo && second <= hi) return second;
  return Math.max(lo, Math.min(hi, first));
}

function roomBound({ g, xs, opt }: Align, v: number, dir: number): number {
  const r = g.RANK[v]!;
  const s = g.layerStart[r]!;
  const i = s + g.pos[v]!;
  if (dir < 0 ? i <= s : i + 1 >= g.layerStart[r + 1]!) return dir < 0 ? -Infinity : Infinity;
  const o = g.order[i + dir]!;
  const clear =
    (dir < 0 ? g.RIGHT[o]! : g.LEFT[o]!) +
    g.W[v]! / 2 +
    gapBetween(g.KIND[o]!, g.KIND[v]!, opt.nodeSep, opt.edgeSep);
  return xs[o]! - dir * clear;
}

// Lines up the labels and bends of the edge through `v`: all on one line where they share room
// for one, else each with the nearest point above or below that is held in place.
function alignEdge(a: Align, v: number): void {
  const { g, xs, chain } = a;
  const { KIND, ET, succE, succStart, predE, predStart } = g;
  const top = topOf(g, v);
  let bottom = top;
  let lo = -Infinity;
  let hi = Infinity;
  chain.length = 0;
  for (let d = top; isDummy(KIND[d]!); d = ET[succE[succStart[d]!]!]!) {
    bottom = d;
    if (!inPlace(a, d)) continue;
    a.done[d] = 1;
    chain.push(d);
    lo = Math.max(lo, roomBound(a, d, -1));
    hi = Math.min(hi, roomBound(a, d, 1));
  }
  if (!(lo <= hi)) {
    alignEach(a);
    return;
  }
  const x = choose(a, xs[chain[0]!]!, predE[predStart[top]!]!, succE[succStart[bottom]!]!, lo, hi);
  for (const d of chain) xs[d] = x;
}

// The first bend or label of the edge through `v`, going up.
function topOf(g: Graph, v: number): number {
  const { KIND, EF, predE, predStart } = g;
  let top = v;
  for (;;) {
    const u = EF[predE[predStart[top]!]!]!;
    if (!isDummy(KIND[u]!)) return top;
    top = u;
  }
}

// Brings each label and bend of the chain into line with the nearest point above or below that
// is held in place, within its own room.
function alignEach(a: Align): void {
  const { g, xs, empty, chain } = a;
  const { succE, succStart, predE, predStart } = g;
  for (const d of chain) {
    const least = roomBound(a, d, -1);
    const most = roomBound(a, d, 1);
    if (least > most) continue;
    xs[d] = choose(
      a,
      xs[d]!,
      follow(g, empty, predE[predStart[d]!]!, 0),
      follow(g, empty, succE[succStart[d]!]!, 1),
      least,
      most
    );
  }
}

type SettleCtx = [
  g: Graph,
  nodes: LNode[],
  xs: Float64Array,
  EFK: Uint8Array,
  ETK: Uint8Array,
  free: [Int32Array, Int32Array],
  empty: Uint8Array | undefined,
  sum: Float64Array,
  count: Int32Array,
  lo: number,
  hi: number,
];

function wantedOffset(
  sc: SettleCtx,
  e: number,
  side: number,
  v: number,
  span: number,
  again: boolean
): number {
  const [g, nodes, xs, EFK, ETK, free, empty] = sc;
  if (free[side]![v]! < 2) return 0;
  e = follow(g, empty, e, side);
  const { real, W, EF, ET, EFD, ETD, M } = g;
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
    nodes[u]!.kind === Kind.Node &&
    (side === 0 ? EFK : ETK)[e]! !== End.Held &&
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
  sc: SettleCtx,
  s: Side,
  dx: Float64Array,
  k: number,
  size: number,
  again: boolean
): boolean {
  const [, , , , , , , sum, count, lo, hi] = sc;
  const { v, side, span, ids, room } = s;
  let len = 0;
  let before = 0;
  for (let j = 0; j < size; j++) {
    if (j > 0) before += room[k + j]!;
    sum[len] = wantedOffset(sc, ids[k + j]!, side, v, span, again) - before;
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
    const level =
      hi - total < lo
        ? (lo + hi - total) / 2
        : Math.max(lo, Math.min(hi - total, sum[b]! / count[b]!));
    for (let c = 0, cb = count[b]!; c < cb; c++, j++) {
      if (j > 0) before += room[k + j]!;
      const id = ids[k + j]!;
      if (Math.abs(dx[id]! - level - before) > 0.01) moved = true;
      dx[id] = level + before;
    }
  }
  return moved;
}

function settleHeldSide(sc: SettleCtx, s: Side, dx: Float64Array, again: boolean): boolean {
  const [g, , , EFK, ETK] = sc;
  const { side, span, all } = s;
  const kinds = side === 0 ? ETK : EFK;
  let k = 0;
  sc[9] = -span / 2;
  let moved = false;
  for (let i = 0; i <= all.length; i++) {
    const held = i < all.length && kinds[all[i]!]! === End.Held;
    if (i < all.length && !held) continue;
    let size = 0;
    for (let j = i - 1; j >= 0 && kinds[all[j]!]! !== End.Held; j--) size++;
    sc[10] = held ? dx[all[i]!]! - g.M.portPitch : span / 2;
    if (size > 0) {
      if (fitIsotonicRun(sc, s, dx, k, size, again)) moved = true;
      k += size;
    }
    if (held) sc[9] = dx[all[i]!]! + g.M.portPitch;
  }
  return moved;
}

// Once the nodes have their places, moves an end along its side when that lets its edge run
// straight: when the point the edge runs to, or some part of the side it runs to, is in line
// with the end's own side. Any other end leans towards the point its edge runs to, where its
// side is long enough, and an end with a side to itself stays in the middle. On a group, the
// ends keep clear of the points where other edges pass through its border.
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
  let maxIds = 1;
  for (const s of sides) maxIds = Math.max(maxIds, s.ids.length);
  const sc: SettleCtx = [g, nodes, xs, EFK, ETK, free, empty, f64(maxIds), i32(maxIds), 0, 0];
  for (let pass = 0, moved = true; moved && pass < 6; pass++) {
    moved = false;
    const again = pass > 0;
    for (const s of sides) {
      const dx = s.side === 0 ? g.ETD : g.EFD;
      if (s.all.length !== s.ids.length) {
        if (settleHeldSide(sc, s, dx, again)) moved = true;
      } else if (s.ids.length === 1) {
        const id = s.ids[0]!;
        if (Math.abs(dx[id]!) > 0.01) moved = true;
        dx[id] = 0;
      } else {
        sc[9] = -s.span / 2;
        sc[10] = s.span / 2;
        if (fitIsotonicRun(sc, s, dx, 0, s.ids.length, again)) moved = true;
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
  const { KIND, RANK, EF, ET, EFD, ETD, M } = g;
  const segs = EF.length;
  if (segs === 0) return;
  const a = i32(segs);
  const b = i32(segs);
  const da = f64(segs);
  const db = f64(segs);
  let ec = 0;
  let hasNear = false;
  for (let e = 0; e < segs; e++) {
    const u = EF[e]!;
    if (empty !== undefined && KIND[u]! === Kind.Dummy && empty[RANK[u]!]! === 1) continue;
    const f = follow(g, empty, e, 1);
    const v = ET[f]!;
    const aDx = EFD[e]!;
    const bDx = ETD[f]!;
    a[ec] = u;
    b[ec] = v;
    da[ec] = aDx;
    db[ec] = bDx;
    const d = Math.abs(xs[v]! + bDx - xs[u]! - aDx);
    if (d >= 0.01 && d <= M.bendSnap) hasNear = true;
    ec++;
  }
  if (!hasNear) return;
  const block = i32(g.n);
  const members: number[][] = new Array<number[]>(g.n);
  for (let i = 0; i < g.n; i++) {
    block[i] = i;
    members[i] = [i];
  }
  const s: Snap = { g, xs, opt, a, b, da, db, count: ec, block, members };
  for (const k of nearEnds(s)) snapOne(s, k);
}

// What `snap` works on: each edge from one point that is held in place to the next (`a` to `b`,
// with the offsets of its ends), and the blocks of nodes that are in line and move as one.
interface Snap {
  g: Graph;
  xs: Float64Array;
  opt: LayeredOptions;
  a: Int32Array;
  b: Int32Array;
  da: Float64Array;
  db: Float64Array;
  count: number;
  block: Int32Array;
  members: number[][];
}

// How far edge `k` is from straight.
function offAt(s: Snap, k: number): number {
  return s.xs[s.b[k]!]! + s.db[k]! - s.xs[s.a[k]!]! - s.da[k]!;
}

// Puts the blocks of `x` and `y` together, the smaller into the larger.
function join(s: Snap, x: number, y: number): void {
  const { block, members } = s;
  let keep = block[x]!;
  let drop = block[y]!;
  if (keep === drop) return;
  if (members[keep]!.length < members[drop]!.length) {
    const t = keep;
    keep = drop;
    drop = t;
  }
  const keepList = members[keep]!;
  for (const v of members[drop]!) {
    block[v] = keep;
    keepList.push(v);
  }
  members[drop] = [];
}

// Joins the ends of each straight edge, and gives the edges near enough to straight to snap,
// nearest first.
function nearEnds(s: Snap): number[] {
  const { M } = s.g;
  const near: number[] = [];
  for (let k = 0; k < s.count; k++) {
    const d = Math.abs(offAt(s, k));
    if (d < 0.01) join(s, s.a[k]!, s.b[k]!);
    else if (d <= M.bendSnap) near.push(k);
  }
  return near.sort((x, y) => Math.abs(offAt(s, x)) - Math.abs(offAt(s, y)) || x - y);
}

// Snaps edge `k` straight if it is still near: the smaller of the two blocks moves, if it can;
// else the other.
function snapOne(s: Snap, k: number): void {
  const { block, members } = s;
  const d = offAt(s, k);
  if (Math.abs(d) < 0.01) {
    join(s, s.a[k]!, s.b[k]!);
    return;
  }
  if (Math.abs(d) > s.g.M.bendSnap || block[s.a[k]!]! === block[s.b[k]!]!) return;
  const upper = block[s.a[k]!]!;
  const lower = block[s.b[k]!]!;
  const first = members[upper]!.length <= members[lower]!.length ? upper : lower;
  const second = first === upper ? lower : upper;
  if (shiftBlock(s, first, first === upper ? d : -d, d)) {
    join(s, s.a[k]!, s.b[k]!);
    return;
  }
  if (shiftBlock(s, second, second === upper ? d : -d, d)) {
    join(s, s.a[k]!, s.b[k]!);
  }
}

// Moves block `id` by `shift`, if it may: a block with a node in it only by `snap`'s small
// distance, and only where those beside it keep their room. `d` is the edge's offset.
function shiftBlock(s: Snap, id: number, shift: number, d: number): boolean {
  const { KIND, M } = s.g;
  const members = s.members[id]!;
  if (Math.abs(d) > M.snap) {
    for (const v of members) if (KIND[v]! !== Kind.Dummy) return false;
  }
  for (const v of members) if (!roomBeside(s, id, v, shift)) return false;
  for (const v of members) s.xs[v]! += shift;
  return true;
}

// Whether node `v` of block `id` can move by `shift` and keep its room from those beside it.
function roomBeside(s: Snap, id: number, v: number, shift: number): boolean {
  const { RANK, layerStart, order, pos } = s.g;
  const start = layerStart[RANK[v]!]!;
  const end = layerStart[RANK[v]! + 1]!;
  const i = start + pos[v]!;
  return (
    (i === start || roomTo(s, id, v, order[i - 1]!, -1, shift)) &&
    (i + 1 === end || roomTo(s, id, v, order[i + 1]!, 1, shift))
  );
}

// Whether node `v` keeps its room from its neighbour `w` on `side` (-1 left, 1 right) once it has
// moved by `shift`; a neighbour in its own block moves with it.
function roomTo(s: Snap, id: number, v: number, w: number, side: number, shift: number): boolean {
  if (s.block[w]! === id) return true;
  const gap = halfRoom(s.g, s.opt, v, side) + halfRoom(s.g, s.opt, w, -side);
  return !(side * (s.xs[w]! - s.xs[v]! - shift) < gap - 0.01);
}

// Marks the ranks that hold nothing but the bends of edges, if there are any.
function emptyRanks(g: Graph): Uint8Array | undefined {
  const { maxRank, KIND, layerStart, order } = g;
  const empty = u8(maxRank + 1);
  let any = false;
  for (let r = 1; r < maxRank; r++) {
    let only = layerStart[r + 1]! > layerStart[r]!;
    for (let i = layerStart[r]!; only && i < layerStart[r + 1]!; i++)
      if (KIND[order[i]!]! !== Kind.Dummy) only = false;
    if (only) {
      empty[r] = 1;
      any = true;
    }
  }
  return any ? empty : undefined;
}

function sampleCurve(
  from: Float64Array,
  to: Float64Array,
  k: number,
  h: number,
  out: Float64Array
): void {
  const fk = from[k]!;
  const dx = to[k]! - fk;
  const c = ease(dx, h);
  for (let i = 0; i <= SAMPLES; i++) {
    const t = i / SAMPLES;
    const u = 1 - t;
    out[2 * i] = fk + dx * t * t * (3 - 2 * t);
    out[2 * i + 1] = h * (3 * c * t * u * u + 3 * (1 - c) * t * t * u + t * t * t);
  }
}

function reachesCurve(points: Float64Array, line: Float64Array, limit: number): boolean {
  // Allow rounding error in the cheap distance check before calling Math.hypot.
  const bound = limit * limit * (1 + 1e-9);
  for (let i = 0; i <= SAMPLES; i++) {
    const px = points[2 * i]!;
    const py = points[2 * i + 1]!;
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
}

function nearCurves(c: TrackCtx, a: number, b: number, height: number, limit: number): boolean {
  const [from, to, , , , , , , , , , M] = c;
  const h = Math.max(height / 2, height - 2 * M.levelLead);
  sampleCurve(from, to, a, h, LINE_A);
  sampleCurve(from, to, b, h, LINE_B);
  return reachesCurve(LINE_A, LINE_B, limit) || reachesCurve(LINE_B, LINE_A, limit);
}

function sortByLo(list: number[], LO: Float64Array): Int32Array {
  const len = list.length;
  const byLo = i32(len);
  for (let i = 0; i < len; i++) byLo[i] = i;
  if (len <= 24) {
    for (let i = 1; i < len; i++) {
      const idx = byLo[i]!;
      const lo = LO[list[idx]!]!;
      let j = i - 1;
      while (j >= 0 && LO[list[byLo[j]!]!]! > lo) {
        byLo[j + 1] = byLo[j]!;
        j--;
      }
      byLo[j + 1] = idx;
    }
  } else {
    byLo.sort((a, b) => LO[list[a]!]! - LO[list[b]!]!);
  }
  return byLo;
}

type TrackCtx = readonly [
  from: Float64Array,
  to: Float64Array,
  track: Int32Array,
  levels: Int32Array,
  wide: Uint8Array,
  port: Uint8Array,
  LO: Float64Array,
  HI: Float64Array,
  half: number,
  reachPad: number,
  curved: boolean,
  M: LayoutMetrics,
  trackCount: Int32Array,
  tall: Float64Array,
  inLevel?: Uint8Array,
  inBeside?: Uint8Array,
];

function pieceWithin(c: TrackCtx, x: number, k: number, o: number): number {
  const d = c[5][k]! || c[5][o]! ? c[8] : IN_LINE;
  return x >= c[6][k]! - d && x <= c[7][k]! + d ? 1 : 0;
}

function pieceOverlap(c: TrackCtx, a: number, b: number): boolean {
  const d = c[5][a]! || c[5][b]! ? c[8] : -IN_LINE;
  return c[6][a]! < c[7][b]! + d && c[6][b]! < c[7][a]! + d;
}

function pieceMates(c: TrackCtx, a: number, b: number): boolean {
  return Math.abs(c[0][a]! - c[0][b]!) < IN_LINE || Math.abs(c[1][a]! - c[1][b]!) < IN_LINE;
}

function ufFind(group: Int32Array, i: number): number {
  while (group[i]! !== i) i = group[i] = group[group[i]!]!;
  return i;
}

function weighPairs(
  c: TrackCtx,
  list: number[],
  group: Int32Array,
  clashes: number[][],
  above: number[][],
  sequence: Int32Array
): void {
  const [from, to, , , , , LO, HI, , reachPad] = c;
  const count = list.length;
  const after: number[][] = new Array<number[]>(count);
  for (let i = 0; i < count; i++) {
    clashes[i] = [];
    above[i] = [];
    after[i] = [];
  }
  const waiting = i32(count);
  const byLo = sortByLo(list, LO);
  for (let x = 0; x < count; x++) {
    const ix = byLo[x]!;
    const ax = list[ix]!;
    const reach = HI[ax]! + reachPad;
    for (let y = x + 1; y < count; y++) {
      const iy = byLo[y]!;
      const ay = list[iy]!;
      if (LO[ay]! > reach) break;
      const i = ix < iy ? ix : iy;
      const j = ix < iy ? iy : ix;
      const a = ix < iy ? ax : ay;
      const b = ix < iy ? ay : ax;
      const ov = pieceOverlap(c, a, b);
      if (ov && !pieceMates(c, a, b)) {
        clashes[i]!.push(j);
        clashes[j]!.push(i);
      }
      const ab = pieceWithin(c, to[a]!, b, a) + pieceWithin(c, from[b]!, a, b);
      const ba = pieceWithin(c, to[b]!, a, b) + pieceWithin(c, from[a]!, b, a);
      if (!ov && ab + ba === 0) continue;
      group[ufFind(group, i)] = ufFind(group, j);
      if (ab === ba) continue;
      const first = ab < ba ? i : j;
      const second = ab < ba ? j : i;
      above[second]!.push(first);
      after[first]!.push(second);
      waiting[second]!++;
    }
  }
  const placed = u8(count);
  for (let done = 0; done < count; done++) {
    let pick = -1;
    for (let i = 0; i < count; i++) {
      if (placed[i]!) continue;
      if (pick < 0 || waiting[i]! < waiting[pick]!) pick = i;
      if (waiting[i]! === 0) break;
    }
    placed[pick] = 1;
    sequence[done] = pick;
    for (const next of after[pick]!) waiting[next]!--;
  }
}

// Gives the pieces of one gap in `list` their tracks, and each the number of tracks that the
// pieces it has to do with take between them, counting its own from the first of those.
// Returns the number of tracks. The pieces come without tracks.
function layTracks(c: TrackCtx, list: number[]): number {
  const [, , track, levels, , , LO, HI, , , curved] = c;
  const count = list.length;
  if (count === 0) return 0;
  if (count === 1) {
    const k0 = list[0]!;
    track[k0] = 0;
    levels[k0] = 1;
    return 1;
  }
  list.sort((a, b) => HI[b]! - LO[b]! - (HI[a]! - LO[a]!) || LO[a]! - LO[b]! || a - b);
  const group = i32(count);
  for (let i = 0; i < count; i++) group[i] = i;
  const weighed = count <= MAX_WEIGHED;
  const sequence = i32(count);
  const clashes: number[][] | undefined = weighed ? new Array<number[]>(count) : undefined;
  const above: number[][] | undefined = weighed ? new Array<number[]>(count) : undefined;
  if (weighed) weighPairs(c, list, group, clashes!, above!, sequence);
  else for (let i = 0; i < count; i++) sequence[i] = i;
  const takenStamp = weighed ? i32(count + 1) : undefined;
  const onTrack: number[][] = [];
  let rows = 0;
  for (let s = 0; s < count; s++) {
    const at = sequence[s]!;
    const k = list[at]!;
    let t = 0;
    if (above) {
      for (const prev of above[at]!) {
        const ti = track[list[prev]!]!;
        if (ti >= t) t = ti + 1;
      }
    }
    if (weighed) {
      const stamp = s + 1;
      for (const other of clashes![at]!) {
        const ti = track[list[other]!]!;
        if (ti >= 0) takenStamp![ti] = stamp;
      }
      while (takenStamp![t]! === stamp) t++;
    } else {
      while (onTrack[t]?.some((other) => pieceOverlap(c, k, other) && !pieceMates(c, k, other)))
        t++;
      (onTrack[t] ??= []).push(k);
    }
    track[k] = t;
    if (t >= rows) rows = t + 1;
  }
  const first = i32(count).fill(rows);
  const last = i32(count).fill(-1);
  for (let i = 0; i < count; i++) {
    const root = ufFind(group, i);
    const ti = track[list[i]!]!;
    first[root] = Math.min(first[root]!, ti);
    last[root] = Math.max(last[root]!, ti);
  }
  for (let i = 0; i < count; i++) {
    const root = ufFind(group, i);
    const li = list[i]!;
    levels[li] = last[root]! - first[root]! + 1;
    if (curved) track[li]! -= first[root]!;
  }
  return rows;
}

function markNearLevels(c: TrackCtx, all: number[], byLo: Int32Array, rm: number): number {
  const [from, to, , , wide, , LO, HI, , reachPad, , M, , , inLevelArg] = c;
  const inLevel = inLevelArg!;
  const len = all.length;
  let added = 0;
  for (let x = 0; x < len; x++) {
    const a = all[byLo[x]!]!;
    const reach = HI[a]! + reachPad;
    const aDir = from[a]! < to[a]!;
    const aWide = wide[a]! === 1;
    for (let y = x + 1; y < len; y++) {
      const b = all[byLo[y]!]!;
      if (LO[b]! > reach) break;
      if (
        (inLevel[a]! && inLevel[b]!) ||
        !pieceOverlap(c, a, b) ||
        pieceMates(c, a, b) ||
        aDir !== from[b]! < to[b]!
      )
        continue;
      const lim = aWide || wide[b]! === 1 ? M.levelClear : M.levelTouch;
      if (nearCurves(c, a, b, rm, lim)) {
        added += 1 - inLevel[a]! + (1 - inLevel[b]!);
        inLevel[a] = 1;
        inLevel[b] = 1;
      }
    }
  }
  return added;
}

function assignCurvedRank(c: TrackCtx, r: number, all: number[], rm: number): void {
  const [
    from,
    to,
    track,
    levels,
    wide,
    ,
    LO,
    HI,
    ,
    reachPad,
    ,
    ,
    trackCount,
    tall,
    inLevelArg,
    inBesideArg,
  ] = c;
  const inLevel = inLevelArg!;
  const inBeside = inBesideArg!;
  const len = all.length;
  if (len < 2 || len > MAX_WEIGHED) return;
  const far: number[] = [];
  for (let i = 0; i < len; i++) if (wide[all[i]!]! === 1) far.push(all[i]!);
  let levelCount = 0;
  if (far.length >= 2) {
    layTracks(c, far);
    for (const k of far) {
      if (levels[k]! > 1) {
        inLevel[k] = 1;
        levelCount++;
      }
      track[k] = -1;
      levels[k] = 0;
    }
  }
  const byLo = sortByLo(all, LO);
  levelCount += markNearLevels(c, all, byLo, rm);
  if (levelCount === 0) return;
  let crossing = 0;
  let alongside = 0;
  for (let x = 0; x < len; x++) {
    const a = all[byLo[x]!]!;
    const reach = HI[a]! + reachPad;
    const aLvl = inLevel[a]! === 1;
    const aDir = from[a]! < to[a]!;
    for (let y = x + 1; y < len; y++) {
      const b = all[byLo[y]!]!;
      if (LO[b]! > reach) break;
      const bLvl = inLevel[b]! === 1;
      if (aLvl && bLvl) {
        if (!pieceOverlap(c, a, b)) continue;
        if (aDir !== from[b]! < to[b]!) crossing++;
        else if (!pieceMates(c, a, b)) alongside++;
      } else if (
        (aLvl || bLvl) &&
        (pieceOverlap(c, a, b) ||
          pieceWithin(c, to[a]!, b, a) +
            pieceWithin(c, from[b]!, a, b) +
            pieceWithin(c, to[b]!, a, b) +
            pieceWithin(c, from[a]!, b, a) >
            0)
      ) {
        inBeside[a] = 1;
        inBeside[b] = 1;
      }
    }
  }
  if (crossing > alongside) {
    let tr = tall[r]!;
    for (let i = 0; i < len; i++) tr = Math.max(tr, (HI[all[i]!]! - LO[all[i]!]!) * CROSSED_SLOPE);
    tall[r] = tr;
    return;
  }
  const members: number[] = [];
  for (let i = 0; i < len; i++) {
    const k = all[i]!;
    if (inLevel[k]! || (wide[k]! !== 1 && inBeside[k]!)) members.push(k);
  }
  layTracks(c, members);
  let most = 0;
  for (const k of members) most = Math.max(most, levels[k]!);
  trackCount[r] = most;
}

// Gives every piece that does not run straight down a track across its gap, and counts the
// tracks of each gap. Two pieces in one gap share a track only where they cannot be mistaken
// for each other: where they do not overlap, or where they leave from or arrive at the same
// point, as the branches of a tree do. Which of two goes above the other is whichever makes
// them cross less. With `curved`, the tracks are levels for curves to turn onto, and only the
// pieces that would run along or too near another get one: each group of those counts its
// tracks from its own first. `room` is the height of the gap under each rank, and `tall`
// receives the height that a gap whose curves mostly cross each other should have instead of levels.
function assignTracks(
  pieces: Pieces,
  trackCount: Int32Array,
  curved: boolean,
  room: Float64Array,
  tall: Float64Array,
  M: LayoutMetrics
): void {
  const { from, to, rank, track, levels, wide, port, count: total } = pieces;
  if (total === 0) return;
  track.fill(-1, 0, total);
  const half = M.trackPitch / 2;
  const rankCount = trackCount.length;
  const byRank: (number[] | undefined)[] = new Array<number[] | undefined>(rankCount);
  let activeRanks = 0;
  for (let k = 0; k < total; k++) {
    if (Math.abs(from[k]! - to[k]!) < (port[k]! ? 1e-9 : IN_LINE)) continue;
    const rk = rank[k]!;
    let list = byRank[rk];
    if (!list) {
      byRank[rk] = list = [];
      activeRanks++;
    }
    list.push(k);
  }
  if (activeRanks === 0) return;
  const LO = f64(total);
  const HI = f64(total);
  for (let k = 0; k < total; k++) {
    LO[k] = Math.min(from[k]!, to[k]!);
    HI[k] = Math.max(from[k]!, to[k]!);
  }
  const c: TrackCtx = [
    from,
    to,
    track,
    levels,
    wide,
    port,
    LO,
    HI,
    half,
    Math.max(4 * IN_LINE, half),
    curved,
    M,
    trackCount,
    tall,
    curved ? u8(total) : undefined,
    curved ? u8(total) : undefined,
  ];
  for (let r = 0; r < rankCount; r++) {
    const all = byRank[r];
    if (!all) continue;
    if (!curved) trackCount[r] = layTracks(c, all);
    else assignCurvedRank(c, r, all, room[r]!);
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
  const { maxRank, EF, ET, EFD, ETD, succStart, succE, predStart, predE, layerStart, order } = g;

  const want = f64(xs.length);
  // The points that each bend's edge runs between, across the ranks that hold only bends.
  const from = f64(xs.length);
  const to = f64(xs.length);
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
      let j = i;
      for (
        ;
        j < row.length &&
        Math.abs(from[row[j]!]! - from[row[i]!]!) < TWIN &&
        Math.abs(to[row[j]!]! - to[row[i]!]!) < TWIN;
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
    let labels = false;
    let others = false;
    for (let i = layerStart[r]!; i < layerStart[r + 1]!; i++) {
      const kind = KIND[order[i]!]!;
      if (kind === Kind.Label) labels = true;
      else if (kind !== Kind.Dummy) others = true;
    }
    if (labels && !others) {
      labelled[r] = 1;
      any = true;
    }
  }
  if (!any) return;
  for (let ei = 0; ei < firstDummy.length; ei++) {
    const d0 = firstDummy[ei]!;
    if (d0 < 0) continue;
    for (let d = d0, end = d0 + span[ei]! - 1; d < end; d++) {
      if (KIND[d]! !== Kind.Dummy || !labelled[RANK[d]!]!) continue;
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
          KIND[label]! === Kind.Label &&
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

// Keep groups contiguous, ordering each by its mean key. Exported for tests.
export function groupArranger(
  n: number,
  layerStart: Int32Array,
  order: Int32Array,
  pos: Int32Array,
  GRP: Int32Array | undefined,
  groupParent: Int32Array | undefined
): (r: number, key: Float64Array) => void {
  if (!GRP) return () => undefined;
  const groups = groupParent ? groupParent.length : 0;
  const depth = i32(groups);
  for (let gr = 0; gr < groups; gr++) for (let p = gr; p >= 0; p = groupParent![p]!) depth[gr]!++;
  const groupSum = f64(groups);
  const groupMean = f64(groups);
  const groupCount = i32(groups);
  const groupFirst = i32(groups);
  const touched = i32(groups);
  let touchedCount = 0;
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
  return (r: number, key: Float64Array): void => {
    const s = layerStart[r]!;
    const e = layerStart[r + 1]!;
    const len = e - s;
    if (len < 2) {
      if (len === 1) pos[order[s]!] = 0;
      return;
    }
    for (let t = 0; t < touchedCount; t++) {
      const gr = touched[t]!;
      groupSum[gr] = 0;
      groupCount[gr] = 0;
    }
    touchedCount = 0;
    let odd = false;
    for (let i = s; i < e; i++) {
      const v = order[i]!;
      const kv = key[v]!;
      if (kv - kv !== 0 || pos[v]! !== i - s) odd = true;
      for (let gr = GRP[v]!; gr >= 0; gr = groupParent![gr]!) {
        if (groupCount[gr]! === 0) {
          groupFirst[gr] = i;
          touched[touchedCount++] = gr;
        }
        groupSum[gr]! += kv;
        groupCount[gr]!++;
      }
    }
    for (let t = 0; t < touchedCount; t++) {
      const gr = touched[t]!;
      const m = groupSum[gr]! / groupCount[gr]!;
      groupMean[gr] = m;
      if (m - m !== 0) odd = true;
    }
    curKey = key;
    curS = s;
    let k = s + 1;
    if (!odd) while (k < e && compare(order[k - 1]!, order[k]!) < 0) k++;
    if (odd || (k < e && len > 24)) {
      order.set(Array.from(order.subarray(s, e)).sort(compare), s);
    } else if (k < e) {
      for (let i = s + 1; i < e; i++) {
        const item = order[i]!;
        let j = i - 1;
        while (j >= s && compare(item, order[j]!) < 0) {
          order[j + 1] = order[j]!;
          j--;
        }
        order[j + 1] = item;
      }
    }
    for (let i = s; i < e; i++) pos[order[i]!] = i - s;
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

function sortTargetRange(targets: Int32Array, t0: number, t: number): void {
  if (t - t0 <= 12) {
    for (let a = t0 + 1; a < t; a++) {
      const item = targets[a]!;
      let b = a - 1;
      while (b >= t0 && targets[b]! > item) {
        targets[b + 1] = targets[b]!;
        b--;
      }
      targets[b + 1] = item;
    }
  } else {
    targets.subarray(t0, t).sort();
  }
}

function countPlainCrossings(
  g: Graph,
  succTarget: Int32Array,
  targets: Int32Array,
  tree: Int32Array
): number {
  const { maxRank, layerStart, order, pos, succStart } = g;
  let total = 0;
  for (let r = 0; r < maxRank; r++) {
    const southLen = layerStart[r + 2]! - layerStart[r + 1]!;
    if (southLen < 2) continue;
    let t = 0;
    const rEnd = layerStart[r + 1]!;
    for (let i = layerStart[r]!; i < rEnd; i++) {
      const v = order[i]!;
      const from = succStart[v]!;
      const to = succStart[v + 1]!;
      if (to === from) continue;
      if (to - from === 1) {
        targets[t++] = pos[succTarget[from]!]!;
      } else {
        const t0 = t;
        for (let k = from; k < to; k++) targets[t++] = pos[succTarget[k]!]!;
        sortTargetRange(targets, t0, t);
      }
    }
    if (t > 1) total += crossed(targets, t, southLen, tree);
  }
  return total;
}

type OffsetPlaces = readonly [
  place: Int32Array,
  placeIn: Int32Array,
  places: Int32Array,
  leaving: Int32Array,
  mixed: Uint8Array,
];

type CrossCtx = readonly [
  g: Graph,
  nodes: LNode[],
  pinned: boolean,
  predSource: Int32Array,
  succTarget: Int32Array,
  predOff: Float64Array | undefined,
  succOff: Float64Array | undefined,
  bary: Float64Array,
  moving: Int32Array,
  spare: Int32Array,
  arrange: (r: number, key: Float64Array) => void,
];

function countOffsetCrossings(
  g: Graph,
  op: OffsetPlaces,
  targets: Int32Array,
  tree: Int32Array
): number {
  const { maxRank, EFD, succStart, predStart, predE, layerStart, order } = g;
  const [place, placeIn, places, leaving, mixed] = op;
  let total = 0;
  for (let r = 0; r < maxRank; r++) {
    let next = 0;
    for (let i = layerStart[r + 1]!, iEnd = layerStart[r + 2]!; i < iEnd; i++) {
      const v = order[i]!;
      for (let k = predStart[v]!, kEnd = predStart[v + 1]!; k < kEnd; k++) {
        const pe = predE[k]!;
        place[pe] = next + placeIn[pe]!;
      }
      next += places[v]!;
    }
    if (next < 2) continue;
    let t = 0;
    for (let i = layerStart[r]!; i < layerStart[r + 1]!; i++) {
      const v = order[i]!;
      const from = succStart[v]!;
      const to = succStart[v + 1]!;
      const t0 = t;
      for (let k = from; k < to; k++) targets[t++] = place[leaving[k]!]!;
      if (t - t0 < 2) continue;
      if (mixed[v]!) {
        for (let a = t0 + 1; a < t; a++) {
          const item = targets[a]!;
          const dx = EFD[leaving[from + a - t0]!]!;
          let b = a - 1;
          while (b >= t0 && EFD[leaving[from + b - t0]!]! === dx && targets[b]! > item) {
            targets[b + 1] = targets[b]!;
            b--;
          }
          targets[b + 1] = item;
        }
      } else {
        sortTargetRange(targets, t0, t);
      }
    }
    if (t > 1) total += crossed(targets, t, next, tree);
  }
  return total;
}

function savedSide(
  starts: Int32Array,
  adj: Int32Array,
  off: Float64Array | undefined,
  pos: Int32Array,
  a: number,
  b: number
): number {
  let c = 0;
  const b0 = starts[b]!;
  const b1 = starts[b + 1]!;
  for (let k = starts[a]!, a1 = starts[a + 1]!; k < a1; k++) {
    const x = off ? pos[adj[k]!]! + off[k]! : pos[adj[k]!]!;
    for (let j = b0; j < b1; j++) {
      const y = off ? pos[adj[j]!]! + off[j]! : pos[adj[j]!]!;
      if (x > y) c++;
      else if (y > x) c--;
    }
  }
  return c;
}

function countOutOfOrder(
  maxRank: number,
  real: number,
  layerStart: Int32Array,
  order: Int32Array
): number {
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

function transposePass(cx: CrossCtx): void {
  const [g, nodes, pinned, predSource, succTarget, predOff, succOff] = cx;
  const { real, maxRank, predStart, succStart, layerStart, order, pos, fixed, GRP } = g;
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
        const delta =
          savedSide(predStart, predSource, predOff, pos, a, b) +
          savedSide(succStart, succTarget, succOff, pos, a, b);
        if (delta <= 0) continue;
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

function sweepPass(cx: CrossCtx, down: boolean, biasRight: boolean): void {
  const [g, nodes, pinned, predSource, succTarget, predOff, succOff, bary, moving, spare, arrange] =
    cx;
  const { real, maxRank, predStart, succStart, layerStart, order, pos, fixed, GRP } = g;
  const starts = down ? predStart : succStart;
  const adj = down ? predSource : succTarget;
  const adjOff = down ? predOff : succOff;
  for (let step = 1; step <= maxRank; step++) {
    const r = down ? step : maxRank - step;
    if (fixed[r]!) continue;
    const s = layerStart[r]!;
    const e = layerStart[r + 1]!;
    let movable = 0;
    for (let i = s; i < e; i++) {
      const v = order[i]!;
      const pin = pinned && v < real ? nodes[v]!.pin : 0;
      if (pin !== 0) {
        bary[v] = pin * 1e9;
        moving[movable++] = v;
        continue;
      }
      const from = starts[v]!;
      const to = starts[v + 1]!;
      if (from === to) {
        bary[v] = GRP
          ? ((i - s) * (down ? s - layerStart[r - 1]! : layerStart[r + 2]! - e)) / (e - s)
          : -1;
        continue;
      }
      let sum = 0;
      for (let k = from; k < to; k++) {
        sum += pos[adj[k]!]!;
        if (adjOff) sum += adjOff[k]!;
      }
      bary[v] = sum / (to - from);
      moving[movable++] = v;
    }
    if (GRP) {
      arrange(r, bary);
      continue;
    }
    if (movable < 2) continue;
    sortByBary(moving, movable, bary, pos, biasRight, spare);
    if (movable === e - s) {
      for (let j = 0; j < movable; j++) {
        const v = moving[j]!;
        order[s + j] = v;
        pos[v] = j;
      }
    } else {
      let k = 0;
      for (let i = s; i < e; i++) {
        const v = bary[order[i]!]! !== -1 ? moving[k++]! : order[i]!;
        order[i] = v;
        pos[v] = i - s;
      }
    }
  }
}

function initOffsetPlaces(g: Graph, op: OffsetPlaces): void {
  const { n, EFD, ETD, succStart, predStart, predE } = g;
  const [, placeIn, places, leaving, mixed] = op;
  const arriving = copy(predE, predE.length);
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
}

function tryMirrorOrder(
  g: Graph,
  bestOrder: Int32Array,
  best: number,
  chosenOut: number,
  count: () => number
): void {
  const { maxRank, real, layerStart, order, pos } = g;
  for (let r = 0; r <= maxRank; r++) {
    for (let i = layerStart[r]!, j = layerStart[r + 1]! - 1; i < j; i++, j--) {
      const t = order[i]!;
      order[i] = order[j]!;
      order[j] = t;
    }
  }
  setPositions(maxRank, layerStart, order, pos);
  if (count() > best || countOutOfOrder(maxRank, real, layerStart, order) >= chosenOut)
    order.set(bestOrder);
}

// Returns [final crossings, crossings before grouping or reordering]. Exported for tests.
export function reduceCrossings(g: Graph, nodes: LNode[]): [number, number] {
  const {
    n,
    real,
    maxRank,
    W,
    EF,
    ET,
    EFD,
    ETD,
    succE,
    predE,
    layerStart,
    order,
    pos,
    offsets,
    fixed,
    GRP,
    groupParent,
  } = g;
  let widest = 0;
  for (let r = 0; r <= maxRank; r++) widest = Math.max(widest, layerStart[r + 1]! - layerStart[r]!);
  if (widest < 2) return [0, 0];
  let pinned = false;
  for (let i = 0; !pinned && i < real; i++) if (nodes[i]!.pin !== 0) pinned = true;
  const segs = EF.length;
  const succTarget = i32(segs);
  const predSource = i32(segs);
  const succOff = offsets ? f64(segs) : undefined;
  const predOff = offsets ? f64(segs) : undefined;
  for (let k = 0; k < segs; k++) {
    const se = succE[k]!;
    const st = ET[se]!;
    succTarget[k] = st;
    if (succOff && W[st]! > 0) succOff[k] = ETD[se]! / W[st]!;
    const pe = predE[k]!;
    const ps = EF[pe]!;
    predSource[k] = ps;
    if (predOff && W[ps]! > 0) predOff[k] = EFD[pe]! / W[ps]!;
  }
  const op: OffsetPlaces | undefined = offsets
    ? [i32(segs), i32(segs), i32(n), copy(succE, segs), u8(n)]
    : undefined;
  if (op) initOffsetPlaces(g, op);
  const tree = i32((op ? widest + segs : widest) + 1);
  const targets = i32(segs);

  const count = (): number =>
    op
      ? countOffsetCrossings(g, op, targets, tree)
      : countPlainCrossings(g, succTarget, targets, tree);

  const declared = count();
  const arrange = groupArranger(n, layerStart, order, pos, GRP, groupParent);
  if (GRP) {
    const at = f64(n);
    for (let r = 0; r <= maxRank; r++) {
      for (let i = layerStart[r]!, iEnd = layerStart[r + 1]!; i < iEnd; i++)
        at[order[i]!] = i - layerStart[r]!;
      arrange(r, at);
    }
  }
  let best = GRP ? count() : declared;
  if (best === 0) return [0, declared];
  const cx: CrossCtx = [
    g,
    nodes,
    pinned,
    predSource,
    succTarget,
    predOff,
    succOff,
    f64(n),
    i32(widest),
    i32(widest),
    arrange,
  ];
  const bestOrder = copy(order, n);
  const start = Math.min(best, declared);
  const initial = copy(order, n);
  const small = n <= 600;
  let chosen = bestOrder;
  let chosenOut = Infinity;
  const foundBufs = [i32(n), small ? i32(n) : bestOrder] as const;
  for (let attempt = 0; attempt < (small ? 2 : 1); attempt++) {
    if (attempt > 0) {
      order.set(initial);
      setPositions(maxRank, layerStart, order, pos);
    }
    let found = start;
    const foundOrder = foundBufs[attempt]!;
    foundOrder.set(initial);
    for (let i = 0, stale = 0; stale < 4 && i < MAX_SWEEPS; i++, stale++) {
      sweepPass(cx, (i + attempt) % 2 === 0, i % 4 >= 2);
      const c = count();
      if (c < found) {
        found = c;
        foundOrder.set(order);
        stale = 0;
        if (c === 0) break;
      }
    }
    order.set(foundOrder);
    if (small && found > 0) {
      setPositions(maxRank, layerStart, order, pos);
      transposePass(cx);
      const c = count();
      if (c < found) {
        found = c;
        foundOrder.set(order);
      }
    }
    const out = small ? countOutOfOrder(maxRank, real, layerStart, order) : 0;
    if (attempt === 0 || found < best || (found === best && out < chosenOut)) {
      best = found;
      chosen = foundOrder;
      chosenOut = out;
    }
  }
  order.set(chosen);
  setPositions(maxRank, layerStart, order, pos);
  bestOrder.set(chosen);
  if (GRP) best = count();

  if (small && !pinned && chosenOut > 0 && !fixed[0]! && !fixed[maxRank]!)
    tryMirrorOrder(g, bestOrder, best, chosenOut, count);
  return [best, declared];
}

// How far each node's room reaches left and right of its middle (`Graph.LEFT`, `RIGHT`), from
// its width `W` and, for the first `real`, its bias.
function reachOf(
  nodes: LNode[],
  W: Float64Array,
  real: number,
  n: number
): [Float64Array, Float64Array] {
  const left = f64(n);
  const right = f64(n);
  for (let i = 0; i < n; i++) {
    const half = W[i]! / 2;
    const bias = i < real ? nodes[i]!.bias : 0;
    left[i] = half - bias;
    right[i] = half + bias;
  }
  return [left, right];
}

// The room a node, bend or port takes across the flow from its middle towards `side` (-1 left, 1
// right), with its share of the gap beside it. A port on a group's border is a point that an
// edge passes through, and needs no more than a bend.
function halfRoom(g: Graph, opt: LayeredOptions, v: number, side: number): number {
  const sep = g.KIND[v]! === Kind.Node ? opt.nodeSep : opt.edgeSep;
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
function pullToHeld(
  g: Graph,
  opt: LayeredOptions,
  xs: Float64Array,
  EFH: Uint8Array,
  ETH: Uint8Array
): void {
  if (!EFH.includes(1) && !ETH.includes(1)) return;
  const { maxRank, KIND, EF, ET, EFD, ETD, succStart, succE, predStart, predE } = g;
  const { layerStart, order } = g;
  const pulled = u8(g.n);
  const gap = (i: number): number =>
    halfRoom(g, opt, order[i - 1]!, 1) + halfRoom(g, opt, order[i]!, -1);
  const sweep = (bit: number): void => {
    const down = bit > 1;
    // The side the pull comes from, and the one a node must have no edges on to be pulled.
    const [from, list, other, held, away] = down
      ? [predStart, predE, EF, EFH, succStart]
      : [succStart, succE, ET, ETH, predStart];
    for (let step = 1; step <= maxRank; step++) {
      const s = layerStart[down ? step : maxRank - step]!;
      const end = layerStart[(down ? step : maxRank - step) + 1]!;
      const lo: number[] = [];
      let any = false;
      for (let i = s; i < end; i++) {
        const v = order[i]!;
        lo.push(xs[v]!);
        if (pulled[v] || KIND[v]! > Kind.Label || (!KIND[v] && away[v + 1]! > away[v]!)) continue;
        const ends: number[] = [];
        let pull = false;
        for (let k = from[v]!; k < from[v + 1]!; k++) {
          const e = list[k]!;
          const w = other[e]!;
          if (held[e] || pulled[w] === bit) pull = true;
          ends.push(xs[w]! + (down ? EFD[e]! - ETD[e]! : ETD[e]! - EFD[e]!));
        }
        if (!pull) continue;
        ends.sort((a, b) => a - b);
        lo[i - s] = (ends[(ends.length - 1) >> 1]! + ends[ends.length >> 1]!) / 2;
        pulled[v] = bit;
        if (Math.abs(lo[i - s]! - xs[v]!) > IN_LINE) any = true;
      }
      if (!any) continue;
      const hi = [...lo];
      for (let i = s + 1; i < end; i++) lo[i - s] = Math.max(lo[i - s]!, lo[i - s - 1]! + gap(i));
      for (let i = end - 1; i > s; i--)
        hi[i - s - 1] = Math.min(hi[i - s - 1]!, hi[i - s]! - gap(i));
      for (let i = s; i < end; i++) xs[order[i]!] = (lo[i - s]! + hi[i - s]!) / 2;
    }
  };
  sweep(1);
  sweep(2);
}

// The order of the neighbour lists, once the order of the nodes is final. Each node's segments
// in `succE` and in `predE` are put in the order of where their other ends sit in the next or the
// previous rank (`pos`), ties by segment. Nothing reorders the nodes or the lists after this, so
// what reads them takes that order as given: `position` reads the medians off directly, and
// `spread` (through `sideEnds`) takes the ends on a side left to right, and `settle` keeps its order.
// Called once in `layOut`, between `reduceCrossings` and the first of those.
function sortNeighbours({ n, EF, ET, succStart, succE, predStart, predE, pos }: Graph): void {
  const segments = EF.length;
  const key = i32(segments);
  for (let e = 0; e < segments; e++) key[e] = pos[ET[e]!]!;
  for (let v = 0; v < n; v++)
    if (succStart[v + 1]! - succStart[v]! > 1)
      sortRange(succE, succStart[v]!, succStart[v + 1]!, key);
  for (let e = 0; e < segments; e++) key[e] = pos[EF[e]!]!;
  for (let v = 0; v < n; v++)
    if (predStart[v + 1]! - predStart[v]! > 1)
      sortRange(predE, predStart[v]!, predStart[v + 1]!, key);
}

type PosCtx = readonly [
  g: Graph,
  conflict: Uint8Array,
  gapL: Float64Array,
  gapR: Float64Array,
  root: Int32Array,
  align: Int32Array,
  shift: Float64Array | undefined,
  eFrom: Int32Array,
  eTo: Int32Array,
  eW: Float64Array,
  indeg: Int32Array,
  outStart: Int32Array,
];

function alignVariant(pc: PosCtx, up: boolean, right: boolean): void {
  const [g, conflict, , , root, align, shift] = pc;
  const { maxRank, EF, ET, EFD, ETD, succStart, succE, predStart, predE, layerStart, order, pos } =
    g;
  const start = up ? predStart : succStart;
  const list = up ? predE : succE;
  const other = up ? EF : ET;
  const ownDx = up ? ETD : EFD;
  const otherDx = up ? EFD : ETD;
  const stepDir = right ? -1 : 1;
  for (let step = 0; step <= maxRank; step++) {
    const r = up ? step : maxRank - step;
    const s = layerStart[r]!;
    const end = layerStart[r + 1]!;
    const adj = up ? r - 1 : r + 1;
    const adjLast = adj >= 0 && adj <= maxRank ? layerStart[adj + 1]! - layerStart[adj]! - 1 : 0;
    let prevIdx = -1;
    const iStart = right ? end - 1 : s;
    const iStop = right ? s - 1 : end;
    for (let i = iStart; i !== iStop; i += stepDir) {
      const v = order[i]!;
      const from = start[v]!;
      const d = start[v + 1]! - from;
      if (d === 0) continue;
      const lo = from + ((d - 1) >> 1);
      const hi = from + (d >> 1);
      for (let pass = 0; pass < 2; pass++) {
        if (pass === 1 && lo === hi) break;
        const e = list[(pass === 0) !== right ? lo : hi]!;
        const w = other[e]!;
        const idx = right ? adjLast - pos[w]! : pos[w]!;
        if (align[v]! === v && prevIdx < idx && conflict[e]! === 0) {
          align[w] = v;
          align[v] = root[v] = root[w]!;
          if (shift) shift[v] = shift[w]! + otherDx[e]! - ownDx[e]!;
          prevIdx = idx;
          break;
        }
      }
    }
  }
}

function buildBlockEdges(pc: PosCtx, right: boolean): number {
  const [g, , gapL, gapR, root, , shift, eFrom, eTo, eW, indeg, outStart] = pc;
  const { maxRank, layerStart, order } = g;
  let blockEdges = 0;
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
      eFrom[blockEdges] = fa;
      eTo[blockEdges] = tb;
      if (!shift) eW[blockEdges] = sep;
      else
        eW[blockEdges] = right
          ? sep - shift[cur]! + shift[prev]!
          : sep + shift[prev]! - shift[cur]!;
      indeg[tb]!++;
      outStart[fa + 1]!++;
      blockEdges++;
      prev = cur;
      prevRoot = curRoot;
    }
  }
  return blockEdges;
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
    EFD,
    ETD,
    predStart,
    predE,
    layerStart,
    order,
    pos,
  } = g;
  const segments = EF.length;
  const gapL = f64(n);
  const gapR = f64(n);
  const halfNode = opt.nodeSep / 2;
  const halfEdge = opt.edgeSep / 2;
  for (let i = 0; i < n; i++) {
    const half = KIND[i]! === Kind.Node ? halfNode : halfEdge;
    gapL[i] = LEFT[i]! + half;
    gapR[i] = RIGHT[i]! + half;
  }

  let hasDx = g.offsets;
  for (let e = 0; !hasDx && e < segments; e++) if (EFD[e]! !== 0 || ETD[e]! !== 0) hasDx = true;

  // An edge between two real nodes may not cross a dummy-to-dummy segment; mark those that would.
  const conflict = u8(segments);
  if (n > real) {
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
        if (inner >= 0 || i === end - 1) {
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
          scan = i + 1;
          k0 = k1;
        }
      }
    }
  }

  const r0 = f64(n);
  const r1 = f64(n);
  const r2 = f64(n);
  const r3 = f64(n);
  const results = [r0, r1, r2, r3] as const;
  const mins = [0, 0, 0, 0];
  const maxs = [0, 0, 0, 0];
  const root = i32(n);
  const align = i32(n);
  const shift = hasDx ? f64(n) : undefined;
  const eFrom = i32(n);
  const eTo = i32(n);
  const eW = f64(n);
  const indeg = i32(n);
  const outStart = i32(n + 1);
  const outE = i32(n);
  const fill = i32(n);
  const topo = i32(n);
  const x = f64(n);
  const pc: PosCtx = [g, conflict, gapL, gapR, root, align, shift, eFrom, eTo, eW, indeg, outStart];
  let narrowest = 0;
  let bestWidth = Infinity;

  for (let variant = 0; variant < 4; variant++) {
    const up = variant < 2;
    const right = (variant & 1) === 1;
    for (let i = 0; i < n; i++) {
      root[i] = i;
      align[i] = i;
      if (variant > 0) {
        if (shift) shift[i] = 0;
        indeg[i] = 0;
        outStart[i + 1] = 0;
        x[i] = 0;
      }
    }

    alignVariant(pc, up, right);
    const blockEdges = buildBlockEdges(pc, right);
    let acc = 0;
    for (let i = 0; i < n; i++) {
      fill[i] = acc;
      acc += outStart[i + 1]!;
      outStart[i + 1] = acc;
    }
    for (let e = 0; e < blockEdges; e++) outE[fill[eFrom[e]!]!++] = e;

    let count = 0;
    for (let i = 0; i < n; i++) if (root[i]! === i && indeg[i]! === 0) topo[count++] = i;
    for (let q = 0; q < count; q++) {
      const v = topo[q]!;
      const xv = x[v]!;
      for (let k = outStart[v]!, kEnd = outStart[v + 1]!; k < kEnd; k++) {
        const e = outE[k]!;
        const w = eTo[e]!;
        const cand = xv + eW[e]!;
        if (cand > x[w]!) x[w] = cand;
        if (--indeg[w]! === 0) topo[count++] = w;
      }
    }
    for (let q = count - 1; q >= 0; q--) {
      const v = topo[q]!;
      let min = Infinity;
      for (let k = outStart[v]!, kEnd = outStart[v + 1]!; k < kEnd; k++) {
        const e = outE[k]!;
        min = Math.min(min, x[eTo[e]!]! - eW[e]!);
      }
      if (min !== Infinity && min > x[v]!) x[v] = min;
    }
    const xs = results[variant]!;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < n; i++) {
      const base = right ? -x[root[i]!]! : x[root[i]!]!;
      const v = shift ? base + shift[i]! : base + 0;
      xs[i] = v;
      lo = Math.min(lo, v - LEFT[i]!);
      hi = Math.max(hi, v + RIGHT[i]!);
    }
    mins[variant] = lo;
    maxs[variant] = hi;
    if (hi - lo < bestWidth) {
      bestWidth = hi - lo;
      narrowest = variant;
    }
  }

  const d0 = mins[narrowest]! - mins[0]!;
  const d1 = maxs[narrowest]! - maxs[1]!;
  const d2 = mins[narrowest]! - mins[2]!;
  const d3 = maxs[narrowest]! - maxs[3]!;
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
    if (a > c) {
      t = a;
      a = c;
      c = t;
    }
    if (b > d) b = d;
    if (b > c) {
      t = b;
      b = c;
      c = t;
    }
    r0[i] = (b + c) / 2;
  }
  return r0;
}
