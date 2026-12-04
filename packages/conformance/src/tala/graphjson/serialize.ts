// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/graphjson/codec.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/graphjson/codec.go and direction.go
// (d2 411e9ce52): `Serialize`, the graph as TALA's graph JSON. Test-only.
//
// The result is a plain object with Go's keys, and without the keys Go leaves out
// (`omitempty`), so it can be compared with a parsed golden and written for the oracle.
// Go's preflight (`ValidateForSerialization`) is not ported; see the layoutgraph clone.

import { Orientation } from '@mermaid-js/layout-tala/geo';
import { positionString } from '@mermaid-js/layout-tala/label';
import {
  clusterOrder,
  compareEntityIds,
  containerRdfsOrder,
  hubOrder,
  nodeEntityId,
  orderedNears,
  sequenceOrder,
  shapeType,
  treeOrder,
} from '@mermaid-js/layout-tala/layoutgraph';
import type { Point } from '@mermaid-js/layout-tala/geo';
import type {
  Cluster,
  Edge,
  EdgeAbduction,
  EntityId,
  Graph,
  Hierarchy,
  Label,
  Node,
  Sequence,
  Tree,
} from '@mermaid-js/layout-tala/layoutgraph';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '@mermaid-js/layout-tala/limits';
import { STYLE_KEYS } from './representation.ts';
import type {
  ById,
  SerializedCluster,
  SerializedEdge,
  SerializedEdgeAbduction,
  SerializedGraph,
  SerializedHierarchy,
  SerializedLabel,
  SerializedNode,
  SerializedPoint,
  SerializedSequence,
  SerializedStyle,
  SerializedTree,
} from './representation.ts';

const DIRECTION_NAMES = new Map<Orientation, string>([
  [Orientation.Top, 'up'],
  [Orientation.Bottom, 'down'],
  [Orientation.Left, 'left'],
  [Orientation.Right, 'right'],
]);

/** Go's `serializeDirection`: the empty string for anything but the four sides. */
export function serializeDirection(direction: Orientation): string {
  return DIRECTION_NAMES.get(direction) ?? '';
}

/**
 * Go's `edgeSerializationIDs`: an edge whose id is unset (0) gets a negative reference id, so
 * that trees and abductions can name it. The ids are given in the order the JSON lists edges.
 */
class EdgeIds {
  private readonly byEdge = new Map<Edge, EntityId>();
  private readonly used = new Set<EntityId>();
  private next = -1;

  constructor(graph: Graph, guard: WorkGuard) {
    for (const edge of everyEdge(graph)) {
      guard.step();
      if (edge.id !== 0) this.used.add(edge.id);
    }
    for (const edge of referencedEdges(graph)) {
      guard.step();
      this.reference(edge);
    }
  }

  reference(edge: Edge): EntityId {
    const known = this.byEdge.get(edge);
    if (known !== undefined) return known;
    if (edge.id !== 0) {
      this.byEdge.set(edge, edge.id);
      return edge.id;
    }
    for (;;) {
      const candidate = this.next;
      this.next -= 1;
      if (this.used.has(candidate)) continue;
      this.used.add(candidate);
      this.byEdge.set(edge, candidate);
      return candidate;
    }
  }
}

function* treeWalk(roots: readonly Tree[]): Generator<Tree> {
  const stack = [...roots].reverse();
  for (let tree = stack.pop(); tree !== undefined; tree = stack.pop()) {
    yield tree;
    for (let i = tree.children.length - 1; i >= 0; i--) stack.push(tree.children[i] as Tree);
  }
}

/** The clusters, then the sequences, each in the order of its vessel's id. */
function groupsInOrder(graph: Graph): (Cluster | Sequence)[] {
  const clusters = clusterOrder(graph).map((vessel) => graph.clusters.get(vessel));
  const sequences = sequenceOrder(graph).map((vessel) => graph.sequences.get(vessel));
  return [...clusters, ...sequences].filter((group) => group !== undefined);
}

/** Every tree of the graph, from each sentinel in id order. */
function* treesInOrder(graph: Graph): Generator<Tree> {
  for (const sentinel of treeOrder(graph)) yield* treeWalk(graph.trees.get(sentinel) ?? []);
}

