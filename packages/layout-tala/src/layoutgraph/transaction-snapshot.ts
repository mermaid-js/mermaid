// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/transaction_snapshot.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/transaction_snapshot.go
// (d2 411e9ce52): the topology snapshot of a transaction (`captureNode`, `captureEdge`,
// `captureGraph` and their restores, `captureRuntimeStateContext`,
// `chargeRuntimeStateContext`, `collectRuntimeObjectsContext`) and the route capture of a
// geometry snapshot (`captureGeometryStateContext`).
//
// Go's `exactSliceSnapshot` keeps a slice header and its backing array, so a rollback puts the
// very slice back with its elements. A JavaScript array is its own header and backing: the
// snapshot keeps the array object and a copy of its elements, and a restore writes them back
// into that object. Where Go charges a unit per slot of a slice's capacity, the port charges
// one per element: an array has no capacity.

import type { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import type { WorkGuard } from '../limits/work.ts';
import { MAX_ENGINE_EDGES, MAX_ENGINE_NODES } from '../limits/work.ts';
import type { Cluster, EdgeAbduction } from './cluster.ts';
import type { Edge } from './edge.ts';
import type { Graph } from './graph.ts';
import type { Hierarchy } from './hierarchy.ts';
import type { Label } from './label.ts';
import type { HerdAssignment, LongDistanceNeighborRequirements, Node } from './node.ts';
import type { Sequence } from './sequence.ts';
import type { Tree } from './tree.ts';

/** Go's `exactSliceSnapshot`: the array object and its elements. */
export interface ArraySnapshot<T> {
  readonly array: T[];
  readonly elements: readonly T[];
}

export function captureArray<T>(array: T[]): ArraySnapshot<T> {
  return { array, elements: [...array] };
}

/** Writes the elements back into the very array and returns it. */
export function restoreArray<T>(snapshot: ArraySnapshot<T>): T[] {
  const { array, elements } = snapshot;
  array.length = elements.length;
  for (let i = 0; i < elements.length; i++) array[i] = elements[i] as T;
  return array;
}

export interface ArrayMapSnapshot<K, T> {
  readonly map: Map<K, T[]>;
  readonly values: Map<K, ArraySnapshot<T>>;
}

function captureArrayMap<K, T>(map: Map<K, T[]>): ArrayMapSnapshot<K, T> {
  const values = new Map<K, ArraySnapshot<T>>();
  for (const [key, items] of map) values.set(key, captureArray(items));
  return { map, values };
}

function restoreArrayMap<K, T>(snapshot: ArrayMapSnapshot<K, T>): Map<K, T[]> {
  snapshot.map.clear();
  for (const [key, items] of snapshot.values) snapshot.map.set(key, restoreArray(items));
  return snapshot.map;
}

/** Go's `restoreMap`: the original map object, holding the snapshot's entries again. */
function restoreMap<K, V>(original: Map<K, V>, entries: ReadonlyMap<K, V>): Map<K, V> {
  original.clear();
  for (const [key, value] of entries) original.set(key, value);
  return original;
}

function restoreSet<T>(original: Set<T>, entries: ReadonlySet<T>): Set<T> {
  original.clear();
  for (const value of entries) original.add(value);
  return original;
}

/** Go's `pointerSnapshot` of a record: the object and a copy of its fields. */
export interface RecordSnapshot<T extends object> {
  readonly ref: T;
  readonly value: T;
}

function captureRecord<T extends object>(ref: T | undefined): RecordSnapshot<T> | undefined {
  return ref === undefined ? undefined : { ref, value: { ...ref } };
}

function restoreRecord<T extends object>(snapshot: RecordSnapshot<T> | undefined): void {
  if (snapshot !== undefined) Object.assign(snapshot.ref, snapshot.value);
}

/** Go's `nodeSnapshot`. */
export interface NodeSnapshot {
  value: Node;
  topLeft: RecordSnapshot<Point> | undefined;
  fixedTopLeft: RecordSnapshot<Point> | undefined;
  label: RecordSnapshot<Label> | undefined;
  icon: RecordSnapshot<NonNullable<Node['icon']>> | undefined;
  stepPaint: RecordSnapshot<NonNullable<Node['stepPaint']>> | undefined;
  margin: RecordSnapshot<Node['margin']> | undefined;
  padding: RecordSnapshot<Node['padding']> | undefined;
  edges: ArraySnapshot<Edge>;
  nears: Set<Node>;
  loopOffsets: Map<Orientation, number> | undefined;
  longDistance: Map<Node, LongDistanceNeighborRequirements> | undefined;
}

function captureNode(node: Node): NodeSnapshot {
  const longDistance = node.longDistanceNeighborRequirements;
  return {
    value: { ...node },
    topLeft: captureRecord(node.topLeft),
    fixedTopLeft: captureRecord(node.fixedTopLeft),
    label: captureRecord(node.label),
    icon: captureRecord(node.icon),
    stepPaint: captureRecord(node.stepPaint),
    margin: captureRecord(node.margin),
    padding: captureRecord(node.padding),
    edges: captureArray(node.edges),
    nears: new Set(node.nears),
    loopOffsets: node.loopOffsets === undefined ? undefined : new Map(node.loopOffsets),
    longDistance:
      longDistance === undefined
        ? undefined
        : new Map([...longDistance].map(([key, value]) => [key, { ...value }])),
  };
}

function restoreNode(node: Node, s: NodeSnapshot): void {
  for (const record of [
    s.topLeft,
    s.fixedTopLeft,
    s.label,
    s.icon,
    s.stepPaint,
    s.margin,
    s.padding,
  ]) {
    restoreRecord<object>(record);
  }
  Object.assign(node, s.value);
  node.edges = restoreArray(s.edges);
  node.nears = restoreSet(s.value.nears, s.nears);
  const { loopOffsets, longDistanceNeighborRequirements } = s.value;
  if (loopOffsets !== undefined && s.loopOffsets !== undefined) {
    node.loopOffsets = restoreMap(loopOffsets, s.loopOffsets);
  }
  if (longDistanceNeighborRequirements !== undefined && s.longDistance !== undefined) {
    // Go's map holds structs: restore copies, so a later change in place reaches no snapshot.
    node.longDistanceNeighborRequirements = restoreMap(
      longDistanceNeighborRequirements,
      new Map([...s.longDistance].map(([key, value]) => [key, { ...value }]))
    );
  }
}

/** Go's `edgeSnapshot`. */
export interface EdgeSnapshot {
  value: Edge;
  points: ArraySnapshot<Point>;
  pointValues: RecordSnapshot<Point>[];
  labels: (RecordSnapshot<Label> | undefined)[];
  style: RecordSnapshot<Edge['style']>;
}

/** Go's `captureEdge`. */
export function captureEdge(edge: Edge): EdgeSnapshot {
  return {
    value: { ...edge },
    points: captureArray(edge.points),
    pointValues: edge.points.map((point) => ({ ref: point, value: { ...point } })),
    labels: [edge.label, edge.sourceArrowheadLabel, edge.targetArrowheadLabel].map(captureRecord),
    style: { ref: edge.style, value: { ...edge.style } },
  };
}

/**
 * Go's `(edgeSnapshot).restore`: the labels, every route point object's values, the route
 * array's elements, then the edge's fields with the very route array.
 */
export function restoreEdge(edge: Edge, s: EdgeSnapshot): void {
  for (const label of s.labels) restoreRecord(label);
  for (const point of s.pointValues) restoreRecord(point);
  const points = restoreArray(s.points);
  const style = s.style.ref;
  for (const key of Object.keys(style)) delete style[key as keyof typeof style];
  Object.assign(style, s.style.value);
  Object.assign(edge, s.value);
  edge.points = points;
}

/** Go's `graphSnapshot`. */
export interface GraphSnapshot {
  isRootHierarchy: boolean;
  nodes: ArraySnapshot<Node>;
  edges: ArraySnapshot<Edge>;
  cellSize: number;
  containers: ArrayMapSnapshot<Node | undefined, Node>;
  clusters: Map<Node, Cluster>;
  trees: ArrayMapSnapshot<Node | undefined, Tree>;
  nodeToTree: Map<Node, Tree>;
  hubs: ArrayMapSnapshot<Node, Node>;
  sequences: Map<Node, Sequence>;
  directions: Map<Node | undefined, Orientation>;
  commonSiblings: ArrayMapSnapshot<Node, Node> | undefined;
  refs: Pick<Graph, 'clusters' | 'nodeToTree' | 'sequences' | 'directions'>;
}

function captureGraph(graph: Graph): GraphSnapshot {
  return {
    isRootHierarchy: graph.isRootHierarchy,
    nodes: captureArray(graph.nodes),
    edges: captureArray(graph.edges),
    cellSize: graph.cellSize,
    containers: captureArrayMap(graph.containers),
    clusters: new Map(graph.clusters),
    trees: captureArrayMap(graph.trees),
    nodeToTree: new Map(graph.nodeToTree),
    hubs: captureArrayMap(graph.hubs),
    sequences: new Map(graph.sequences),
    directions: new Map(graph.directions),
    commonSiblings:
      graph.commonUncleSiblings === undefined
        ? undefined
        : captureArrayMap(graph.commonUncleSiblings),
    refs: {
      clusters: graph.clusters,
      nodeToTree: graph.nodeToTree,
      sequences: graph.sequences,
      directions: graph.directions,
    },
  };
}

function restoreGraph(graph: Graph, s: GraphSnapshot): void {
  graph.isRootHierarchy = s.isRootHierarchy;
  graph.nodes = restoreArray(s.nodes);
  graph.edges = restoreArray(s.edges);
  graph.cellSize = s.cellSize;
  graph.containers = restoreArrayMap(s.containers);
  graph.clusters = restoreMap(s.refs.clusters, s.clusters);
  graph.trees = restoreArrayMap(s.trees);
  graph.nodeToTree = restoreMap(s.refs.nodeToTree, s.nodeToTree);
  graph.hubs = restoreArrayMap(s.hubs);
  graph.sequences = restoreMap(s.refs.sequences, s.sequences);
  graph.directions = restoreMap(s.refs.directions, s.directions);
  graph.commonUncleSiblings =
    s.commonSiblings === undefined ? undefined : restoreArrayMap(s.commonSiblings);
}

export interface GroupSnapshot<T extends Cluster | Sequence> {
  value: T;
  nodes: ArraySnapshot<Node>;
  edgeAbductions: ArraySnapshot<EdgeAbduction>;
}

/** Go's topology part of a `GraphState`: every object a topology operation may change. */
export interface TopologySnapshot {
  graph: GraphSnapshot;
  nodes: Map<Node, NodeSnapshot>;
  edges: Map<Edge, EdgeSnapshot>;
  clusters: Map<Cluster, GroupSnapshot<Cluster>>;
  sequences: Map<Sequence, GroupSnapshot<Sequence>>;
  trees: Map<Tree, { value: Tree; children: ArraySnapshot<Tree> }>;
  edgeAbductions: Map<EdgeAbduction, EdgeAbduction>;
  herds: Map<HerdAssignment, { value: HerdAssignment; opposite: Set<Node>; same: Set<Node> }>;
  hierarchies: Map<Hierarchy, { value: Hierarchy; levels: Map<Node, number> }>;
}

/** Go's runtime objects: one set per kind, in the order the traversal found them. */
export interface RuntimeObjects {
  nodes: Set<Node>;
  edges: Set<Edge>;
  clusters: Set<Cluster>;
  sequences: Set<Sequence>;
  trees: Set<Tree>;
  edgeAbductions: Set<EdgeAbduction>;
  herds: Set<HerdAssignment>;
  hierarchies: Set<Hierarchy>;
}

type Kind = keyof RuntimeObjects;

const LIMITS: Readonly<Record<Kind, readonly [number, string]>> = {
  nodes: [MAX_ENGINE_NODES, 'node'],
  edges: [MAX_ENGINE_EDGES, 'edge'],
  clusters: [MAX_ENGINE_NODES, 'cluster'],
  sequences: [MAX_ENGINE_NODES, 'sequence'],
  trees: [MAX_ENGINE_NODES, 'tree'],
  edgeAbductions: [MAX_ENGINE_EDGES, 'edge-abduction'],
  herds: [MAX_ENGINE_NODES, 'herd'],
  hierarchies: [MAX_ENGINE_NODES, 'hierarchy'],
};

/** Go's `runtimeCollector` and `collect`: one unit per reference followed, `undefined` too. */
class RuntimeCollector {
  readonly objects: RuntimeObjects = {
    nodes: new Set(),
    edges: new Set(),
    clusters: new Set(),
    sequences: new Set(),
    trees: new Set(),
    edgeAbductions: new Set(),
    herds: new Set(),
    hierarchies: new Set(),
  };
  /** The objects found and not yet followed, per kind. */
  readonly queues: { [K in Kind]: RuntimeObjects[K] extends Set<infer T> ? T[] : never } = {
    nodes: [],
    edges: [],
    clusters: [],
    sequences: [],
    trees: [],
    edgeAbductions: [],
    herds: [],
    hierarchies: [],
  };
  private readonly guard: WorkGuard;
  private readonly scope: string;

  constructor(guard: WorkGuard, scope: string) {
    this.guard = guard;
    this.scope = scope;
  }

  add<K extends Kind>(
    kind: K,
    value: (RuntimeObjects[K] extends Set<infer T> ? T : never) | undefined
  ): void {
    this.guard.step();
    if (value === undefined) return;
    const seen = this.objects[kind] as Set<unknown>;
    if (seen.has(value)) return;
    const [limit, name] = LIMITS[kind];
    if (seen.size >= limit)
      throw new Error(`TALA ${this.scope} ${name} snapshot exceeds limit ${limit}`);
    seen.add(value);
    (this.queues[kind] as unknown[]).push(value);
  }
}

function collectRoots(graph: Graph, c: RuntimeCollector): void {
  for (const node of graph.nodes) c.add('nodes', node);
  for (const edge of graph.edges) c.add('edges', edge);
  for (const [container, children] of graph.containers) {
    c.add('nodes', container);
    for (const child of children) c.add('nodes', child);
  }
  collectGroupRoots(graph, c);
}

/** The roots in the graph's clusters, sequences, trees, hubs, siblings and directions. */
function collectGroupRoots(graph: Graph, c: RuntimeCollector): void {
  for (const [vessel, cluster] of graph.clusters) {
    c.add('nodes', vessel);
    c.add('clusters', cluster);
  }
  for (const [vessel, sequence] of graph.sequences) {
    c.add('nodes', vessel);
    c.add('sequences', sequence);
  }
  for (const [node, trees] of graph.trees) {
    c.add('nodes', node);
    for (const tree of trees) c.add('trees', tree);
  }
  for (const [node, tree] of graph.nodeToTree) {
    c.add('nodes', node);
    c.add('trees', tree);
  }
  for (const [hub, nodes] of graph.hubs) {
    c.add('nodes', hub);
    for (const node of nodes) c.add('nodes', node);
  }
  for (const [node, siblings] of graph.commonUncleSiblings ?? []) {
    c.add('nodes', node);
    for (const sibling of siblings) c.add('nodes', sibling);
  }
  for (const node of graph.directions.keys()) c.add('nodes', node);
}

function followNode(c: RuntimeCollector, node: Node): void {
  c.add('nodes', node.container);
  for (const near of node.nears) c.add('nodes', near);
  for (const neighbor of node.longDistanceNeighborRequirements?.keys() ?? [])
    c.add('nodes', neighbor);
  for (const edge of node.edges) c.add('edges', edge);
  c.add('clusters', node.cluster);
  c.add('sequences', node.sequence);
  c.add('herds', node.herdAssignment);
  c.add('hierarchies', node.hierarchy);
}

function followGroup(c: RuntimeCollector, group: Cluster | Sequence): void {
  c.add('nodes', group.vessel);
  c.add('nodes', group.container);
  for (const node of group.nodes) c.add('nodes', node);
  for (const abduction of group.edgeAbductions) c.add('edgeAbductions', abduction);
}

function followTree(c: RuntimeCollector, tree: Tree): void {
  c.add('nodes', tree.node);
  c.add('edges', tree.sentinelEdge);
  c.add('trees', tree.parent);
  for (const child of tree.children) c.add('trees', child);
}

function followAbduction(c: RuntimeCollector, abduction: EdgeAbduction): void {
  c.add('edges', abduction.edge);
  c.add('nodes', abduction.originallyFrom);
  c.add('nodes', abduction.originallyTo);
  c.add('nodes', abduction.currentFrom);
  c.add('nodes', abduction.currentTo);
}

/** Follows one queued object, taking the kinds in Go's order; false when all are followed. */
function followNext(c: RuntimeCollector, next: Record<Kind, number>): boolean {
  const q = c.queues;
  if (next.nodes < q.nodes.length) followNode(c, q.nodes[next.nodes++] as Node);
  else if (next.edges < q.edges.length) {
    const edge = q.edges[next.edges++] as Edge;
    c.add('nodes', edge.from);
    c.add('nodes', edge.to);
  } else if (next.clusters < q.clusters.length)
    followGroup(c, q.clusters[next.clusters++] as Cluster);
  else if (next.sequences < q.sequences.length) {
    followGroup(c, q.sequences[next.sequences++] as Sequence);
  } else if (next.trees < q.trees.length) followTree(c, q.trees[next.trees++] as Tree);
  else if (next.edgeAbductions < q.edgeAbductions.length) {
    followAbduction(c, q.edgeAbductions[next.edgeAbductions++] as EdgeAbduction);
  } else if (next.herds < q.herds.length) {
    const herd = q.herds[next.herds++] as HerdAssignment;
    for (const node of herd.oppositeSidePaired) c.add('nodes', node);
    for (const node of herd.sameSidePaired) c.add('nodes', node);
  } else if (next.hierarchies < q.hierarchies.length) {
    for (const node of (q.hierarchies[next.hierarchies++] as Hierarchy).levels.keys())
      c.add('nodes', node);
  } else {
    return false;
  }
  return true;
}

/**
 * Go's `collectRuntimeObjectsContext`: every object reachable from the graph that holds
 * mutable layout state, also outside `graph.nodes`. One unit per reference followed.
 */
export function collectRuntimeObjects(
  graph: Graph,
  guard: WorkGuard,
  scope: string
): RuntimeObjects {
  const c = new RuntimeCollector(guard, scope);
  collectRoots(graph, c);
  const next: Record<Kind, number> = {
    nodes: 0,
    edges: 0,
    clusters: 0,
    sequences: 0,
    trees: 0,
    edgeAbductions: 0,
    herds: 0,
    hierarchies: 0,
  };
  while (followNext(c, next));
  return c.objects;
}

function edgeUnits(edges: ReadonlySet<Edge>): number {
  let units = 0;
  for (const edge of edges) units += 1 + edge.points.length;
  return units;
}

/**
 * Go's `chargeRuntimeStateContext`: what `captureRuntimeState` charges, without capturing.
 * Returns the traversal's nodes (Go keeps them for `TracksNode`).
 */
export function chargeRuntimeState(graph: Graph, guard: WorkGuard): Set<Node> {
  const o = collectRuntimeObjects(graph, guard, 'transaction runtime');
  guard.add(
    1 +
      o.nodes.size +
      edgeUnits(o.edges) +
      o.clusters.size +
      o.sequences.size +
      o.trees.size +
      o.edgeAbductions.size +
      o.herds.size +
      o.hierarchies.size
  );
  return o.nodes;
}

function captureEach<K, V>(keys: Iterable<K>, guard: WorkGuard, capture: (key: K) => V): Map<K, V> {
  const out = new Map<K, V>();
  for (const key of keys) {
    guard.step();
    out.set(key, capture(key));
  }
  return out;
}

function captureGroup<T extends Cluster | Sequence>(group: T): GroupSnapshot<T> {
  return {
    value: { ...group },
    nodes: captureArray(group.nodes),
    edgeAbductions: captureArray(group.edgeAbductions),
  };
}

/** Go's `captureRuntimeStateContext`: the topology snapshot, one unit per object captured. */
export function captureRuntimeState(graph: Graph, guard: WorkGuard): TopologySnapshot {
  const o = collectRuntimeObjects(graph, guard, 'transaction runtime');
  guard.step();
  return {
    graph: captureGraph(graph),
    nodes: captureEach(o.nodes, guard, captureNode),
    edges: captureEach(o.edges, guard, (edge) => {
      for (const _ of edge.points) guard.step();
      return captureEdge(edge);
    }),
    clusters: captureEach(o.clusters, guard, captureGroup),
    sequences: captureEach(o.sequences, guard, captureGroup),
    trees: captureEach(o.trees, guard, (tree) => ({
      value: { ...tree },
      children: captureArray(tree.children),
    })),
    edgeAbductions: captureEach(o.edgeAbductions, guard, (abduction) => ({ ...abduction })),
    herds: captureEach(o.herds, guard, (herd) => ({
      value: { ...herd },
      opposite: new Set(herd.oppositeSidePaired),
      same: new Set(herd.sameSidePaired),
    })),
    hierarchies: captureEach(o.hierarchies, guard, (hierarchy) => ({
      value: { ...hierarchy },
      levels: new Map(hierarchy.levels),
    })),
  };
}

/** The topology half of Go's `(*Transaction).Rollback`, in Go's order. */
export function restoreTopology(graph: Graph, s: TopologySnapshot): void {
  restoreGraph(graph, s.graph);
  for (const [cluster, snapshot] of s.clusters) {
    Object.assign(cluster, snapshot.value);
    cluster.nodes = restoreArray(snapshot.nodes);
    cluster.edgeAbductions = restoreArray(snapshot.edgeAbductions);
  }
  for (const [sequence, snapshot] of s.sequences) {
    Object.assign(sequence, snapshot.value);
    sequence.nodes = restoreArray(snapshot.nodes);
    sequence.edgeAbductions = restoreArray(snapshot.edgeAbductions);
  }
  for (const [tree, snapshot] of s.trees) {
    Object.assign(tree, snapshot.value);
    tree.children = restoreArray(snapshot.children);
  }
  for (const [abduction, snapshot] of s.edgeAbductions) Object.assign(abduction, snapshot);
  for (const [herd, snapshot] of s.herds) {
    Object.assign(herd, snapshot.value);
    herd.oppositeSidePaired = restoreSet(snapshot.value.oppositeSidePaired, snapshot.opposite);
    herd.sameSidePaired = restoreSet(snapshot.value.sameSidePaired, snapshot.same);
  }
  for (const [hierarchy, snapshot] of s.hierarchies) {
    Object.assign(hierarchy, snapshot.value);
    hierarchy.levels = restoreMap(snapshot.value.levels, snapshot.levels);
  }
  for (const [edge, snapshot] of s.edges) restoreEdge(edge, snapshot);
  for (const [node, snapshot] of s.nodes) restoreNode(node, snapshot);
}

/**
 * Go's `captureGeometryStateContext`, route part: with `AffectEdgeRoutes`, every edge of the
 * graph and of the recorded nodes, with its route; one unit per edge visit and per point.
 */
export function captureEdgeGeometry(
  graph: Graph,
  recorded: readonly Node[],
  guard: WorkGuard
): Map<Edge, EdgeSnapshot> {
  const edges = new Set<Edge>();
  for (const edge of graph.edges) {
    guard.step();
    edges.add(edge);
  }
  for (const node of recorded) {
    guard.step();
    for (const edge of node.edges) {
      guard.step();
      edges.add(edge);
    }
  }
  return captureEach(edges, guard, (edge) => {
    for (const _ of edge.points) guard.step();
    return captureEdge(edge);
  });
}
