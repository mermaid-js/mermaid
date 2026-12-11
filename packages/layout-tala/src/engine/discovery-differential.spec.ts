// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// A random differential of the discovery stages (#1467) against Go. The Go side is
// tools/tala-oracle/overlay/grouping_differential_test.go.txt, run with FMA off (see the
// overlay's README); it writes discovery-differential.json beside this spec. It lives in
// engine/, which may import both grouping and proximity, as the stage table does.
//
// The generator below is the overlay's, draw for draw: containers nested up to three deep,
// step rows, groups of siblings round shared hubs, loose leaves and edges, nears, nears given to
// the vessels before Cleanup, captions with spaces, tabs, line breaks, long and non-ASCII text,
// icons, paint orders, pinned and invisible nodes, and changes made before the second
// AddSequences. Each case runs AddSequences, AddClusters, AddHubs, the vessel nears,
// ResetClusters (every third case), Cleanup, SequenceDefiningEdges, the changes, AddSequences,
// ResetClusters, AddClusters, AddHubs, Cleanup and AddSequences, and hashes a dump of the graph
// after each step and the next draw of the stream. Each hash here must be Go's. Where Go's
// topology preflight (#1479) rejected the graph before a stage, the case stops there, as the
// JSON records.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { addClusters } from '../grouping/add-clusters.ts';
import { cleanup, resetClusters } from '../grouping/lifecycle.ts';
import { sequenceDefiningEdges } from '../grouping/sequence-edges.ts';
import { addSequences } from '../grouping/sequences.ts';
import { positionFromString } from '../label/position.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import type { Label } from '../layoutgraph/label.ts';
import { addNear, newNode, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { addHubs } from '../proximity/hubs.ts';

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
  chance(perMille: number): boolean {
    return this.n(1000) < perMille;
  }
  pick<T>(list: readonly T[]): T {
    return list[this.n(list.length)] as T;
  }
  sample(list: readonly number[], k: number): number[] {
    const c = [...list];
    for (let i = 0; i < k; i++) {
      const j = i + this.n(c.length - i);
      [c[i], c[j]] = [c[j] as number, c[i] as number];
    }
    return c.slice(0, k);
  }
}

const ALL_POS = [
  'OUTSIDE_TOP_LEFT',
  'OUTSIDE_TOP_CENTER',
  'OUTSIDE_TOP_RIGHT',
  'OUTSIDE_LEFT_TOP',
  'OUTSIDE_LEFT_MIDDLE',
  'OUTSIDE_LEFT_BOTTOM',
  'OUTSIDE_RIGHT_TOP',
  'OUTSIDE_RIGHT_MIDDLE',
  'OUTSIDE_RIGHT_BOTTOM',
  'OUTSIDE_BOTTOM_LEFT',
  'OUTSIDE_BOTTOM_CENTER',
  'OUTSIDE_BOTTOM_RIGHT',
  'INSIDE_TOP_LEFT',
  'INSIDE_TOP_CENTER',
  'INSIDE_MIDDLE_CENTER',
  'INSIDE_MIDDLE_RIGHT',
  'INSIDE_BOTTOM_CENTER',
];
const SIDE_POS = [
  'OUTSIDE_LEFT_TOP',
  'OUTSIDE_LEFT_MIDDLE',
  'OUTSIDE_LEFT_BOTTOM',
  'OUTSIDE_RIGHT_TOP',
  'OUTSIDE_RIGHT_MIDDLE',
  'OUTSIDE_RIGHT_BOTTOM',
];
const TEXTS = [
  'a',
  'Middle',
  'two  sp',
  ' x',
  'x ',
  'tab\tx',
  'nl\nx',
  'été',
  '日本  語',
  `${'x'.repeat(1030)}  y`,
  '   ',
  '',
  'a  b  c',
  'wide          gap',
];
const SHAPES = [
  '',
  'Square',
  'Circle',
  'Oval',
  'Step',
  'Hexagon',
  'Diamond',
  'Table',
  'Cloud',
  'RealSquare',
  'Package',
  'Class',
  'Text',
];
const CONTAINER_SHAPES = ['', '', 'Square', 'Circle', 'Cloud', 'Package', 'Step'];
const DIRS = ['Right', 'Bottom', 'Left', 'Top'];
const CONTAINER_DIRS = ['Right', 'Bottom', 'Left', 'Top', 'Right', 'Right'];
const HEADS = ['', 'none', 'triangle', 'diamond', 'arrow'];
const OPS = [
  'height',
  'width',
  'connect',
  'fixed',
  'invisible',
  'shape',
  'paint',
  'label',
  'dir',
  'reverse',
  'connect',
  'height',
];

