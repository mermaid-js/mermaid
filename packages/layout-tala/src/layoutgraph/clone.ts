// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/clone.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/clone.go (d2 411e9ce52).
//
// Go's `Clone` first runs `validateEngineGraph` (topology_preflight.go), the bounded check of
// a graph that came from outside; so does the port (#1479).

import { Orientation } from '../geo/orientation.ts';
import { copyPoint } from '../geo/point.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import type { RenderWorkBudget } from '../limits/work.ts';
import { isActiveCluster } from './cluster.ts';
import type { Cluster, EdgeAbduction } from './cluster.ts';
import { copyEdgeStyle } from './edge-style.ts';
import { isLoop, newEdge } from './edge.ts';
import type { Edge } from './edge.ts';
import {
  clusterOrder,
  containerRdfsOrder,
  hubOrder,
  newGraph,
  sequenceOrder,
  treeOrder,
} from './graph.ts';
import type { Graph } from './graph.ts';
import type { EntityId } from './id.ts';
import { copyIcon, copyLabel } from './label.ts';
import {
  addEdgeToNode,
  addNear,
  newNode,
  orderedNears,
  setNodeNumColumns,
  setShape,
  shapeType,
} from './node.ts';
import type { Node } from './node.ts';
import { isActiveSequence } from './sequence.ts';
import type { Sequence } from './sequence.ts';
import { validateEngineGraph } from './topology-preflight.ts';
import type { Tree } from './tree.ts';

/** Go's `graphCloneState`. */
interface CloneState {
  readonly source: Graph;
  readonly clone: Graph;
  readonly guard: WorkGuard;
  readonly nodesById: Map<EntityId, Node>;
  readonly nodeRecordsById: Map<EntityId, Node>;
  /**
   * Cluster and sequence members join the top-level node records; grouping vessels do not.
   * Trees may reuse only the former.
   */
  readonly topLevelNodeIds: Set<EntityId>;
  readonly nodesBySource: Map<Node, Node>;
  readonly nodeRecords: Node[];
  readonly treeNodeRecords: Node[];
  readonly edgesBySource: Map<Edge, Edge>;
  readonly edgesById: Map<EntityId, Edge>;
  readonly clustersBySource: Map<Cluster, Cluster>;
  readonly sequencesBySource: Map<Sequence, Sequence>;
}

/**
 * Go's `layoutgraph.Clone`: an independent copy of the graph for one layout attempt, made
 * directly, never through a serialized form. It copies the stable state. Derived caches, herd
 * assignments, long-distance requirements and fixed-label marks are reset. Every node, cluster
 * and sequence of the copy belongs to the copy; vessels that are not active stay detached.
 */
export function clone(
  source: Graph,
  renderBudget: RenderWorkBudget | undefined = source.renderBudget
): Graph {
  validateEngineGraph('CloneGraph', source, renderBudget);
  const cloned = newGraph();
  if (renderBudget !== undefined) cloned.renderBudget = renderBudget;
  const state: CloneState = {
    source,
    clone: cloned,
    guard: new WorkGuard('CloneGraph', MAX_ENGINE_WORK_UNITS, renderBudget),
    nodesById: new Map(),
    nodeRecordsById: new Map(),
    topLevelNodeIds: new Set(),
    nodesBySource: new Map(),
    nodeRecords: [],
    treeNodeRecords: [],
    edgesBySource: new Map(),
    edgesById: new Map(),
    clustersBySource: new Map(),
    sequencesBySource: new Map(),
  };
  copyNodeRecords(state);
  copyEdges(state);
  copyContainers(state);
  copyClusters(state);
  copySequences(state);
  copyHubs(state);
  copyAbductions(state);
  copyTrees(state);
  copyNears(state);
  copyHierarchies(state);
  copyDirections(state);
  finish(state);
  return state.clone;
}

