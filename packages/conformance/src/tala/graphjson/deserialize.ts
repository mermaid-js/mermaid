// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/graphjson/codec.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/graphjson/codec.go and direction.go
// (d2 411e9ce52): `Deserialize`, a TALA graph from its graph JSON. Test-only.
//
// Like Go's decoder (`DisallowUnknownFields`), it refuses a key it does not know, so a change
// of the format is noticed. Go's bounds preflight (preflight.go) is not ported: the goldens
// are TALA's own files.

import { newPoint, Orientation } from '@mermaid-js/layout-tala/geo';
import type { Point } from '@mermaid-js/layout-tala/geo';
import { positionFromString } from '@mermaid-js/layout-tala/label';
import {
  addEdgeToNode,
  addNear,
  buildNodeToTree,
  compareEntityIds,
  isActiveCluster,
  isActiveSequence,
  isLoop,
  newEdge,
  newGraph,
  newNode,
  setNodeNumColumns,
  setShape,
} from '@mermaid-js/layout-tala/layoutgraph';
import type {
  Cluster,
  Edge,
  EdgeAbduction,
  EdgeStyle,
  EntityId,
  Graph,
  Label,
  Node,
  Sequence,
  Tree,
} from '@mermaid-js/layout-tala/layoutgraph';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '@mermaid-js/layout-tala/limits';
import { idOfKey } from './json.ts';
import { STYLE_KEYS } from './representation.ts';
import type {
  ById,
  SerializedEdge,
  SerializedEdgeAbduction,
  SerializedGraph,
  SerializedLabel,
  SerializedNode,
  SerializedPoint,
  SerializedTree,
} from './representation.ts';

const GRAPH_KEYS = [
  'nodes',
  'edges',
  'CellSize',
  'isRootHierarchy',
  'containers',
  'hubs',
  'clusters',
  'sequences',
  'clusterVessels',
  'sequenceVessels',
  'trees',
  'hierarchies',
  'directions',
  'crossingCost',
  'turnCost',
  'nonCenterPortCost',
];
const NODE_KEYS = [
  'id',
  'd2id',
  'isInvisible',
  'width',
  'height',
  'topLeft',
  'fixedTopLeft',
  'desiredWidth',
  'desiredHeight',
  'nears',
  'fontSize',
  'shapeType',
  'label',
  'icon',
  'numColumns',
  'is3D',
  'isMultiple',
  'forceHierarchy',
  'stepPaint',
];
const EDGE_KEYS = [
  'id',
  'originalId',
  'd2id',
  'from',
  'isInvisible',
  'to',
  'points',
  'minWidth',
  'minHeight',
  'labelPercentage',
  'label',
  'fromTableColumnIndex',
  'toTableColumnIndex',
  'style',
  'reversedForLayout',
  'keepExplicit',
  'sourceArrowhead',
  'targetArrowhead',
  'sourceArrowheadLabel',
  'targetArrowheadLabel',
];

function checkKeys(value: object, known: readonly string[], what: string): void {
  for (const key of Object.keys(value)) {
    if (!known.includes(key)) throw new Error(`graph JSON: unknown field "${key}" in ${what}`);
  }
}

/** Go's `deserializeDirection`. */
export function deserializeDirection(direction: string): Orientation {
  switch (direction) {
    case 'up':
      return Orientation.Top;
    case 'down':
      return Orientation.Bottom;
    case 'left':
      return Orientation.Left;
    case 'right':
      return Orientation.Right;
    default:
      return Orientation.NONE;
  }
}

const point = (p: SerializedPoint | null | undefined): Point | undefined =>
  p === null || p === undefined ? undefined : newPoint(p.x, p.y);

function label(l: SerializedLabel | undefined, guard: WorkGuard): Label | undefined {
  if (l === undefined) return undefined;
  guard.step();
  return {
    text: l.Text,
    position: positionFromString(l.Position),
    width: l.Width,
    height: l.Height,
    positionFixed: false,
  };
}

/** What the passes of `deserialize` share. */
interface Reading {
  readonly source: SerializedGraph;
  readonly graph: Graph;
  readonly guard: WorkGuard;
  readonly nodesById: Map<EntityId, Node>;
  readonly edgesById: Map<EntityId, Edge>;
}