interface DLabel {
  text: string;
  pos: string;
  w: number;
  h: number;
  fixed: boolean;
}
interface DPaint {
  order: number;
  z: number;
  opaque: boolean;
}
interface DNode {
  id: number;
  container: number;
  w: number;
  h: number;
  shape: string;
  at?: [number, number];
  fixedAt?: [number, number];
  dw: boolean;
  dh: boolean;
  label?: DLabel;
  icon?: DLabel;
  paint?: DPaint;
  invisible: boolean;
}
interface DEdge {
  id: number;
  from: number;
  to: number;
  src: string;
  dst: string;
  flags: Record<'label' | 'explicit' | 'curve' | 'invisible' | 'style' | 'src' | 'dst', boolean>;
  fromCol?: number;
  toCol?: number;
}
interface DMutation {
  op: string;
  node: number;
  to: number;
  value: number;
  shape: string;
  paint?: DPaint;
  label?: DLabel;
  dir: string;
}
interface DSpec {
  seed: number;
  directions: [number, string][];
  nodes: DNode[];
  edges: DEdge[];
  nears: [number, number][];
  vesselNears: number[];
  mutations: DMutation[];
}

/** The overlay's `diffGen`. */
class DiffGen {
  readonly spec: DSpec;
  nextId = 1;
  placed: boolean;
  mixed: boolean;
  readonly leaves: number[] = [];

  constructor(
    readonly r: DiffRand,
    seed: number
  ) {
    this.spec = {
      seed,
      directions: [],
      nodes: [],
      edges: [],
      nears: [],
      vesselNears: [],
      mutations: [],
    };
    this.placed = r.chance(500);
    this.mixed = r.chance(20);
  }

  node(container: number, w: number, h: number, shape: string): number {
    const r = this.r;
    const n: DNode = {
      id: this.nextId,
      container,
      w,
      h,
      shape,
      dw: false,
      dh: false,
      invisible: false,
    };
    this.nextId++;
    if (this.placed && !(this.mixed && r.chance(300))) {
      const x = r.pick([0, 30, 60, 90, 120, 150, 200, 260]) + r.n(5);
      const y = r.pick([0, 0, 40, 80]) + r.n(5);
      n.at = [x, y];
    }
    n.dw = r.chance(120);
    n.dh = r.chance(120);
    if (r.chance(300)) {
      const pos = r.chance(500) ? r.pick(SIDE_POS) : r.pick(ALL_POS);
      const text = r.pick(TEXTS);
      const lw = r.pick([0, 8, 10, 30, 48, 120, 400]);
      const lh = r.pick([0, 10, 15, 21]);
      n.label = { text, pos, w: lw, h: lh, fixed: r.chance(500) };
    }
    if (r.chance(150)) {
      const pos = r.pick(ALL_POS);
      n.icon = { text: '', pos, w: 0, h: 0, fixed: r.chance(500) };
    }
    if (r.chance(400)) {
      let order = n.id;
      if (!r.chance(800)) order = 1 + r.n(5);
      const z = r.pick([0, 0, 1, -1]);
      n.paint = { order, z, opaque: r.chance(600) };
    }
    if (r.chance(25)) {
      const x = r.n(50);
      n.fixedAt = [x, r.n(50)];
    }
    n.invisible = r.chance(25);
    this.spec.nodes.push(n);
    return n.id;
  }

  leaf(container: number, w: number, h: number, shape: string): number {
    const id = this.node(container, w, h, shape);
    this.leaves.push(id);
    return id;
  }

  edge(a: number, b: number, plain: boolean): void {
    const r = this.r;
    const e: DEdge = {
      id: this.spec.edges.length + 1,
      from: a,
      to: b,
      src: '',
      dst: 'triangle',
      flags: {
        label: false,
        explicit: false,
        curve: false,
        invisible: false,
        style: false,
        src: false,
        dst: false,
      },
    };
    if (!plain) {
      if (r.chance(250)) {
        e.src = r.pick(HEADS);
        e.dst = r.pick(HEADS);
      }
      e.flags.label = r.chance(50);
      e.flags.explicit = r.chance(50);
      e.flags.curve = r.chance(40);
      e.flags.invisible = r.chance(40);
      e.flags.style = r.chance(40);
      e.flags.src = r.chance(30);
      e.flags.dst = r.chance(30);
      if (r.chance(30)) e.fromCol = r.n(3);
      if (r.chance(30)) e.toCol = r.n(3);
    }
    this.spec.edges.push(e);
  }

