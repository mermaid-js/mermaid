// Changes from the reference implementation: split out of `compound.ts` (D596): the graph `layered`
// gets for one level, the flat layout that orders the levels together, and the cache of levels laid
// out. The algorithm is unchanged.
// cspell:ignore lnode lnodes cnode
//
import type { CEdge, CNode } from './compound.ts';
import { endpointBelow } from './compound-own.ts';
import { opposite, startSide, type Compound, type Level, type PortEdge } from './compound-state.ts';
import {
  layered,
  layoutInputs,
  ledge,
  lnode,
  type LEdge,
  type LNode,
  type LayeredResult,
} from './layered.ts';

// The graph `layered` gets for a level: its items and edges, and for each port of the level the
// dummy node that stands for it (-1 where it has none).
export interface Layer {
  lnodes: LNode[];
  ledges: LEdge[];
  dummies: Int32Array;
}

const isVertical = (level: Level): boolean => level.dir === 'TB' || level.dir === 'BT';

// The room an edge-end label takes along the flow of its level, with the room before it (D102).
function endRoom(size: CEdge['start'], vertical: boolean): number {
  return size ? (vertical ? size.height : size.width) + size.along : 0;
}

// How far along the side of a group an edge's end sits from the group's middle, once sized.
function endOffset(
  c: Compound,
  level: Level,
  sized: boolean,
  item: number,
  ei: number,
  out: boolean
): number {
  const { nodes, edges, levelOf } = c;
  if (!sized || !nodes[item]!.isGroup || !endpointBelow(item, edges[ei]!, out)) return 0;
  const port = levelOf.get(item)!.portOf.get(ei * 2 + (out ? 0 : 1))!;
  return isVertical(level) ? port.px - nodes[item]!.w / 2 : port.py - nodes[item]!.h / 2;
}

// A node's bias across the flow of a level that runs down (`vertical`) or across.
function biasAcross(node: CNode, vertical: boolean): number {
  return vertical ? node.biasX : node.biasY;
}

// The layout node for the room laid out for `node` in a level, across the flow first: its box
// with any room kept round it (`loopW`, `loopH`), and the bias of its middle.
function roomNode(node: CNode, vertical: boolean): LNode {
  const sw = node.w + node.loopW;
  const sh = node.h + node.loopH;
  const ln = lnode(vertical ? sw : sh, vertical ? sh : sw);
  ln.bias = biasAcross(node, vertical);
  return ln;
}

const EMPTY_I32 = new Int32Array(0);

function layerNodes(c: Compound, level: Level, sized: boolean): LNode[] {
  const { nodes, local, key, M, hooks } = c;
  const vertical = isVertical(level);
  const items = level.items;
  const lnodes = new Array<LNode>(items.length);
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    local[item] = i;
    const node = nodes[item]!;
    const ln = sized ? roomNode(node, vertical) : lnode(0, 0);
    // On the grid a group's ends may use its whole side off the corners, which it grows for.
    const inset = hooks ? M.corner : node.padX;
    ln.span = node.isGroup
      ? Math.min(node.span, (vertical ? node.w : node.h) - 2 * inset)
      : node.span;
    ln.key = c.keyed ? key[item]! : NaN;
    lnodes[i] = ln;
  }
  return lnodes;
}

function layerEdges(c: Compound, level: Level, sized: boolean): LEdge[] {
  const { nodes, edges, local } = c;
  const vertical = isVertical(level);
  const srcEdges = level.edges;
  const ledges = new Array<LEdge>(srcEdges.length);
  for (let i = 0; i < srcEdges.length; i++) {
    const le = srcEdges[i]!;
    const e = edges[le.e]!;
    const edge = ledge(local[le.a]!, local[le.b]!, e.minlen);
    if (sized) {
      edge.labelW = vertical ? e.labelW : e.labelH;
      edge.labelH = vertical ? e.labelH : e.labelW;
      edge.heads = e.heads ?? 1;
      const tail = le.a === e.src ? e.srcDx : undefined;
      const head = le.b === e.dst ? e.dstDx : undefined;
      const aGroup = nodes[le.a]!.isGroup;
      const bGroup = nodes[le.b]!.isGroup;
      edge.tailDx = tail ?? (aGroup ? endOffset(c, level, sized, le.a, le.e, true) : 0);
      edge.headDx = head ?? (bGroup ? endOffset(c, level, sized, le.b, le.e, false) : 0);
      edge.tailFixed = tail !== undefined || (aGroup && endpointBelow(le.a, e, true));
      edge.port = tail !== undefined || head !== undefined;
      edge.headFixed = head !== undefined || (bGroup && endpointBelow(le.b, e, false));
      if (le.a === e.src) edge.tailEnd = endRoom(e.start, vertical);
      if (le.b === e.dst) edge.headEnd = endRoom(e.end, vertical);
    }
    ledges[i] = edge;
  }
  return ledges;
}