function copyNodeRecords(state: CloneState): void {
  const listed = new Set<Node>();
  for (const node of state.source.nodes) {
    addNodeRecord(state, node);
    listed.add(node);
  }
  const groups: [Node, readonly Node[]][] = [
    ...clusterOrder(state.source).map((vessel): [Node, readonly Node[]] => [
      vessel,
      state.source.clusters.get(vessel)?.nodes ?? [],
    ]),
    ...sequenceOrder(state.source).map((vessel): [Node, readonly Node[]] => [
      vessel,
      state.source.sequences.get(vessel)?.nodes ?? [],
    ]),
  ];
  for (const [vessel, members] of groups) {
    listed.add(vessel);
    for (const node of members) {
      if (listed.has(node)) continue;
      addNodeRecord(state, node);
      listed.add(node);
    }
  }
}

function finish(state: CloneState): void {
  const filtered: Node[] = [];
  for (const sourceNode of state.nodeRecords) {
    state.guard.step();
    const node = state.nodesBySource.get(sourceNode) as Node;
    if (isActiveCluster(node.cluster) || isActiveSequence(node.sequence)) continue;
    filtered.push(node);
  }
  state.clone.nodes = filtered;
  state.clone.cellSize = state.source.cellSize;
  state.clone.isRootHierarchy = state.source.isRootHierarchy;
  state.clone.crossingCost = state.source.crossingCost;
  state.clone.turnCost = state.source.turnCost;
  state.clone.nonCenterPortCost = state.source.nonCenterPortCost;
}

function addNodeRecord(state: CloneState, source: Node): Node {
  state.guard.step();
  if (source.id === 0) throw new Error('cannot clone reserved node ID 0');
  if (state.nodesById.has(source.id)) {
    throw new Error(`cannot clone duplicate node ID ${source.id}`);
  }
  const cloned = copyNodeRecord(source, state.clone);
  state.nodesById.set(source.id, cloned);
  state.nodeRecordsById.set(source.id, source);
  state.topLevelNodeIds.add(source.id);
  state.nodesBySource.set(source, cloned);
  state.nodeRecords.push(source);
  return cloned;
}

/**
 * Go's `copyAuxiliaryNodeRecord`: copies a node record held by another record, such as a
 * grouping vessel or a tree node. Two distinct records with one id cannot be merged.
 */
function copyAuxiliaryNodeRecord(
  state: CloneState,
  source: Node,
  relation: string
): { node: Node; copied: boolean } {
  if (source.id === 0) throw new Error(`cannot clone ${relation}: reserved node ID 0`);
  const declared = state.nodeRecordsById.get(source.id);
  if (declared !== undefined) {
    if (declared !== source) {
      throw new Error(`cannot clone ${relation}: distinct node record reuses ID ${source.id}`);
    }
    return { node: state.nodesById.get(source.id) as Node, copied: false };
  }
  const cloned = copyNodeRecord(source, state.clone);
  state.nodesById.set(source.id, cloned);
  state.nodeRecordsById.set(source.id, source);
  state.nodesBySource.set(source, cloned);
  return { node: cloned, copied: true };
}

function resolveNode(
  state: CloneState,
  source: Node | undefined,
  relation: string
): Node | undefined {
  if (source === undefined) return undefined;
  state.guard.step();
  const cloned = state.nodesById.get(source.id);
  if (cloned === undefined) {
    throw new Error(`cannot clone ${relation}: node ${source.id} is not included in the graph`);
  }
  state.nodesBySource.set(source, cloned);
  return cloned;
}

function requireNode(state: CloneState, source: Node, relation: string): Node {
  return resolveNode(state, source, relation) as Node;
}

function copyEdges(state: CloneState): void {
  for (const edge of state.source.edges) {
    state.guard.step();
    if (state.edgesBySource.has(edge)) {
      throw new Error(`cannot clone duplicate edge record ${edge.id}`);
    }
    if (edge.id !== 0 && state.edgesById.has(edge.id)) {
      throw new Error(`cannot clone duplicate edge ID ${edge.id}`);
    }
    const cloned = copyEdge(state, edge);
    state.edgesBySource.set(edge, cloned);
    if (edge.id !== 0) state.edgesById.set(edge.id, cloned);
    addEdgeToNode(cloned.from, cloned);
    if (!isLoop(cloned)) addEdgeToNode(cloned.to, cloned);
    state.clone.edges.push(cloned);
  }
}