  chain(container: number): number[] {
    const r = this.r;
    const k = r.pick([2, 2, 3, 3, 4, 5, 7]);
    const h = r.pick([10, 20, 30, 40]);
    const ids: number[] = [];
    for (let i = 0; i < k; i++) {
      let hh = h;
      if (!r.chance(900)) hh = r.pick([10, 20, 30, 40]);
      let shape = 'Step';
      if (!r.chance(950)) shape = r.pick(SHAPES);
      const w = r.pick([10, 20, 35, 40, 70, 100]);
      ids.push(this.leaf(container, w, hh, shape));
    }
    for (let i = 1; i < k; i++) {
      let a = ids[i - 1] as number;
      let b = ids[i] as number;
      if (r.chance(80)) [a, b] = [b, a];
      this.edge(a, b, r.chance(800));
      if (r.chance(70)) this.edge(a, b, true);
    }
    if (k >= 3 && r.chance(80)) this.edge(ids[0] as number, ids[k - 1] as number, true);
    return ids;
  }

  group(container: number, hubs: number[]): void {
    const r = this.r;
    const k = r.pick([2, 2, 3, 3, 4, 5, 8]);
    const shape = r.pick(SHAPES);
    let w: number;
    let h: number;
    if (r.chance(400)) {
      w = r.pick([20, 40, 80]);
      h = w;
    } else {
      w = r.pick([20, 40, 80, 100]);
      h = r.pick([20, 40, 60]);
    }
    const ids: number[] = [];
    for (let i = 0; i < k; i++) {
      let s = shape;
      let ww = w;
      let hh = h;
      if ((shape === '' || shape === 'Square') && r.chance(400)) {
        s = shape === 'Square' ? '' : 'Square';
      } else if (r.chance(60)) {
        s = r.pick(SHAPES);
      }
      if (r.chance(80)) ww = w * r.pick([2, 4, 5, 0.2]);
      if (r.chance(50)) hh = h * r.pick([4, 5, 0.25, 0.2]);
      ids.push(this.leaf(container, ww, hh, s));
    }
    const mine = hubs.length > 0 ? r.sample(hubs, Math.min(hubs.length, r.pick([1, 1, 2]))) : [];
    const outward = r.chance(500);
    for (const hub of mine) {
      for (const n of ids) {
        if (r.chance(50)) continue;
        let [a, b] = outward ? [n, hub] : [hub, n];
        if (r.chance(60)) [a, b] = [b, a];
        this.edge(a, b, r.chance(850));
        if (r.chance(40)) this.edge(a, b, true);
      }
    }
  }

  containers(): number[] {
    const r = this.r;
    const containers = [0];
    const depth = new Map<number, number>([[0, 0]]);
    const count = r.pick([0, 0, 1, 1, 2, 3, 4]);
    for (let i = 0; i < count; i++) {
      const eligible = containers.filter((c) => (depth.get(c) ?? 0) < 3);
      const parent = r.pick(eligible);
      const w = r.pick([100, 200, 300]);
      const h = r.pick([100, 200]);
      const c = this.node(parent, w, h, r.pick(CONTAINER_SHAPES));
      containers.push(c);
      depth.set(c, (depth.get(parent) ?? 0) + 1);
    }
    for (const c of containers) {
      if (r.chance(300)) this.spec.directions.push([c, r.pick(CONTAINER_DIRS)]);
    }
    return containers;
  }

  mutations(containers: number[], everything: number[]): void {
    const r = this.r;
    const count = r.pick([0, 0, 0, 1, 1, 2]);
    for (let i = 0; i < count; i++) {
      const op = r.pick(OPS);
      const target = everything.length > 0 ? r.pick(everything) : 0;
      const m: DMutation = { op, node: target, to: 0, value: 0, shape: '', dir: '' };
      if (op === 'height' || op === 'width') m.value = r.pick([10, 20, 30, 40, 70]);
      else if (op === 'connect') m.to = everything.length > 0 ? r.pick(everything) : 0;
      else if (op === 'shape') m.shape = r.pick(SHAPES);
      else if (op === 'paint') m.paint = { order: 1 + r.n(19), z: r.pick([0, 1]), opaque: true };
      else if (op === 'label') {
        const text = r.pick(TEXTS);
        const pos = r.pick(SIDE_POS);
        m.label = { text, pos, w: r.pick([30, 120]), h: 15, fixed: false };
      } else if (op === 'dir') {
        m.node = r.pick(containers);
        m.dir = r.pick(DIRS);
      } else if (op === 'reverse') {
        m.node = r.pick(containers);
      }
      this.spec.mutations.push(m);
    }
  }
}