/** Every node the graph holds or names: its own, and those of containers, groups and trees. */
function everyNode(graph: Graph): Set<Node> {
  const nodes = new Set<Node>(graph.nodes);
  for (const [container, children] of graph.containers) {
    if (container !== undefined) nodes.add(container);
    for (const child of children) nodes.add(child);
  }
  for (const group of groupsInOrder(graph)) {
    nodes.add(group.vessel);
    for (const node of group.nodes) nodes.add(node);
  }
  for (const tree of treesInOrder(graph)) nodes.add(tree.node);
  return nodes;
}

/** The edges in the order Go gives unset ids their references. */
function* referencedEdges(graph: Graph): Generator<Edge> {
  yield* graph.edges;
  for (const group of groupsInOrder(graph)) {
    for (const abduction of group.edgeAbductions) yield abduction.edge;
  }
  for (const tree of treesInOrder(graph)) {
    if (tree.sentinelEdge !== undefined) yield tree.sentinelEdge;
  }
}

/** Every edge an id could be taken by: the referenced ones, and those each node lists. */
function* everyEdge(graph: Graph): Generator<Edge> {
  yield* referencedEdges(graph);
  for (const node of everyNode(graph)) yield* node.edges;
}

function serializeLabel(label: Label): SerializedLabel {
  return {
    Text: label.text,
    Position: positionString(label.position),
    Width: label.width,
    Height: label.height,
  };
}

/** A copy of `record` without the keys whose value is `undefined`: Go's `omitempty`. */
function omitEmpty<T extends object>(record: T): T {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined)) as T;
}

/** `value` unless it is Go's zero value, which `omitempty` leaves out. */
const unlessZero = <T extends boolean | number>(value: T): T | undefined =>
  value === false || value === 0 ? undefined : value;

const pointOf = (point: Point | undefined): SerializedPoint | undefined =>
  point === undefined ? undefined : { x: point.x, y: point.y };

/** Go's `serializeNode`, with the keys in the order of Go's struct. */
function serializeNode(node: Node, guard: WorkGuard): SerializedNode {
  const nears = orderedNears(node).map((near) => {
    guard.step();
    return near.id;
  });
  const paint = node.stepPaint;
  return omitEmpty<SerializedNode>({
    id: node.id,
    d2id: node.d2Id,
    isInvisible: unlessZero(node.isInvisible),
    width: node.width,
    height: node.height,
    topLeft: pointOf(node.topLeft) ?? null,
    fixedTopLeft: pointOf(node.fixedTopLeft),
    desiredWidth: node.desiredWidth,
    desiredHeight: node.desiredHeight,
    nears: nears.length > 0 ? nears : undefined,
    fontSize: node.fontSize,
    shapeType: shapeType(node),
    label: node.label && serializeLabel(node.label),
    icon: node.icon && { Position: positionString(node.icon.position) },
    numColumns: unlessZero(node.shape.numColumns),
    is3D: unlessZero(node.is3D),
    isMultiple: unlessZero(node.isMultiple),
    forceHierarchy: unlessZero(node.forceHierarchy),
    stepPaint:
      paint &&
      omitEmpty({
        order: paint.order,
        zIndex: unlessZero(paint.zIndex),
        opaque: unlessZero(paint.opaque),
      }),
  });
}

function serializeStyle(edge: Edge): SerializedStyle {
  const style: SerializedStyle = {};
  for (const [key, field] of STYLE_KEYS) {
    const value = edge.style[field];
    if (value !== undefined) style[key] = { value };
  }
  return style;
}

/** Go's `serializeEdge`. */
function serializeEdge(edge: Edge, ids: EdgeIds, guard: WorkGuard): SerializedEdge {
  const points = edge.points.map((point) => {
    guard.step();
    return { x: point.x, y: point.y };
  });
  const id = ids.reference(edge);
  return omitEmpty<SerializedEdge>({
    id,
    originalId: id === edge.id ? undefined : edge.id,
    d2id: edge.d2Id,
    from: nodeEntityId(edge.from),
    isInvisible: unlessZero(edge.isInvisible),
    to: nodeEntityId(edge.to),
    points,
    minWidth: edge.minWidth,
    minHeight: edge.minHeight,
    labelPercentage: edge.labelPercentage,
    label: edge.label && serializeLabel(edge.label),
    fromTableColumnIndex: edge.fromTableColumnIndex,
    toTableColumnIndex: edge.toTableColumnIndex,
    style: serializeStyle(edge),
    reversedForLayout: unlessZero(edge.reversedForLayout),
    keepExplicit: unlessZero(edge.keepExplicit),
    sourceArrowhead: edge.sourceArrowhead,
    targetArrowhead: edge.targetArrowhead,
    sourceArrowheadLabel: edge.sourceArrowheadLabel && serializeLabel(edge.sourceArrowheadLabel),
    targetArrowheadLabel: edge.targetArrowheadLabel && serializeLabel(edge.targetArrowheadLabel),
  });
}