/** Go's `deserializeNode`. */
function deserializeNode(owner: Graph, s: SerializedNode, guard: WorkGuard): Node {
  checkKeys(s, NODE_KEYS, `node ${s.id}`);
  guard.step();
  for (const _ of s.nears ?? []) guard.step();
  const node = newNode(s.id, s.width, s.height);
  node.d2Id = s.d2id;
  node.topLeft = point(s.topLeft);
  node.fixedTopLeft = point(s.fixedTopLeft);
  node.graph = owner;
  node.fontSize = s.fontSize ?? undefined;
  node.desiredWidth = s.desiredWidth;
  node.desiredHeight = s.desiredHeight;
  setShape(node, s.shapeType);
  setNodeNumColumns(node, s.numColumns ?? 0);
  node.label = label(s.label, guard);
  if (s.icon !== undefined) {
    guard.step();
    node.icon = { position: positionFromString(s.icon.Position), positionFixed: false };
  }
  if (s.stepPaint !== undefined) {
    node.stepPaint = {
      order: s.stepPaint.order,
      zIndex: s.stepPaint.zIndex ?? 0,
      opaque: s.stepPaint.opaque === true,
    };
  }
  node.is3D = s.is3D === true;
  node.isMultiple = s.isMultiple === true;
  node.forceHierarchy = s.forceHierarchy === true;
  node.isInvisible = s.isInvisible === true;
  return node;
}

function style(s: SerializedEdge): EdgeStyle {
  const out: EdgeStyle = {};
  for (const [key, field] of STYLE_KEYS) {
    const scalar = s.style?.[key];
    if (scalar !== undefined) out[field] = scalar.value;
  }
  return out;
}

/** Go's `deserializeEdge`. It does not join the edge to its nodes. */
function deserializeEdge(r: Reading, s: SerializedEdge): Edge {
  checkKeys(s, EDGE_KEYS, `edge ${s.id}`);
  r.guard.step();
  const from = r.nodesById.get(s.from);
  const to = r.nodesById.get(s.to);
  if (from === undefined || to === undefined) {
    const [end, id] = from === undefined ? ['from', s.from] : ['to', s.to];
    throw new Error(
      `error while deserializing: edge ${s.id} has ${end} node ${id} which is missing from g.Nodes`
    );
  }
  const edge = newEdge(from, to);
  edge.id = s.originalId ?? s.id;
  edge.d2Id = s.d2id;
  edge.reversedForLayout = s.reversedForLayout === true;
  edge.keepExplicit = s.keepExplicit === true;
  edge.sourceArrowhead = s.sourceArrowhead;
  edge.targetArrowhead = s.targetArrowhead;
  edge.sourceArrowheadLabel = label(s.sourceArrowheadLabel, r.guard);
  edge.targetArrowheadLabel = label(s.targetArrowheadLabel, r.guard);
  // TALA's own input files leave these three out for an edge without a label.
  edge.minWidth = s.minWidth ?? 0;
  edge.minHeight = s.minHeight ?? 0;
  edge.labelPercentage = s.labelPercentage ?? 0;
  edge.fromTableColumnIndex = s.fromTableColumnIndex;
  edge.toTableColumnIndex = s.toTableColumnIndex;
  for (const p of s.points ?? []) {
    r.guard.step();
    edge.points.push(newPoint(p.x, p.y));
  }
  edge.label = label(s.label, r.guard);
  edge.isInvisible = s.isInvisible === true;
  edge.style = style(s);
  return edge;
}

/** The ids of a JSON object keyed by id, in ascending order (Go's `xsort.Ordered`). */
function orderedIds(map: ById<unknown> | null | undefined, guard: WorkGuard): EntityId[] {
  const ids = Object.keys(map ?? {}).map((key) => {
    guard.step();
    return idOfKey(key);
  });
  return ids.sort(compareEntityIds);
}

const at = <T>(map: ById<T> | null | undefined, id: EntityId): T | undefined =>
  map?.[id.toString()];

function members(r: Reading, ids: readonly EntityId[], what: string): Node[] {
  return ids.map((id) => {
    r.guard.step();
    const node = r.nodesById.get(id);
    if (node === undefined) {
      throw new Error(
        `error while deserializing: ${what} has node ${id} which is missing from g.Nodes`
      );
    }
    return node;
  });
}

/** A node named by id where 0 means none. */
function optional(r: Reading, id: EntityId, what: string): Node | undefined {
  const node = r.nodesById.get(id);
  if (id !== 0 && node === undefined)
    throw new Error(`error while deserializing: missing ${what} ${id}`);
  return node;
}