// The edge from a port's dummy node `d` (on a side the level's flow runs through) to the item the
// port is on.
function portEdge(c: Compound, level: Level, sized: boolean, port: PortEdge, d: number): LEdge {
  const { edges, local } = c;
  const vertical = isVertical(level);
  const edge = port.out ? ledge(local[port.inner]!, d) : ledge(d, local[port.inner]!);
  const e = edges[port.e]!;
  // An end with a port (D794) on the item, held where its plan puts it.
  const [item, dx] = port.out ? [e.src, e.srcDx] : [e.dst, e.dstDx];
  const held = sized && port.inner === item ? dx : undefined;
  const isGrp = c.nodes[port.inner]!.isGroup;
  if (port.out) {
    edge.tailDx = held ?? (isGrp ? endOffset(c, level, sized, port.inner, port.e, true) : 0);
    edge.tailFixed = held !== undefined || (isGrp && endpointBelow(port.inner, e, true));
    if (sized && port.inner === e.src) edge.tailEnd = endRoom(e.start, vertical);
  } else {
    edge.headDx = held ?? (isGrp ? endOffset(c, level, sized, port.inner, port.e, false) : 0);
    edge.headFixed = held !== undefined || (isGrp && endpointBelow(port.inner, e, false));
    if (sized && port.inner === e.dst) edge.headEnd = endRoom(e.end, vertical);
  }
  return edge;
}

// Adds a dummy node and edge for each port on a side the level's flow runs through, and pins the
// item of any other.
function layerPorts(
  c: Compound,
  level: Level,
  sized: boolean,
  lnodes: LNode[],
  ledges: LEdge[]
): Int32Array {
  if (level.ports.length === 0) return EMPTY_I32;
  const { edges, local, key, farHint } = c;
  const start = startSide(level.dir);
  const dummies = new Int32Array(level.ports.length).fill(-1);
  level.ports.forEach((port, i) => {
    if (port.side === start || port.side === opposite(start)) {
      const d = lnodes.length;
      const ln = lnode(0, 0, port.side === start ? 3 : 4);
      ln.key = c.keyed ? key[port.out ? edges[port.e]!.dst : edges[port.e]!.src]! : NaN;
      ln.hint = Number.isNaN(port.hint) && c.keyed && farHint ? farHint(level, port) : port.hint;
      lnodes.push(ln);
      dummies[i] = d;
      ledges.push(portEdge(c, level, sized, port, d));
    } else {
      lnodes[local[port.inner]!]!.pin = port.side === 0 || port.side === 3 ? -1 : 1;
    }
  });
  return dummies;
}

// The graph of `level` for `layered`; `sized` gives the items their boxes and the edges their
// labels, as against only the ranks.
export function buildLayer(c: Compound, level: Level, sized: boolean): Layer {
  const lnodes = layerNodes(c, level, sized);
  const ledges = layerEdges(c, level, sized);
  const dummies = layerPorts(c, level, sized, lnodes, ledges);
  return { lnodes, ledges, dummies };
}

// The leaves and groups of the nodes as a flat graph, with the edges between leaves, laid out
// ordering only. Nodes then take their mean x as `c.key`, and a group's far ports a `farHint`.
function flatLayout(c: Compound): void {
  const vertical = c.rootDir === 'TB' || c.rootDir === 'BT';
  const flat = flatNodes(c.nodes, vertical);
  const { ledges, ledgeOf } = flatEdges(c.edges, flat.leaf, vertical);
  const laid = layered(flat.lnodes, ledges, {
    ...c.opt,
    groups: { of: flat.of, parent: flat.parent },
    orderOnly: true,
  });
  c.flatCrossings = Math.min(laid.crossings ?? 0, laid.declared ?? 0);
  const last = flatKeys(c, flat.leaf, flat.lnodes);
  // Made by a factory, not written inline: V8 allocates a function literal assigned straight to a
  // property in old space, where it keeps this call's arrays alive through every scavenge until
  // the next full GC. A local (`const f = …; c.farHint = f`) works too, but terser and oxc fold it back.
  c.farHint = farHintOf(c, ledges, ledgeOf, last);
}

