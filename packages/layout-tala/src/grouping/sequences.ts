// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/grouping/sequences.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/grouping/sequences.go (d2 411e9ce52):
// `AddSequences`, `isValidRememberedSequence`, `clearRememberedSequenceMembership`,
// `buildSequence`, `addSequence`, `abductSequenceEdges`, `nextAvailableNodeID` and
// `hasNodeID`. `SequenceDefiningEdges` is in sequence-edges.ts, `sequenceStepWidth` in
// step-geometry.ts.
//
// Go first calls `layoutgraph.Validate(ctx, "AddSequences", graph)`, the engine's topology
// preflight (topology_preflight.go), which #1479 ports. It changes nothing on a valid graph.

import type { GoRand } from '../go-rand/index.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { reconnect } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, containerRdfsOrder, sequenceOrder } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { entityId } from '../layoutgraph/id.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import {
  connectionTo,
  disconnect,
  isSequenceStep,
  placeSequenceVessel,
  removeNode,
} from '../layoutgraph/node-sequences.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { syncSequenceGeometry } from '../layoutgraph/sequence-geometry.ts';
import { isActiveSequence } from '../layoutgraph/sequence.ts';
import type { Sequence } from '../layoutgraph/sequence.ts';
import { restoreGraphState } from '../layoutgraph/transaction.ts';
import { newGraphStateSnapshot, updateGraphState } from '../layoutgraph/transaction-state.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { sortStableFunc } from '../xsort/xsort.ts';
import { compatibleStepGeometry, sequenceStepWidth } from './step-geometry.ts';
import { identifySequences, rightwardStepRow } from './step-paths.ts';
import { validate } from '../layoutgraph/topology-preflight.ts';

/** Go's `math.MaxInt64`, where an id search wraps round to 0. */
export const MAX_INT64 = (1n << 63n) - 1n;

/**
 * Go's `AddSequences`: replaces each discovered step run with a temporary vessel. Sequences
 * that a cleanup left behind and that still hold are kept, with their vessel ids. A failure
 * puts the graph back as it was.
 */
export function addSequences(graph: Graph, random: GoRand): void {
  validate('AddSequences', graph);
  const guard = new WorkGuard('AddSequences', MAX_ENGINE_WORK_UNITS, graph.renderBudget);
  const state = newGraphStateSnapshot({ captureTopology: true, captureEdgeRoutes: true });
  updateGraphState(state, graph, guard);
  let complete = false;
  try {
    new SequenceDiscovery(graph, random, guard).run();
    complete = true;
  } finally {
    if (!complete) restoreGraphState(graph, state);
  }
}

/** The state of one `AddSequences` call. */
class SequenceDiscovery {
  readonly remembered = new Map<Node | undefined, Node[][]>();
  readonly rememberedIdByFirstStep = new Map<Node, EntityId>();
  readonly reservedNodeIds = new Set<EntityId>();
  readonly activeNodes = new Set<Node>();
  readonly childIndices = new Map<Node | undefined, Map<Node, number>>();

  constructor(
    readonly graph: Graph,
    readonly random: GoRand,
    readonly guard: WorkGuard
  ) {}

  run(): void {
    this.reserveIds();
    this.rememberSequences();
    this.graph.sequences = new Map();
    const containerOrder = containerRdfsOrder(this.graph, undefined, this.guard);
    for (const container of [...containerOrder, undefined]) {
      this.guard.step();
      this.addContainerSequences(container);
    }
  }

  private reserveIds(): void {
    const { graph, guard } = this;
    for (const node of graph.nodes) {
      guard.step();
      this.activeNodes.add(node);
      this.reservedNodeIds.add(node.id);
    }
    for (const groups of [graph.clusters, graph.sequences]) {
      for (const [vessel, group] of groups) {
        guard.step();
        this.reservedNodeIds.add(vessel.id);
        for (const node of group.nodes) {
          guard.step();
          this.reservedNodeIds.add(node.id);
        }
      }
    }
  }

  /**
   * A container may hold many remembered runs. Index its children once for membership
   * validation and for stable group ordering.
   */
  indexChildren(container: Node | undefined): Map<Node, number> {
    const known = this.childIndices.get(container);
    if (known !== undefined) return known;
    const children = this.graph.containers.get(container) ?? [];
    const index = new Map<Node, number>();
    for (let i = 0; i < children.length; i++) {
      this.guard.step();
      const n = children[i] as Node;
      index.set(n, index.has(n) ? -1 : i);
    }
    this.childIndices.set(container, index);
    return index;
  }