/** The overlay's `diffGenerate`. */
function generate(c: number): DSpec {
  const r = new DiffRand(c);
  const g = new DiffGen(r, c);
  const containers = g.containers();
  const chains: number[][] = [];
  const chainCount = r.pick([0, 1, 1, 2, 3]);
  for (let i = 0; i < chainCount; i++) chains.push(g.chain(r.pick(containers)));
  // two rows joined by parallel edges
  if (chains.length >= 2 && r.chance(300)) {
    const two = r.sample(
      chains.map((_, i) => i),
      2
    );
    const x = r.pick(chains[two[0] as number] as number[]);
    const y = r.pick(chains[two[1] as number] as number[]);
    g.edge(x, y, true);
    g.edge(x, y, true);
  }
  const leafCount = r.pick([0, 1, 2, 3]);
  for (let i = 0; i < leafCount; i++) {
    const container = r.pick(containers);
    const w = r.pick([20, 40, 80]);
    const h = r.pick([20, 40, 60]);
    g.leaf(container, w, h, r.pick(SHAPES));
  }
  const groupCount = r.pick([0, 1, 1, 2, 3]);
  for (let i = 0; i < groupCount; i++) {
    const pool = [...g.leaves, ...containers.slice(1)];
    const hubs = pool.length > 0 ? r.sample(pool, Math.min(pool.length, 3)) : [];
    g.group(r.pick(containers), hubs);
  }
  const everything = [...g.leaves, ...containers.slice(1)];
  const edgeCount = r.pick([0, 0, 1, 2, 4]);
  for (let i = 0; i < edgeCount; i++) {
    if (everything.length >= 2) {
      const a = r.pick(everything);
      g.edge(a, r.pick(everything), false);
    }
  }
  const nearCount = r.pick([0, 0, 0, 1, 2, 3]);
  for (let i = 0; i < nearCount; i++) {
    if (everything.length >= 2) {
      const two = r.sample(everything, 2);
      g.spec.nears.push([two[0] as number, two[1] as number]);
    }
  }
  if (everything.length > 0) {
    const count = r.pick([0, 0, 1, 2, 3]);
    for (let i = 0; i < count; i++) g.spec.vesselNears.push(r.pick(everything));
  }
  g.mutations(containers, everything);
  return g.spec;
}

const direction = (s: string): Orientation =>
  (
    ({
      Right: Orientation.Right,
      Bottom: Orientation.Bottom,
      Left: Orientation.Left,
      Top: Orientation.Top,
    }) as Record<string, Orientation>
  )[s] ?? Orientation.NONE;

const makeLabel = (l: DLabel): Label => ({
  text: l.text,
  position: positionFromString(l.pos),
  width: l.w,
  height: l.h,
  positionFixed: l.fixed,
});
const plainLabel = (text: string, size: number): Label => ({
  text,
  position: 0,
  width: size,
  height: size,
  positionFixed: false,
});