// The flat graph's nodes: a layout node for each leaf (`leaf` gives its place), and for each
// group its place among the groups (`group`) and its parent group's (`parent`); `of` gives each
// leaf's group.
function flatNodes(
  nodes: CNode[],
  vertical: boolean
): { leaf: Int32Array; lnodes: LNode[]; of: Int32Array; parent: Int32Array } {
  const n = nodes.length;
  const leaf = new Int32Array(n).fill(-1);
  const group = new Int32Array(n).fill(-1);
  let gCount = 0;
  for (let i = 0; i < n; i++) if (nodes[i]!.isGroup) group[i] = gCount++;
  const parent = new Int32Array(gCount).fill(-1);
  const leafCount = n - gCount;
  const lnodes = new Array<LNode>(leafCount);
  const of = new Int32Array(leafCount);
  let li = 0;
  for (let i = 0; i < n; i++) {
    const p = nodes[i]!.parent;
    if (nodes[i]!.isGroup) parent[group[i]!] = p >= 0 ? group[p]! : -1;
    else {
      leaf[i] = li;
      lnodes[li] = flatLeaf(nodes[i]!, vertical);
      of[li] = p >= 0 ? group[p]! : -1;
      li++;
    }
  }
  return { leaf, lnodes, of, parent };
}

// A leaf's layout node, across the flow first.
function flatLeaf(node: CNode, vertical: boolean): LNode {
  const ln = lnode(vertical ? node.w : node.h, vertical ? node.h : node.w);
  ln.bias = biasAcross(node, vertical);
  return ln;
}

// The flat graph's edges, between leaves only, and the place of each among them (-1 for none).
function flatEdges(
  edges: CEdge[],
  leaf: Int32Array,
  vertical: boolean
): { ledges: LEdge[]; ledgeOf: Int32Array } {
  const ledges: LEdge[] = [];
  const ledgeOf = new Int32Array(edges.length).fill(-1);
  for (let ei = 0; ei < edges.length; ei++) {
    const e = edges[ei]!;
    const a = leaf[e.src]!;
    const b = leaf[e.dst]!;
    if (e.src === e.dst || a < 0 || b < 0) continue;
    ledgeOf[ei] = ledges.length;
    ledges.push(
      ledge(a, b, e.minlen, vertical ? e.labelW : e.labelH, vertical ? e.labelH : e.labelW)
    );
  }
  return { ledges, ledgeOf };
}

// Sets each node's key to its x in the flat layout, and each group's to the mean of its leaves'.
// Gives the last rank each group occupies.
function flatKeys(c: Compound, leaf: Int32Array, lnodes: LNode[]): Int32Array {
  const { nodes, key } = c;
  const n = nodes.length;
  const sum = new Float64Array(n);
  const count = new Int32Array(n);
  const last = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    if (leaf[i]! < 0) continue;
    key[i] = lnodes[leaf[i]!]!.x;
    for (let p = nodes[i]!.parent; p >= 0; p = nodes[p]!.parent) {
      sum[p]! += key[i]!;
      count[p]!++;
      last[p] = Math.max(last[p]!, lnodes[leaf[i]!]!.rank);
    }
  }
  for (let i = 0; i < n; i++) if (count[i]! > 0) key[i] = sum[i]! / count[i]!;
  return last;
}

// How much the place at the next rank counts in a far port's hint: little enough that it only
// breaks ties between places at the group's last rank.
const NEXT_RANK_WEIGHT = 1e-6;

// Orders outgoing ports at the group's last rank; breaks ties using the next rank.
function farHintOf(
  c: Compound,
  ledges: LEdge[],
  ledgeOf: Int32Array,
  last: Int32Array
): (level: Level, port: PortEdge) => number {
  const { edges, key } = c;
  return (level, port) => {
    const le = ledgeOf[port.e]!;
    if (le < 0 || level.id < 0 || !port.out || port.side !== opposite(startSide(level.dir)))
      return NaN;
    const points = ledges[le]!.points;
    let inside = key[edges[port.e]!.src]!;
    let outside = 0;
    for (let k = 0; k < points.length; k += 2) {
      if (points[k]! === last[level.id]!) inside = points[k + 1]!;
      if (points[k]! === last[level.id]! + 1) outside = points[k + 1]!;
    }
    return inside + outside * NEXT_RANK_WEIGHT;
  };
}

// Use a flat layout to coordinate node and port order across groups, when `c.flat`.
export function orderByFlatLayout(c: Compound): void {
  if (c.flat) flatLayout(c);
}

// Lays out a level, reusing an earlier layout of the same inputs when the levels are laid out
// more than once.
export function layOutLevel(
  c: Compound,
  level: Level,
  lnodes: LNode[],
  ledges: LEdge[]
): { lnodes: LNode[]; ledges: LEdge[]; size: LayeredResult } {
  const { opt, laid } = c;
  if (!c.ordered) return { lnodes, ledges, size: layered(lnodes, ledges, opt) };
  const given = layoutInputs(lnodes, ledges);
  let past = laid.get(level.id);
  if (!past) laid.set(level.id, (past = []));
  for (const p of past) {
    let same = p.given.length === given.length;
    for (let i = 0; same && i < given.length; i++) same = Object.is(p.given[i]!, given[i]!);
    if (same) return p;
  }
  const done = { given, lnodes, ledges, size: layered(lnodes, ledges, opt) };
  past.push(done);
  return done;
}