function readNodesAndEdges(r: Reading): Node[] {
  const nodes: Node[] = [];
  for (const s of r.source.nodes) {
    r.guard.step();
    if (r.nodesById.has(s.id)) {
      throw new Error(`error while deserializing: duplicate node ID ${s.id}`);
    }
    const node = deserializeNode(r.graph, s, r.guard);
    r.nodesById.set(s.id, node);
    nodes.push(node);
  }
  for (const s of r.source.edges) {
    r.guard.step();
    if (r.edgesById.has(s.id)) {
      throw new Error(`error while deserializing: duplicate edge ID ${s.id}`);
    }
    const edge = deserializeEdge(r, s);
    addEdgeToNode(edge.from, edge);
    if (!isLoop(edge)) addEdgeToNode(edge.to, edge);
    r.edgesById.set(s.id, edge);
    r.graph.edges.push(edge);
  }
  return nodes;
}

function readContainers(r: Reading): void {
  for (const id of orderedIds(r.source.containers, r.guard)) {
    r.guard.step();
    const container = optional(r, id, 'container node');
    const children = members(r, at(r.source.containers, id) ?? [], `container ${id}`);
    for (const child of children) child.container = container;
    r.graph.containers.set(container, children);
    if (container !== undefined) container.isContainer = true;
  }
}

/** The vessel of a cluster or sequence: a node of the graph, or its own record. */
function vesselOf(r: Reading, id: EntityId, records: ById<SerializedNode> | undefined): Node {
  const known = r.nodesById.get(id);
  if (known !== undefined) return known;
  const record = at(records, id);
  if (record === undefined) {
    throw new Error(`error while deserializing: ${id} has no node or serialized vessel`);
  }
  if (record.id !== id) {
    throw new Error(
      `error while deserializing: vessel key ${id} does not match node ID ${record.id}`
    );
  }
  const vessel = deserializeNode(r.graph, record, r.guard);
  vessel.graph = undefined;
  r.nodesById.set(id, vessel);
  return vessel;
}

function readClusters(r: Reading): void {
  for (const id of orderedIds(r.source.clusters, r.guard)) {
    r.guard.step();
    const vessel = vesselOf(r, id, r.source.clusterVessels);
    vessel.isClusterVessel = true;
    const s = at(r.source.clusters, id);
    if (s === undefined) continue;
    const cluster: Cluster = {
      vessel,
      nodes: members(r, s.Nodes, `cluster ${id}`),
      arrangement: s.Arrangement,
      desiredArrangement: s.DesiredArrangement,
      graph: r.graph,
      edgeAbductions: [],
      padding: s.Padding,
      fixedSize: s.FixedSize,
      container: optional(r, s.Container, `container of cluster ${id}`),
    };
    r.graph.clusters.set(vessel, cluster);
    for (const node of cluster.nodes) {
      r.guard.step();
      node.cluster = cluster;
    }
  }
}

function readSequences(r: Reading): void {
  for (const id of orderedIds(r.source.sequences, r.guard)) {
    r.guard.step();
    const vessel = vesselOf(r, id, r.source.sequenceVessels);
    const s = at(r.source.sequences, id);
    if (s === undefined) continue;
    if (s.Nodes.length < 2) {
      throw new Error(
        `error while deserializing: sequence ${id} has ${s.Nodes.length} steps; want at least 2`
      );
    }
    const sequence: Sequence = {
      vessel,
      nodes: members(r, s.Nodes, `sequence ${id}`),
      graph: r.graph,
      edgeAbductions: [],
      container: optional(r, s.Container, `container of sequence ${id}`),
    };
    r.graph.sequences.set(vessel, sequence);
    for (const node of sequence.nodes) {
      r.guard.step();
      node.sequence = sequence;
    }
  }
}

function readHubs(r: Reading): void {
  for (const id of orderedIds(r.source.hubs, r.guard)) {
    r.guard.step();
    const hub = r.nodesById.get(id);
    if (hub === undefined) {
      throw new Error(`error while deserializing: hub ${id} is missing from g.Nodes`);
    }
    r.graph.hubs.set(hub, members(r, at(r.source.hubs, id) ?? [], `hub ${id}`));
  }
}

function abductions(
  r: Reading,
  list: readonly SerializedEdgeAbduction[] | null,
  what: string
): EdgeAbduction[] {
  return (list ?? []).map((s) => {
    r.guard.step();
    const edge = r.edgesById.get(s.Edge);
    if (edge === undefined)
      throw new Error(`couldn't find edge abduction edge ${s.Edge} for ${what}`);
    return {
      edge,
      originallyFrom: optional(r, s.OriginallyFromNode, `abduction OriginallyFrom for ${what}`),
      originallyTo: optional(r, s.OriginallyToNode, `abduction OriginallyTo for ${what}`),
      currentFrom: optional(r, s.CurrentFromNode, `abduction CurrentFrom for ${what}`),
      currentTo: optional(r, s.CurrentToNode, `abduction CurrentTo for ${what}`),
    };
  });
}