  private rememberSequences(): void {
    for (const vessel of sequenceOrder(this.graph)) {
      this.guard.step();
      const sequence = this.graph.sequences.get(vessel) as Sequence;
      const childIndex = this.indexChildren(sequence.container);
      const valid = isValidRememberedSequence(
        this.graph,
        vessel,
        sequence,
        this.activeNodes,
        childIndex,
        this.guard
      );
      if (valid) {
        const runs = this.remembered.get(sequence.container) ?? [];
        runs.push(sequence.nodes);
        this.remembered.set(sequence.container, runs);
        this.rememberedIdByFirstStep.set(sequence.nodes[0] as Node, vessel.id);
      } else {
        clearRememberedSequenceMembership(sequence, this.guard);
      }
    }
  }

  private addContainerSequences(container: Node | undefined): void {
    const { graph, guard } = this;
    const children = graph.containers.get(container) ?? [];
    const groups = identifySequences(this.activeNodes, children, guard, compatibleStepGeometry);
    groups.push(...(this.remembered.get(container) ?? []));
    if (groups.length === 0) return;
    const containerIndex = this.indexChildren(container);
    const position = (group: Node[]): number => containerIndex.get(group[0] as Node) ?? 0;
    sortStableFunc(groups, (a, b) => Math.sign(position(a) - position(b)));
    const generatedIds: EntityId[] = [];
    const slotById = new Map<EntityId, number>();
    for (let i = 0; i < groups.length; i++) {
      guard.step();
      const id = entityId(this.random.int63());
      generatedIds.push(id);
      slotById.set(id, i);
    }
    const ordered = this.orderGroups(groups, slotById);
    for (let i = 0; i < ordered.length; i++) {
      guard.step();
      const steps = ordered[i] as Node[];
      let id = this.rememberedIdByFirstStep.get(steps[0] as Node);
      if (id === undefined) {
        id = nextAvailableNodeId(graph, generatedIds[i] as EntityId, this.reservedNodeIds);
        this.reservedNodeIds.add(id);
      }
      addSequence(graph, buildSequence(steps, graph, container, id));
    }
  }

  /**
   * A remembered run takes the slot whose fresh id is its old id, when there is one; the
   * other runs fill the remaining slots in order.
   */
  private orderGroups(groups: Node[][], slotById: ReadonlyMap<EntityId, number>): Node[][] {
    const ordered: (Node[] | undefined)[] = Array.from({ length: groups.length });
    const used = groups.map(() => false);
    for (let i = 0; i < groups.length; i++) {
      this.guard.step();
      const steps = groups[i] as Node[];
      const rememberedId = this.rememberedIdByFirstStep.get(steps[0] as Node);
      if (rememberedId === undefined) continue;
      const slot = slotById.get(rememberedId);
      if (slot !== undefined && ordered[slot] === undefined) {
        ordered[slot] = steps;
        used[i] = true;
      }
    }
    let nextGroup = 0;
    for (let i = 0; i < ordered.length; i++) {
      this.guard.step();
      if (ordered[i] !== undefined) continue;
      while (nextGroup < groups.length && used[nextGroup] === true) {
        this.guard.step();
        nextGroup++;
      }
      ordered[i] = groups[nextGroup];
      used[nextGroup] = true;
    }
    return ordered as Node[][];
  }
}

/** The member checks of Go's `isValidRememberedSequence`, up to the internal connectors. */
function validMembers(
  graph: Graph,
  sequence: Sequence,
  activeNodes: ReadonlySet<Node>,
  childIndex: ReadonlyMap<Node, number>,
  guard: WorkGuard
): Set<Node> | undefined {
  const seen = new Set<Node>();
  let previousIndex = -1;
  for (const node of sequence.nodes) {
    guard.step();
    if (seen.has(node)) return undefined;
    seen.add(node);
    if (
      !activeNodes.has(node) ||
      node.graph !== graph ||
      !isSequenceStep(node) ||
      node.isInvisible ||
      node.fixedTopLeft !== undefined
    ) {
      return undefined;
    }
    if (node.sequence !== sequence || node.container !== sequence.container) return undefined;
    const index = childIndex.get(node);
    if (index === undefined || index < 0) return undefined;
    if (previousIndex >= 0 && index !== previousIndex + 1) return undefined;
    previousIndex = index;
  }
  return seen;
}

/**
 * Go's `isValidRememberedSequence`: a sequence a cleanup left behind still holds: its steps are
 * active, contiguous children of its container in flow order, no new connector joins them, and
 * their geometry still fuses.
 */
export function isValidRememberedSequence(
  graph: Graph,
  vessel: Node,
  sequence: Sequence,
  activeNodes: ReadonlySet<Node>,
  childIndex: ReadonlyMap<Node, number>,
  guard: WorkGuard
): boolean {
  if (
    isActiveSequence(sequence) ||
    sequence.vessel !== vessel ||
    sequence.graph !== graph ||
    sequence.nodes.length < 2
  ) {
    return false;
  }
  if (sequence.container !== undefined && !activeNodes.has(sequence.container)) return false;
  const seen = validMembers(graph, sequence, activeNodes, childIndex, guard);
  if (seen === undefined) return false;
  // Cleanup restores the members contiguously in flow order and leaves the defining edges
  // consumed. A new internal connector must be rediscovered from its current semantics,
  // including any label or decoration.
  for (const node of sequence.nodes) {
    for (const e of node.edges) {
      guard.step();
      if (e.from === node && seen.has(e.to)) return false;
    }
  }
  if (!rightwardStepRow(sequence.nodes[0] as Node)) return false;
  return compatibleStepGeometry(sequence.nodes, guard);
}