/** The overlay's `diffBuild`. */
function build(spec: DSpec): Graph {
  const g = newGraph();
  const byId = new Map<number, Node>();
  for (const n of spec.nodes) {
    const node = newNode(n.id, n.w, n.h);
    setShape(node, n.shape);
    if (n.dw) node.desiredWidth = node.width;
    if (n.dh) node.desiredHeight = node.height;
    if (n.at) node.topLeft = newPoint(n.at[0], n.at[1]);
    if (n.label) node.label = makeLabel(n.label);
    if (n.icon)
      node.icon = { position: positionFromString(n.icon.pos), positionFixed: n.icon.fixed };
    if (n.paint)
      node.stepPaint = { order: n.paint.order, zIndex: n.paint.z, opaque: n.paint.opaque };
    if (n.fixedAt) node.fixedTopLeft = newPoint(n.fixedAt[0], n.fixedAt[1]);
    node.isInvisible = n.invisible;
    addNewNodeToContainer(g, byId.get(n.container), node);
    byId.set(n.id, node);
  }
  for (const [c, dir] of spec.directions) g.directions.set(byId.get(c), direction(dir));
  for (const e of spec.edges) {
    const edge = connect(g, byId.get(e.from) as Node, byId.get(e.to) as Node);
    edge.id = e.id;
    edge.sourceArrowhead = e.src;
    edge.targetArrowhead = e.dst;
    if (e.flags.label) edge.label = plainLabel('l', 10);
    edge.keepExplicit = e.flags.explicit;
    edge.isCurve = e.flags.curve;
    edge.isInvisible = e.flags.invisible;
    if (e.flags.style) edge.style.stroke = 'red';
    if (e.flags.src) edge.sourceArrowheadLabel = plainLabel('s', 5);
    if (e.flags.dst) edge.targetArrowheadLabel = plainLabel('t', 5);
    edge.fromTableColumnIndex = e.fromCol;
    edge.toTableColumnIndex = e.toCol;
  }
  for (const [a, b] of spec.nears) addNear(byId.get(a), byId.get(b));
  return g;
}

const activeById = (g: Graph): Map<number, Node> => new Map(g.nodes.map((n) => [Number(n.id), n]));

/** The keys by id, the root (id 0) included: `Array.sort` would put `undefined` last unasked. */
const sorted = (keys: Iterable<Node | undefined>): (Node | undefined)[] =>
  [...keys]
    .map((key) => ({ key, id: key === undefined ? 0 : key.id }))
    .sort((a, b) => compareEntityIds(a.id, b.id))
    .map(({ key }) => key);

/** The overlay's `diffVesselNears`. */
function vesselNears(g: Graph, spec: DSpec): void {
  if (spec.vesselNears.length === 0) return;
  const active = activeById(g);
  const vessels = [...sorted(g.clusters.keys()), ...sorted(g.sequences.keys())] as Node[];
  vessels.forEach((v, i) => {
    if (v.graph === undefined) return;
    const target = active.get(spec.vesselNears[i % spec.vesselNears.length] as number);
    if (target !== undefined && target !== v) addNear(v, target);
  });
}

/** One change of the overlay's `diffMutate`. */
function mutation(g: Graph, active: Map<number, Node>, m: DMutation, i: number): void {
  const node = active.get(m.node);
  if (m.op === 'dir' || m.op === 'reverse') {
    if (m.node !== 0 && node === undefined) return;
    if (m.op === 'dir') {
      g.directions.set(node, direction(m.dir));
    } else {
      const children = g.containers.get(node);
      if (children !== undefined) g.containers.set(node, [...children].reverse());
    }
    return;
  }
  if (node === undefined) return;
  if (m.op === 'height') node.height = m.value;
  else if (m.op === 'width') node.width = m.value;
  else if (m.op === 'connect') {
    const to = active.get(m.to);
    if (to === undefined) return;
    const edge = connect(g, node, to);
    edge.id = 1000 + i;
    edge.targetArrowhead = TRIANGLE_ARROWHEAD;
  } else if (m.op === 'fixed') node.fixedTopLeft = newPoint(1, 1);
  else if (m.op === 'invisible') node.isInvisible = true;
  else if (m.op === 'shape') setShape(node, m.shape);
  else if (m.op === 'paint' && m.paint !== undefined) {
    node.stepPaint = { order: m.paint.order, zIndex: m.paint.z, opaque: m.paint.opaque };
  } else if (m.op === 'label' && m.label !== undefined) node.label = makeLabel(m.label);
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
      [
        String(a.edge.id),
        id(a.originallyFrom),
        id(a.originallyTo),
        id(a.currentFrom),
        id(a.currentTo),
      ].join(':')
    )
    .join(' ');

/** The overlay's `diffNodeLine`. */
function nodeLine(tag: string, n: Node): string {
  return (
    `${tag} ${id(n)} ${bits(n.width)} ${bits(n.height)} ${point(n.topLeft)} ${id(n.container)} ` +
    `${id(n.cluster?.vessel)} ${id(n.sequence?.vessel)} ${n.edges.length} ${String(n.isClusterVessel)} ` +
    `${String(n.graph !== undefined)} ${String(n.herdAssignment !== undefined)} [${ids(sorted(n.nears))}]|`
  );
}