function readAbductions(r: Reading): void {
  for (const [vessel, cluster] of r.graph.clusters) {
    r.guard.step();
    const s = at(r.source.clusters, vessel.id);
    cluster.edgeAbductions = abductions(r, s?.EdgeAbductions ?? [], `cluster ${vessel.id}`);
  }
  for (const [vessel, sequence] of r.graph.sequences) {
    r.guard.step();
    const s = at(r.source.sequences, vessel.id);
    sequence.edgeAbductions = abductions(r, s?.EdgeAbductions ?? [], `sequence ${vessel.id}`);
  }
}

/** Go's `deserializeTreeNode` and `deserializeTree`. */
function readTree(r: Reading, s: SerializedTree, parent: Tree | undefined): Tree {
  r.guard.step();
  let node = r.nodesById.get(s.Node.id);
  if (node === undefined) {
    node = deserializeNode(r.graph, s.Node, r.guard);
    for (const near of members(r, s.Node.nears ?? [], `tree node ${s.Node.id} as a near,`)) {
      addNear(node, near);
    }
    r.nodesById.set(node.id, node);
  }
  let sentinelEdge = r.edgesById.get(s.SentinelEdge.id);
  if (sentinelEdge === undefined) {
    sentinelEdge = deserializeEdge(r, s.SentinelEdge);
    r.edgesById.set(s.SentinelEdge.id, sentinelEdge);
  }
  const tree: Tree = {
    node,
    parent,
    children: [],
    sentinelEdge,
    orientation: s.Orientation as Orientation,
  };
  for (const child of s.Children ?? []) tree.children.push(readTree(r, child, tree));
  return tree;
}

function readTrees(r: Reading): void {
  for (const [key, roots] of Object.entries(r.source.trees ?? {})) {
    r.guard.step();
    const sentinel = optional(r, idOfKey(key), 'tree root sentinel');
    const trees = roots.map((root) => readTree(r, root, undefined));
    if (trees.length > 0) r.graph.trees.set(sentinel, trees);
  }
}

function readNears(r: Reading): void {
  for (const s of r.source.nodes) {
    r.guard.step();
    const node = r.nodesById.get(s.id);
    for (const near of members(r, s.nears ?? [], `node ${s.id} as a near,`)) addNear(node, near);
  }
}

function readHierarchies(r: Reading): void {
  for (const s of r.source.hierarchies ?? []) {
    r.guard.step();
    const hierarchy = { levels: new Map<Node, number>(), levelCount: 0 };
    for (const [key, level] of Object.entries(s.Levels)) {
      r.guard.step();
      const node = r.nodesById.get(idOfKey(key));
      if (node === undefined) {
        throw new Error(`error while deserializing: hierarchy references missing node ${key}`);
      }
      hierarchy.levels.set(node, level);
      node.hierarchy = hierarchy;
    }
  }
}

function readDirections(r: Reading): void {
  for (const [key, direction] of Object.entries(r.source.directions ?? {})) {
    r.guard.step();
    const container = optional(r, idOfKey(key), 'direction container');
    r.graph.directions.set(container, deserializeDirection(direction));
  }
}

/** Go's `graphjson.Deserialize`: the graph that `source` describes. */
export function deserialize(source: SerializedGraph): Graph {
  checkKeys(source, GRAPH_KEYS, 'the graph');
  const r: Reading = {
    source,
    graph: newGraph(),
    guard: new WorkGuard('DeserializeGraph', MAX_ENGINE_WORK_UNITS),
    nodesById: new Map(),
    edgesById: new Map(),
  };
  const nodes = readNodesAndEdges(r);
  readContainers(r);
  readClusters(r);
  readSequences(r);
  readHubs(r);
  readAbductions(r);
  readTrees(r);
  readNears(r);
  readHierarchies(r);
  readDirections(r);
  // A member of an active cluster or sequence is in the graph through its vessel only.
  r.graph.nodes = nodes.filter((node) => {
    r.guard.step();
    return !isActiveCluster(node.cluster) && !isActiveSequence(node.sequence);
  });
  r.graph.nodeToTree = buildNodeToTree(r.graph.trees, r.guard);
  r.graph.cellSize = source.CellSize ?? 0;
  r.graph.isRootHierarchy = source.isRootHierarchy === true;
  r.graph.crossingCost = source.crossingCost ?? 0;
  r.graph.turnCost = source.turnCost ?? 0;
  r.graph.nonCenterPortCost = source.nonCenterPortCost ?? 0;
  return r.graph;
}