function copyEdge(state: CloneState, source: Edge): Edge {
  const from = requireNode(state, source.from, 'edge source');
  const to = requireNode(state, source.to, 'edge target');
  const cloned = newEdge(from, to);
  cloned.id = source.id;
  cloned.d2Id = source.d2Id;
  cloned.reversedForLayout = source.reversedForLayout;
  cloned.keepExplicit = source.keepExplicit;
  cloned.sourceArrowhead = source.sourceArrowhead;
  cloned.targetArrowhead = source.targetArrowhead;
  cloned.sourceArrowheadLabel = copyLabel(source.sourceArrowheadLabel);
  cloned.targetArrowheadLabel = copyLabel(source.targetArrowheadLabel);
  cloned.minWidth = source.minWidth;
  cloned.minHeight = source.minHeight;
  cloned.label = copyLabel(source.label);
  cloned.labelPercentage = source.labelPercentage;
  cloned.fromTableColumnIndex = source.fromTableColumnIndex;
  cloned.toTableColumnIndex = source.toTableColumnIndex;
  cloned.isInvisible = source.isInvisible;
  cloned.style = copyEdgeStyle(source.style);
  for (const point of source.points) {
    state.guard.step();
    cloned.points.push(copyPoint(point));
  }
  return cloned;
}

function copyContainers(state: CloneState): void {
  const { source } = state;
  if (source.containers.size === 0) return;
  const order: (Node | undefined)[] = containerRdfsOrder(source, undefined, state.guard);
  if (source.containers.size !== order.length + 1) {
    throw new Error(
      `cannot clone containers: map length ${source.containers.size} does not match hierarchy length ${order.length + 1}`
    );
  }
  order.push(undefined);
  for (const sourceContainer of order) {
    const container = resolveNode(state, sourceContainer, 'container');
    const clonedChildren: Node[] = [];
    for (const sourceChild of source.containers.get(sourceContainer) ?? []) {
      if (state.nodeRecordsById.get(sourceChild.id) !== sourceChild) {
        throw new Error('cannot clone container child: exact node record is not available');
      }
      const child = requireNode(state, sourceChild, 'container child');
      child.container = container;
      clonedChildren.push(child);
    }
    state.clone.containers.set(container, clonedChildren);
    if (container !== undefined) container.isContainer = true;
  }
}

function copyClusters(state: CloneState): void {
  for (const sourceVessel of clusterOrder(state.source)) {
    state.guard.step();
    const sourceCluster = state.source.clusters.get(sourceVessel) as Cluster;
    if (sourceCluster.vessel !== sourceVessel) {
      throw new Error(
        `cannot clone cluster under vessel ${sourceVessel.id} because its record vessel differs`
      );
    }
    if (sourceCluster.container?.id === sourceVessel.id) {
      throw new Error(`cannot clone cluster ${sourceVessel.id} because it cannot contain itself`);
    }
    const { node: vessel, copied } = copyAuxiliaryNodeRecord(state, sourceVessel, 'cluster vessel');
    if (copied) vessel.graph = undefined;
    vessel.isClusterVessel = true;
    const container = resolveNode(state, sourceCluster.container, 'cluster container');
    const members = sourceCluster.nodes.map((m) => requireNode(state, m, 'cluster member'));
    const cluster: Cluster = {
      vessel,
      nodes: members,
      arrangement: sourceCluster.arrangement,
      desiredArrangement: sourceCluster.desiredArrangement,
      graph: state.clone,
      edgeAbductions: [],
      padding: sourceCluster.padding,
      fixedSize: sourceCluster.fixedSize,
      container,
    };
    state.clone.clusters.set(vessel, cluster);
    state.clustersBySource.set(sourceCluster, cluster);
    for (const member of members) {
      state.guard.step();
      member.cluster = cluster;
    }
  }
}

