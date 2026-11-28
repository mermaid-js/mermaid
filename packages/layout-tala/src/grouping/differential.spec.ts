// A random differential of the discovery stages (#1467) against Go. The Go side is
// tools/tala-oracle/overlay/grouping_differential_test.go.txt, run with FMA off (see the
// overlay's README); it writes differential.json beside this spec. Both sides build the same
// 3,000 small graphs from one generator (step rows, clusters, a container, captions, icons,
// paint orders, arrowheads, directions), run `AddSequences`, `AddClusters`, `AddHubs`,
// `Cleanup`, `SequenceDefiningEdges` and `AddSequences` again, and hash a dump of the graph
// after each (nodes, containers, edges, sequences, clusters, hubs, with every float as its
// bits) and the next draw of the stream. Each hash here must be Go's.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { positionFromString } from '../label/position.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import type { Arrowhead } from '../layoutgraph/edge-style.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import { newNode, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { addHubs } from '../proximity/hubs.ts';
import { addClusters } from './add-clusters.ts';
import { cleanup } from './lifecycle.ts';
import { sequenceDefiningEdges } from './sequence-edges.ts';
import { addSequences } from './sequences.ts';

const MASK = (1n << 64n) - 1n;

/** The overlay's `diffRand`: a 64-bit LCG. */
class DiffRand {
  private s: bigint;
  constructor(c: number) {
    this.s = (BigInt(c) * 0x9e3779b97f4a7c15n + 1n) & MASK;
  }
  n(k: number): number {
    this.s = (this.s * 6364136223846793005n + 1442695040888963407n) & MASK;
    return Number((this.s >> 33n) % BigInt(k));
  }
}

const pos = (names: string[]) => names.map(positionFromString);
const WIDTHS = [10, 20, 35, 40, 70, 100];
const HEIGHTS = [10, 20, 30, 40];
const SHAPES = ['Step', 'Step', 'Step', '', 'Square', 'Circle', 'Oval'];
const UNIFORM_SHAPES = ['', 'Square', 'Step', 'Circle'];
const TEXTS = ['a', 'Middle', 'two  sp', ' x', 'line'];
const POSITIONS = pos([
  'OUTSIDE_TOP_CENTER',
  'OUTSIDE_RIGHT_MIDDLE',
  'OUTSIDE_LEFT_TOP',
  'OUTSIDE_BOTTOM_LEFT',
  'INSIDE_MIDDLE_CENTER',
  'OUTSIDE_RIGHT_TOP',
]);
const LABEL_W = [10, 30, 48, 120];
const LABEL_H = [10, 15, 21];
const SOURCE_HEAD: Arrowhead[] = ['', '', 'none', 'triangle', 'diamond'];
const TARGET_HEAD: Arrowhead[] = ['triangle', 'triangle', '', 'none', 'diamond'];

const pick = <T>(r: DiffRand, list: readonly T[]): T => list[r.n(list.length)] as T;

/** The node part of the overlay's `diffGraph`. */
function diffNode(r: DiffRand, i: number, placed: boolean, uniform: boolean): Node {
  const node = newNode(i + 1, pick(r, WIDTHS), pick(r, HEIGHTS));
  setShape(node, uniform ? pick(r, UNIFORM_SHAPES) : pick(r, SHAPES));
  if (r.n(6) === 0) node.desiredWidth = node.width;
  if (r.n(6) === 0) node.desiredHeight = node.height;
  if (placed) {
    const x = i * 60 + r.n(20);
    node.topLeft = newPoint(x, r.n(20));
  }
  if (r.n(3) === 0) {
    const text = pick(r, TEXTS);
    const position = pick(r, POSITIONS);
    const width = pick(r, LABEL_W);
    const height = pick(r, LABEL_H);
    node.label = { text, position, width, height, positionFixed: r.n(2) === 0 };
  }
  if (r.n(6) === 0) {
    const position = pick(r, POSITIONS);
    node.icon = { position, positionFixed: r.n(2) === 0 };
  }
  if (r.n(3) === 0) {
    const zIndex = r.n(2);
    node.stepPaint = { order: i + 1, zIndex, opaque: r.n(2) === 0 };
  }
  return node;
}

/** The overlay's `diffGraph`. */
function diffGraph(c: number): Graph {
  const r = new DiffRand(c);
  const g = newGraph();
  const count = 2 + r.n(8);
  const uniform = r.n(2) === 0;
  const placed = r.n(2) === 0;
  const direction = r.n(5);
  if (direction === 0) g.directions.set(undefined, Orientation.Bottom);
  if (direction === 1) g.directions.set(undefined, Orientation.Right);
  const hasContainer = count >= 4 && r.n(3) === 0;
  const nodes: Node[] = [];
  for (let i = 0; i < count; i++) {
    const node = diffNode(r, i, placed, uniform);
    const container = hasContainer && i >= 1 && r.n(2) === 0 ? nodes[0] : undefined;
    if (hasContainer && i === 0) {
      setShape(node, '');
      node.width = 200;
      node.height = 200;
      node.label = undefined;
      node.desiredWidth = undefined;
      node.desiredHeight = undefined;
    }
    addNewNodeToContainer(g, container, node);
    nodes.push(node);
  }
  const edges = 1 + r.n(14);
  for (let k = 0; k < edges; k++) {
    let from: Node;
    let to: Node;
    if (uniform && count > 2) {
      from = nodes[r.n(2)] as Node;
      to = nodes[2 + r.n(count - 2)] as Node;
    } else if (r.n(2) === 0) {
      from = nodes[r.n(2)] as Node;
      to = nodes[r.n(count)] as Node;
    } else {
      from = nodes[r.n(count)] as Node;
      to = nodes[r.n(count)] as Node;
    }
    const edge = connect(g, from, to);
    edge.id = k + 1;
    if (uniform) {
      edge.targetArrowhead = TRIANGLE_ARROWHEAD;
    } else {
      edge.sourceArrowhead = pick(r, SOURCE_HEAD);
      edge.targetArrowhead = pick(r, TARGET_HEAD);
    }
    if (r.n(10) === 0) {
      edge.label = { text: 'l', position: 0, width: 10, height: 10, positionFixed: false };
    }
    if (r.n(12) === 0) edge.keepExplicit = true;
    if (r.n(20) === 0) edge.fromTableColumnIndex = 0;
  }
  return g;
}