/** The overlay's `diffDump`. */
function dump(g: Graph): string {
  let out = '';
  for (const n of g.nodes) out += nodeLine('n', n);
  for (const c of sorted(g.containers.keys()))
    out += `c ${id(c)}: ${ids(g.containers.get(c) ?? [])}|`;
  for (const e of g.edges) out += `e ${String(e.id)} ${id(e.from)} ${id(e.to)}|`;
  for (const v of sorted(g.sequences.keys()) as Node[]) {
    const s = g.sequences.get(v);
    if (s === undefined) continue;
    out += nodeLine('sv', v);
    out += `s ${id(v)} ${id(s.container)}: ${ids(s.nodes)} / ${abductions(s.edgeAbductions)}|`;
    for (const m of s.nodes) out += nodeLine('sm', m);
  }
  for (const v of sorted(g.clusters.keys()) as Node[]) {
    const k = g.clusters.get(v);
    if (k === undefined) continue;
    out += nodeLine('kv', v);
    out += `k ${id(v)} ${k.arrangement} ${k.desiredArrangement} ${bits(k.padding)} ${String(k.fixedSize)} `;
    out += `${id(k.container)}: ${ids(k.nodes)} / ${abductions(k.edgeAbductions)}|`;
    for (const m of k.nodes) out += nodeLine('km', m);
  }
  for (const h of sorted(g.hubs.keys()) as Node[])
    out += `h ${id(h)}: ${ids(g.hubs.get(h) ?? [])}|`;
  return out;
}

/** The overlay's `diffHash`: FNV-1a over the bytes (the trace is ASCII). */
function hash(text: string): string {
  let value = 14695981039346656037n;
  for (let i = 0; i < text.length; i++) {
    value ^= BigInt(text.charCodeAt(i));
    value = (value * 1099511628211n) & MASK;
  }
  return value.toString(16).padStart(16, '0');
}

/** The overlay's `diffRun`, stopping before `stop` where Go's preflight did. */
function trace(spec: DSpec, stop: string | undefined): string {
  const g = build(spec);
  const random = new GoRand(spec.seed);
  let out = '';
  const ctx = () => newRunContext('AddClustersTransactions');
  const steps: [string, () => void][] = [
    ['S', () => addSequences(g, random)],
    ['C', () => addClusters(ctx(), g, spec.seed, random)],
    ['H', () => addHubs(g)],
    ['N', () => vesselNears(g, spec)],
    [
      'T',
      () => {
        if (spec.seed % 3 === 0) resetClusters(g);
      },
    ],
    ['L', () => cleanup(g)],
    [
      'D',
      () => {
        if (g.sequences.size === 0) return;
        const edges = [...(sequenceDefiningEdges(build(spec), g) ?? [])].map(Number);
        out += `D [${edges.sort((a, b) => a - b).join(' ')}]\n`;
      },
    ],
    [
      'M',
      () => {
        const active = activeById(g);
        spec.mutations.forEach((m, i) => mutation(g, active, m, i));
      },
    ],
    ['R', () => addSequences(g, random)],
    ['T2', () => resetClusters(g)],
    ['C2', () => addClusters(ctx(), g, spec.seed + 1, random)],
    ['H2', () => addHubs(g)],
    ['L2', () => cleanup(g)],
    ['R2', () => addSequences(g, random)],
  ];
  for (const [name, run] of steps) {
    if (name === stop) return out;
    try {
      run();
    } catch {
      return `${out}E ${name}\n`;
    }
    out += `${name} ${dump(g)}\n`;
  }
  return `${out}Z ${random.int63()}\n`;
}

const expected = JSON.parse(
  readFileSync(join(import.meta.dirname, 'discovery-differential.json'), 'utf8')
) as { cases: string[]; preflightStops: Record<string, string> };

describe('the discovery stages against Go, on random graphs', () => {
  it('has the 3,000 cases', () => {
    expect(expected.cases).toHaveLength(3000);
  });

  // One test for 3,000 graphs, each through thirteen steps: about 3.5 s here and close to
  // vitest's default 5 s on CI, where the topology preflight that every stage runs since #1479
  // (about 7% of this test) took it past. The timeout is the test's patience, not a limit.
  it('gives Go’s graph after every step, in every case', { timeout: 60_000 }, () => {
    const differing = expected.cases.flatMap((want, c) =>
      hash(trace(generate(c), expected.preflightStops[String(c)])) === want ? [] : [c]
    );
    expect(differing).toEqual([]);
  });
});