function copySequences(state: CloneState): void {
  for (const sourceVessel of sequenceOrder(state.source)) {
    state.guard.step();
    const sourceSequence = state.source.sequences.get(sourceVessel) as Sequence;
    checkSequence(sourceSequence, sourceVessel);
    const found = copyAuxiliaryNodeRecord(state, sourceVessel, 'sequence vessel');
    if (found.copied) found.node.graph = undefined;
    const container = resolveNode(state, sourceSequence.container, 'sequence container');
    const members = sourceSequence.nodes.map((m) => requireNode(state, m, 'sequence member'));
    const sequence: Sequence = {
      vessel: found.node,
      nodes: members,
      graph: state.clone,
      edgeAbductions: [],
      container,
    };
    state.clone.sequences.set(found.node, sequence);
    state.sequencesBySource.set(sourceSequence, sequence);
    for (const member of members) {
      state.guard.step();
      member.sequence = sequence;
    }
  }
}

function checkSequence(sequence: Sequence, vessel: Node): void {
  if (sequence.vessel !== vessel) {
    throw new Error(
      `cannot clone sequence under vessel ${vessel.id} because its record vessel differs`
    );
  }
  if (sequence.container?.id === vessel.id) {
    throw new Error(`cannot clone sequence ${vessel.id} because it cannot contain itself`);
  }
  if (sequence.nodes.length < 2) {
    throw new Error(
      `cannot clone sequence ${vessel.id} with ${sequence.nodes.length} steps; want at least 2`
    );
  }
}

function copyHubs(state: CloneState): void {
  for (const sourceHub of hubOrder(state.source)) {
    const hub = requireNode(state, sourceHub, 'hub');
    const spokes: Node[] = [];
    for (const sourceSpoke of state.source.hubs.get(sourceHub) ?? []) {
      if (state.nodeRecordsById.get(sourceSpoke.id) !== sourceSpoke) {
        throw new Error('cannot clone hub spoke: exact node record is not included in the graph');
      }
      spokes.push(requireNode(state, sourceSpoke, 'hub spoke'));
    }
    state.clone.hubs.set(hub, spokes);
  }
}

function copyAbductionList(state: CloneState, source: readonly EdgeAbduction[]): EdgeAbduction[] {
  return source.map((abduction) => {
    state.guard.step();
    const edge =
      state.edgesBySource.get(abduction.edge) ??
      (abduction.edge.id === 0 ? undefined : state.edgesById.get(abduction.edge.id));
    if (edge === undefined) {
      throw new Error(
        `cannot clone edge abduction for edge ${abduction.edge.id} before the edge is copied`
      );
    }
    return {
      edge,
      originallyFrom: resolveNode(state, abduction.originallyFrom, 'abduction original source'),
      originallyTo: resolveNode(state, abduction.originallyTo, 'abduction original target'),
      currentFrom: resolveNode(state, abduction.currentFrom, 'abduction current source'),
      currentTo: resolveNode(state, abduction.currentTo, 'abduction current target'),
    };
  });
}

function copyAbductions(state: CloneState): void {
  for (const [sourceCluster, cluster] of state.clustersBySource) {
    cluster.edgeAbductions = copyAbductionList(state, sourceCluster.edgeAbductions);
  }
  for (const [sourceSequence, sequence] of state.sequencesBySource) {
    sequence.edgeAbductions = copyAbductionList(state, sourceSequence.edgeAbductions);
  }
}

function copyTree(
  state: CloneState,
  source: Tree,
  parent: Tree | undefined,
  owners: Set<EntityId>
): Tree {
  state.guard.step();
  if (source.sentinelEdge === undefined) {
    throw new Error('cannot clone a tree with a nil sentinel edge');
  }
  const id = source.node.id;
  if (owners.has(id)) throw new Error(`cannot clone tree node ${id} with more than one tree owner`);
  owners.add(id);
  if (state.nodeRecordsById.get(id) === source.node && !state.topLevelNodeIds.has(id)) {
    throw new Error(`cannot clone tree node ${id} because it repeats a non-top-level node record`);
  }
  const { node, copied } = copyAuxiliaryNodeRecord(state, source.node, 'tree node');
  if (copied) state.treeNodeRecords.push(source.node);
  const cloned: Tree = {
    node,
    parent,
    children: [],
    sentinelEdge: copySentinel(state, source.sentinelEdge),
    orientation: source.orientation,
  };
  state.clone.nodeToTree.set(node, cloned);
  for (const child of source.children) cloned.children.push(copyTree(state, child, cloned, owners));
  return cloned;
}