/** Go's `serializeTree`. */
function serializeTree(tree: Tree, ids: EdgeIds, guard: WorkGuard): SerializedTree {
  const children = tree.children.map((child) => {
    guard.step();
    return serializeTree(child, ids, guard);
  });
  if (tree.sentinelEdge === undefined) {
    throw new Error('cannot serialize a tree with a nil sentinel edge');
  }
  return {
    Node: serializeNode(tree.node, guard),
    Children: children,
    SentinelEdge: serializeEdge(tree.sentinelEdge, ids, guard),
    Orientation: tree.orientation,
  };
}

/** What the passes of `serialize` share. */
interface Writing {
  readonly graph: Graph;
  readonly guard: WorkGuard;
  readonly ids: EdgeIds;
  /** The nodes the JSON holds a record of, or names as a vessel. */
  readonly listed: Set<Node>;
}

const key = (node: Node | undefined): string => nodeEntityId(node).toString();

/** A JSON object's entries in the order Go writes a map: by key, as text. */
function byKey<T>(entries: [string, T][]): ById<T> {
  return Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : Number(a > b))));
}

/** The node records: the graph's nodes, then the members of clusters and sequences not among them. */
function serializeNodes(w: Writing): SerializedNode[] {
  const nodes: SerializedNode[] = [];
  const add = (node: Node): void => {
    nodes.push(serializeNode(node, w.guard));
    w.listed.add(node);
  };
  for (const node of w.graph.nodes) {
    w.guard.step();
    add(node);
  }
  for (const group of groupsInOrder(w.graph)) {
    w.guard.step();
    w.listed.add(group.vessel);
    for (const node of group.nodes) {
      w.guard.step();
      if (!w.listed.has(node)) add(node);
    }
  }
  return nodes;
}

function memberIds(w: Writing, members: readonly Node[], what: string): EntityId[] {
  return members.map((node) => {
    w.guard.step();
    if (!w.listed.has(node)) {
      throw new Error(
        `error while serializing: node ${node.id} is missing from g.Nodes but is ${what}`
      );
    }
    return node.id;
  });
}

function serializeContainers(w: Writing): ById<EntityId[]> {
  if (w.graph.containers.size === 0) return {};
  const order: (Node | undefined)[] = containerRdfsOrder(w.graph, undefined, w.guard);
  if (w.graph.containers.size !== order.length + 1) {
    throw new Error(
      `g.Containers length (${w.graph.containers.size}) does not match rdfs ordered container length (${order.length + 1})`
    );
  }
  order.push(undefined);
  return byKey(
    order.map((container): [string, EntityId[]] => {
      w.guard.step();
      const children = w.graph.containers.get(container) ?? [];
      return [
        key(container),
        memberIds(w, children, `a child of ${key(container)} in g.Containers`),
      ];
    })
  );
}

function serializeAbductions(
  w: Writing,
  abductions: readonly EdgeAbduction[]
): SerializedEdgeAbduction[] {
  return abductions.map((abduction) => {
    w.guard.step();
    return {
      Edge: w.ids.reference(abduction.edge),
      OriginallyFromNode: nodeEntityId(abduction.originallyFrom),
      OriginallyToNode: nodeEntityId(abduction.originallyTo),
      CurrentFromNode: nodeEntityId(abduction.currentFrom),
      CurrentToNode: nodeEntityId(abduction.currentTo),
    };
  });
}

function serializeClusters(w: Writing): {
  clusters: ById<SerializedCluster>;
  vessels: ById<SerializedNode>;
} {
  const clusters: [string, SerializedCluster][] = [];
  const vessels: [string, SerializedNode][] = [];
  for (const vessel of clusterOrder(w.graph)) {
    const cluster = w.graph.clusters.get(vessel);
    if (cluster === undefined) continue;
    w.guard.step();
    clusters.push([
      key(vessel),
      {
        Nodes: memberIds(w, cluster.nodes, `in cluster ${key(vessel)} in g.Clusters`),
        Arrangement: cluster.arrangement,
        DesiredArrangement: cluster.desiredArrangement,
        EdgeAbductions: serializeAbductions(w, cluster.edgeAbductions),
        Container: nodeEntityId(cluster.container),
        FixedSize: cluster.fixedSize,
        Padding: cluster.padding,
      },
    ]);
    vessels.push([key(vessel), serializeNode(vessel, w.guard)]);
  }
  return { clusters: byKey(clusters), vessels: byKey(vessels) };
}