const view = new DataView(new ArrayBuffer(8));
function bits(f: number): string {
  view.setFloat64(0, f);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}
const id = (n: Node | undefined): string => (n === undefined ? '0' : String(n.id));
const point = (p: Point | undefined): string =>
  p === undefined ? '-' : `${bits(p.x)},${bits(p.y)}`;
const ids = (nodes: readonly (Node | undefined)[]): string => nodes.map(id).join(' ');
const abductions = (list: readonly EdgeAbduction[]): string =>
  list
    .map((a) =>
      [a.edge.id, a.originallyFrom, a.originallyTo, a.currentFrom, a.currentTo]
        .map((x) => (typeof x === 'object' || x === undefined ? id(x) : String(x)))
        .join(':')
    )
    .join(' ');
/** The keys by id, the root (id 0) included: `Array.sort` would put `undefined` last unasked. */
const byId = <T>(map: ReadonlyMap<Node | undefined, T>): (Node | undefined)[] =>
  [...map.keys()]
    .map((key) => ({ key, id: key === undefined ? 0 : key.id }))
    .sort((a, b) => compareEntityIds(a.id, b.id))
    .map(({ key }) => key);

/** The overlay's `diffDump`. */
function diffDump(g: Graph): string {
  let out = '';
  for (const n of g.nodes) {
    out += `n ${id(n)} ${bits(n.width)} ${bits(n.height)} ${point(n.topLeft)} ${id(n.container)} `;
    out += `${id(n.cluster?.vessel)} ${id(n.sequence?.vessel)} ${n.edges.length}|`;
  }
  for (const c of byId(g.containers)) out += `c ${id(c)}: ${ids(g.containers.get(c) ?? [])}|`;
  for (const e of g.edges) out += `e ${String(e.id)} ${id(e.from)} ${id(e.to)}|`;
  for (const v of byId(g.sequences) as Node[]) {
    const s = g.sequences.get(v);
    if (s === undefined) continue;
    out += `s ${id(v)} ${bits(v.width)} ${bits(v.height)} ${point(v.topLeft)} ${id(s.container)}: `;
    out += `${ids(s.nodes)} / ${abductions(s.edgeAbductions)}|`;
  }
  for (const v of byId(g.clusters) as Node[]) {
    const k = g.clusters.get(v);
    if (k === undefined) continue;
    out += `k ${id(v)} ${k.arrangement} ${k.desiredArrangement} ${bits(k.padding)} ${String(k.fixedSize)} `;
    out += `${bits(v.width)} ${bits(v.height)} ${point(v.topLeft)} ${id(k.container)}: `;
    out += `${ids(k.nodes)} / ${abductions(k.edgeAbductions)}|`;
  }
  for (const h of byId(g.hubs) as Node[]) out += `h ${id(h)}: ${ids(g.hubs.get(h) ?? [])}|`;
  return out;
}

/** The overlay's `diffHash`: FNV-1a over the UTF-8 bytes (the dump is ASCII). */
function diffHash(text: string): string {
  let hash = 14695981039346656037n;
  for (let i = 0; i < text.length; i++) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * 1099511628211n) & MASK;
  }
  return hash.toString(16).padStart(16, '0');
}

/** The overlay's `diffRun`, from after its validation. */
function diffRun(c: number): string {
  const g = diffGraph(c);
  const random = new GoRand(c);
  let out = '';
  const step = (name: string, run: () => void): boolean => {
    try {
      run();
    } catch {
      out += `E ${name}\n`;
      return false;
    }
    out += `${name} ${diffDump(g)}\n`;
    return true;
  };
  if (!step('S', () => addSequences(g, random))) return out;
  if (!step('C', () => addClusters(newRunContext('AddClustersTransactions'), g, c, random))) {
    return out;
  }
  if (!step('H', () => addHubs(g))) return out;
  if (!step('L', () => cleanup(g))) return out;
  // The result validation reads a finished layout, whose steps Cleanup put back.
  if (g.sequences.size > 0) {
    const edges = [...(sequenceDefiningEdges(diffGraph(c), g) ?? [])].map(Number);
    out += `D [${edges.sort((a, b) => a - b).join(' ')}]\n`;
  }
  if (!step('R', () => addSequences(g, random))) return out;
  return `${out}N ${random.int63()}\n`;
}

const expected = (
  JSON.parse(readFileSync(join(import.meta.dirname, 'differential.json'), 'utf8')) as {
    cases: string[];
  }
).cases;

describe('the discovery stages against Go, on random graphs', () => {
  it('has the 3,000 cases, every one valid', () => {
    expect(expected).toHaveLength(3000);
    expect(expected.filter((hash) => hash === 'invalid')).toHaveLength(0);
  });

  it('gives Go’s graph after every stage, in every case', () => {
    const differing = expected.flatMap((hash, c) => (diffHash(diffRun(c)) === hash ? [] : [c]));
    expect(differing).toEqual([]);
  });
});