function copySentinel(state: CloneState, source: Edge): Edge {
  const known = state.edgesBySource.get(source);
  if (known !== undefined) return known;
  if (source.id !== 0 && state.edgesById.has(source.id)) {
    throw new Error(`cannot clone tree sentinel edge: distinct edge record reuses ID ${source.id}`);
  }
  const sentinel = copyEdge(state, source);
  state.edgesBySource.set(source, sentinel);
  if (source.id !== 0) state.edgesById.set(source.id, sentinel);
  return sentinel;
}

function copyTrees(state: CloneState): void {
  const owners = new Set<EntityId>();
  for (const sourceSentinel of treeOrder(state.source)) {
    const sentinel = resolveNode(state, sourceSentinel, 'tree root sentinel');
    const roots = (state.source.trees.get(sourceSentinel) ?? []).map((root) =>
      copyTree(state, root, undefined, owners)
    );
    if (roots.length > 0) state.clone.trees.set(sentinel, roots);
  }
}

function copyNears(state: CloneState): void {
  for (const source of [...state.nodeRecords, ...state.treeNodeRecords]) {
    const node = state.nodesBySource.get(source);
    for (const sourceNear of orderedNears(source)) {
      state.guard.step();
      addNear(node, resolveNode(state, sourceNear, 'near relation'));
    }
  }
}

function copyHierarchies(state: CloneState): void {
  const seen = new Set<unknown>();
  for (const sourceNode of state.source.nodes) {
    state.guard.step();
    const sourceHierarchy = sourceNode.hierarchy;
    if (sourceHierarchy === undefined || seen.has(sourceHierarchy)) continue;
    seen.add(sourceHierarchy);
    // Go's clone keeps the levels and leaves `LevelCount` at zero.
    const hierarchy = { levels: new Map<Node, number>(), levelCount: 0 };
    for (const [sourceMember, level] of sourceHierarchy.levels) {
      const member = requireNode(state, sourceMember, 'hierarchy member');
      hierarchy.levels.set(member, level);
      member.hierarchy = hierarchy;
    }
  }
}

/** Go's `canonicalDirection`: one of the four sides, else `NONE`. */
function canonicalDirection(direction: Orientation): Orientation {
  const side =
    direction === Orientation.Top ||
    direction === Orientation.Bottom ||
    direction === Orientation.Left ||
    direction === Orientation.Right;
  return side ? direction : Orientation.NONE;
}

function copyDirections(state: CloneState): void {
  for (const [sourceContainer, sourceDirection] of state.source.directions) {
    const container = resolveNode(state, sourceContainer, 'direction container');
    state.clone.directions.set(container, canonicalDirection(sourceDirection));
  }
}

/** Go's `copyNodeRecord`: the stable fields of a node, owned by `owner`. */
function copyNodeRecord(source: Node, owner: Graph): Node {
  const cloned = newNode(source.id, source.width, source.height);
  cloned.d2Id = source.d2Id;
  cloned.topLeft = source.topLeft === undefined ? undefined : copyPoint(source.topLeft);
  cloned.fixedTopLeft =
    source.fixedTopLeft === undefined ? undefined : copyPoint(source.fixedTopLeft);
  cloned.graph = owner;
  cloned.fontSize = source.fontSize;
  cloned.desiredWidth = source.desiredWidth;
  cloned.desiredHeight = source.desiredHeight;
  setShape(cloned, shapeType(source));
  setNodeNumColumns(cloned, source.shape.numColumns);
  cloned.forceHierarchy = source.forceHierarchy;
  cloned.label = copyLabel(source.label);
  cloned.icon = copyIcon(source.icon);
  cloned.stepPaint = source.stepPaint === undefined ? undefined : { ...source.stepPaint };
  cloned.is3D = source.is3D;
  cloned.isMultiple = source.isMultiple;
  cloned.isInvisible = source.isInvisible;
  return cloned;
}