function serializeSequences(w: Writing): {
  sequences: ById<SerializedSequence>;
  vessels: ById<SerializedNode>;
} {
  const sequences: [string, SerializedSequence][] = [];
  const vessels: [string, SerializedNode][] = [];
  for (const vessel of sequenceOrder(w.graph)) {
    const sequence = w.graph.sequences.get(vessel);
    if (sequence === undefined) continue;
    w.guard.step();
    sequences.push([
      key(vessel),
      {
        Nodes: memberIds(w, sequence.nodes, `in sequence ${key(vessel)} in g.Sequences`),
        EdgeAbductions: serializeAbductions(w, sequence.edgeAbductions),
        Container: nodeEntityId(sequence.container),
      },
    ]);
    vessels.push([key(vessel), serializeNode(vessel, w.guard)]);
  }
  return { sequences: byKey(sequences), vessels: byKey(vessels) };
}

function serializeHubs(w: Writing): ById<EntityId[]> {
  return byKey(
    hubOrder(w.graph).map((hub): [string, EntityId[]] => {
      w.guard.step();
      const spokes = w.graph.hubs.get(hub) ?? [];
      return [key(hub), memberIds(w, spokes, `a spoke of ${key(hub)} in g.Hubs`)];
    })
  );
}

function serializeTrees(w: Writing): ById<SerializedTree[]> {
  const trees: [string, SerializedTree[]][] = [];
  for (const sentinel of treeOrder(w.graph)) {
    const roots = (w.graph.trees.get(sentinel) ?? []).map((root) => {
      w.guard.step();
      return serializeTree(root, w.ids, w.guard);
    });
    if (roots.length > 0) trees.push([key(sentinel), roots]);
  }
  return byKey(trees);
}

/** One record for each hierarchy, in the order its first member appears in the graph's nodes. */
function serializeHierarchies(w: Writing): SerializedHierarchy[] {
  const seen = new Set<Hierarchy>();
  const hierarchies: SerializedHierarchy[] = [];
  for (const node of w.graph.nodes) {
    w.guard.step();
    if (node.hierarchy === undefined || seen.has(node.hierarchy)) continue;
    seen.add(node.hierarchy);
    const levels = [...node.hierarchy.levels].sort(([a], [b]) => compareEntityIds(a.id, b.id));
    hierarchies.push({
      Levels: byKey(
        levels.map(([member, level]): [string, number] => {
          w.guard.step();
          return [key(member), level];
        })
      ),
    });
  }
  return hierarchies;
}

const some = <T extends object>(value: T): T | undefined =>
  Object.keys(value).length > 0 ? value : undefined;

/** Go's `graphjson.Serialize`. */
export function serialize(graph: Graph): SerializedGraph {
  const guard = new WorkGuard('SerializeGraph', MAX_ENGINE_WORK_UNITS);
  const w: Writing = { graph, guard, ids: new EdgeIds(graph, guard), listed: new Set() };
  const nodes = serializeNodes(w);
  const edges = graph.edges.map((edge) => serializeEdge(edge, w.ids, guard));
  const containers = serializeContainers(w);
  const { clusters, vessels: clusterVessels } = serializeClusters(w);
  const { sequences, vessels: sequenceVessels } = serializeSequences(w);
  const hubs = some(serializeHubs(w));
  const trees = some(serializeTrees(w));
  const hierarchies = serializeHierarchies(w);
  const directions = some(
    byKey(
      [...graph.directions].map(([container, dir]): [string, string] => {
        guard.step();
        return [key(container), serializeDirection(dir)];
      })
    )
  );
  return {
    nodes,
    edges,
    CellSize: graph.cellSize,
    ...(graph.isRootHierarchy && { isRootHierarchy: true }),
    containers,
    ...(hubs && { hubs }),
    ...(some(clusters) && { clusters }),
    ...(some(sequences) && { sequences }),
    ...(some(clusterVessels) && { clusterVessels }),
    ...(some(sequenceVessels) && { sequenceVessels }),
    ...(trees && { trees }),
    ...(hierarchies.length > 0 && { hierarchies }),
    ...(directions && { directions }),
    crossingCost: graph.crossingCost,
    turnCost: graph.turnCost,
    nonCenterPortCost: graph.nonCenterPortCost,
  };
}