/** Go's `clearRememberedSequenceMembership`. */
function clearRememberedSequenceMembership(sequence: Sequence, guard: WorkGuard): void {
  for (const node of sequence.nodes) {
    guard.step();
    if (node.sequence === sequence) node.sequence = undefined;
  }
}

/**
 * Go's `buildSequence`: gives the steps their widths and one height, removes the transitions
 * between them, and makes the vessel that stands in for them, with their other edges.
 */
export function buildSequence(
  steps: Node[],
  graph: Graph,
  container: Node | undefined,
  id: EntityId
): Sequence {
  let maxHeight = 0;
  for (const node of steps) {
    node.width = sequenceStepWidth(node);
    maxHeight = Math.max(maxHeight, node.height);
  }
  for (const node of steps) node.height = maxHeight;
  for (let i = 1; i < steps.length; i++) {
    const edge = connectionTo(steps[i - 1] as Node, steps[i] as Node);
    if (edge !== undefined) disconnect(graph, edge);
  }
  const sequence: Sequence = {
    vessel: newNode(id, 0, 0),
    nodes: steps,
    graph,
    edgeAbductions: [],
    container,
  };
  syncSequenceGeometry(sequence);
  abductSequenceEdges(sequence);
  placeSequenceVessel(sequence);
  return sequence;
}

/** Go's `addSequence`: puts the vessel in the steps' place. */
export function addSequence(graph: Graph, sequence: Sequence): void {
  addNewNodeToContainer(graph, sequence.container, sequence.vessel);
  for (const node of sequence.nodes) node.sequence = sequence;
  const children = graph.containers.get(sequence.container) ?? [];
  graph.containers.set(
    sequence.container,
    children.filter((child) => child.sequence !== sequence)
  );
  for (const node of sequence.nodes) {
    removeNode(graph, node);
    node.container = undefined;
  }
  graph.sequences.set(sequence.vessel, sequence);
}

/**
 * Go's `abductSequenceEdges`: moves each edge between a step and a node outside the sequence
 * to the vessel, in graph order. The defining transitions are already disconnected.
 */
export function abductSequenceEdges(sequence: Sequence): void {
  const isStep = new Set<Node>();
  for (const node of sequence.nodes) {
    if (node.edges.length !== 0) isStep.add(node);
  }
  // An empty index means there are no remaining edges to transfer to this vessel.
  if (isStep.size === 0) {
    sequence.edgeAbductions = [];
    return;
  }
  const abductions: EdgeAbduction[] = [];
  const vessel = sequence.vessel;
  for (const edge of (sequence.graph as Graph).edges) {
    const fromIsStep = isStep.has(edge.from);
    const toIsStep = isStep.has(edge.to);
    if (fromIsStep && toIsStep) continue;
    if (fromIsStep) {
      abductions.push({
        edge,
        originallyFrom: edge.from,
        originallyTo: undefined,
        currentFrom: vessel,
        currentTo: edge.to,
      });
      reconnect(edge, vessel, false);
    }
    if (toIsStep) {
      abductions.push({
        edge,
        originallyFrom: undefined,
        originallyTo: edge.to,
        currentFrom: edge.from,
        currentTo: vessel,
      });
      reconnect(edge, vessel, true);
    }
  }
  sequence.edgeAbductions = abductions;
}

/** Go's `nextAvailableNodeID`: the first id from `candidate` on that nothing holds. */
export function nextAvailableNodeId(
  graph: Graph,
  candidate: EntityId,
  unavailable: ReadonlySet<EntityId>
): EntityId {
  let id = candidate;
  for (;;) {
    if (!unavailable.has(id) && !hasNodeId(graph, id)) return id;
    const value = BigInt(id);
    id = entityId(value === MAX_INT64 ? 0n : value + 1n);
  }
}

/** Go's `hasNodeID`: a node, member, vessel or tree node of the graph has the id. */
function hasNodeId(graph: Graph, id: EntityId): boolean {
  const hasId = (node: Node | undefined): boolean => node?.id === id;
  if (graph.nodes.some(hasId)) return true;
  for (const groups of [graph.clusters, graph.sequences]) {
    for (const [vessel, group] of groups) {
      if (hasId(vessel) || group.nodes.some(hasId)) return true;
    }
  }
  const treeHasId = (tree: Tree): boolean => hasId(tree.node) || tree.children.some(treeHasId);
  for (const [sentinel, roots] of graph.trees) {
    if (hasId(sentinel) || roots.some(treeHasId)) return true;
  }
  return false;
}
