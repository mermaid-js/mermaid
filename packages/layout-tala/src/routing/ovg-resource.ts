// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_resource.go (d2 411e9ce52): the
// OVG build's limits and its guard (`ovgBuildGuard`), with `stepN` from ovg_fastpath.go. The
// indexes of ovg_resource.go are in ovg-index.ts.
//
// Go's guard polls its context and batches its charges to the routing stage's aggregate
// (`pending`, `room`, `flushStage`). The port has no context, and charging the aggregate unit
// by unit fails at the same unit as Go's batches do, so the guard charges it directly.

import { InvariantError } from '../invariant/errors.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isPointNear, sequenceFirst, sequenceLast } from '../layoutgraph/node-routing.ts';
import { addOVGNodeUnchecked, connectOVG } from './ovg.ts';
import type { OVG } from './ovg.ts';
import type { OVGEdge } from './ovg-edge.ts';
import { anyDirection, hasPortDirection, newOVGNode, portOwners } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import type { WorkBudget } from './work.ts';

/** Go's `maxOVGIntersectionCandidates`. */
export const MAX_OVG_INTERSECTION_CANDIDATES = 1_000_000;
/** Go's `maxOVGNodes`. */
export const MAX_OVG_NODES = 200_000;
/** Go's `maxOVGEdges`. */
export const MAX_OVG_EDGES = 500_000;
/** Go's `maxOVGWorkUnits`: the build's and its queries' work, index construction included. */
export const MAX_OVG_WORK_UNITS = 250_000_000;

/**
 * Go's `errOVGResourceLimit`: an OVG grew past one of its limits. The message is Go's, as
 * `fmt.Errorf("%w: …")` makes it.
 */
export class OVGResourceLimitError extends Error {
  constructor(detail: string) {
    super(`TALA OVG resource limit exceeded: ${detail}`);
    this.name = 'OVGResourceLimitError';
  }
}

/** Go's `ovgResourceOverflow`. */
export function ovgResourceOverflow(resource: string): OVGResourceLimitError {
  return new OVGResourceLimitError(`${resource} arithmetic overflow`);
}

/** Go's `ovgResourceExceeded`. */
export function ovgResourceExceeded(
  resource: string,
  requested: number,
  limit: number
): OVGResourceLimitError {
  return new OVGResourceLimitError(`${resource} ${requested} exceeds limit ${limit}`);
}

/** Go's `ovgBuildLimits`. */
export interface OVGBuildLimits {
  readonly intersectionCandidates: number;
  readonly nodes: number;
  readonly edges: number;
  readonly work: number;
}

/** Go's `defaultOVGBuildLimits`. */
export function defaultOVGBuildLimits(): OVGBuildLimits {
  return {
    intersectionCandidates: MAX_OVG_INTERSECTION_CANDIDATES,
    nodes: MAX_OVG_NODES,
    edges: MAX_OVG_EDGES,
    work: MAX_OVG_WORK_UNITS,
  };
}

/** Go's `checkedOVGIntersectionCount`. */
export function checkedOVGIntersectionCount(xCount: number, yCount: number): number {
  const count = xCount * yCount;
  if (!Number.isSafeInteger(count)) throw ovgResourceOverflow('intersection candidate count');
  return count;
}

/** Go's `maxIntAsUint64` on a 64-bit platform, as far as a number holds it exactly. */
export const MAX_INT = Number.MAX_SAFE_INTEGER;

/** Go's `checkedUint64ToInt`. */
export function checkedUint64ToInt(value: number, intLimit: number): number {
  if (value > intLimit) throw ovgResourceExceeded('allocation capacity', value, intLimit);
  return value;
}

/** Go's `checkedOVGSliceCapacity`: the sum of the lengths, as an allocation size. */
export function checkedOVGSliceCapacity(...lengths: number[]): number {
  let total = 0;
  for (const length of lengths) {
    total += length;
    if (!Number.isSafeInteger(total)) throw ovgResourceOverflow('allocation capacity');
  }
  return checkedUint64ToInt(total, MAX_INT);
}

/**
 * Go's `checkedOVGEdgeCapacity`: the most edges the two sweeps can add. Each eligible node is
 * on one horizontal and one vertical line, so they add at most (n-h) + (n-v).
 */
export function checkedOVGEdgeCapacity(
  existing: number,
  nodeCount: number,
  horizontalLines: number,
  verticalLines: number,
  edgeLimit: number,
  intLimit: number
): number {
  if (existing > edgeLimit) throw ovgResourceExceeded('edge count', existing, edgeLimit);
  const twiceNodes = nodeCount * 2;
  const lineCount = horizontalLines + verticalLines;
  if (!Number.isSafeInteger(twiceNodes) || !Number.isSafeInteger(lineCount)) {
    throw ovgResourceOverflow('edge capacity');
  }
  if (twiceNodes < lineCount) throw ovgResourceOverflow('edge capacity');
  let capacity = existing + (twiceNodes - lineCount);
  if (!Number.isSafeInteger(capacity)) throw ovgResourceOverflow('edge capacity');
  if (capacity > edgeLimit) capacity = edgeLimit;
  return checkedUint64ToInt(capacity, intLimit);
}

/** Go's `bits.Len(uint(n))` for a non-negative count below 2^53. */
function bitLength(n: number): number {
  let levels = 0;
  for (let remaining = n; remaining > 0; remaining = Math.floor(remaining / 2)) levels++;
  return levels;
}

/**
 * Go's `ovgBuildGuard`: the resource account of one OVG build. When it has an aggregate (the
 * routing stage's guard), every unit of work is charged there too, so the OVGs of a stage and
 * its route searches share one budget.
 */
export class OVGBuildGuard {
  readonly limits: OVGBuildLimits;
  readonly aggregate: WorkBudget | undefined;
  candidates = 0;
  nodes = 0;
  edges = 0;
  work = 0;

  /** Go's `newOVGBuildGuard`; `aggregate` is what Go finds in the context. */
  constructor(limits: OVGBuildLimits, aggregate?: WorkBudget) {
    this.limits = limits;
    this.aggregate = aggregate;
  }

  private reserve(resource: string, used: number, amount: number, limit: number): number {
    const next = used + amount;
    if (next > limit) throw ovgResourceExceeded(resource, next, limit);
    return next;
  }

  /** Go's `reserveCandidates`. */
  reserveCandidates(amount: number): void {
    this.candidates = this.reserve(
      'intersection candidate count',
      this.candidates,
      amount,
      this.limits.intersectionCandidates
    );
  }

  /** Go's `reserveNodes`. */
  reserveNodes(amount: number): void {
    this.nodes = this.reserve('node count', this.nodes, amount, this.limits.nodes);
  }

  /** Go's `reserveEdges`. */
  reserveEdges(amount: number): void {
    this.edges = this.reserve('edge count', this.edges, amount, this.limits.edges);
  }

  /** Go's `reserveWork`: charges `amount` units here and on the aggregate. */
  reserveWork(amount: number): void {
    const next = this.work + amount;
    if (next > this.limits.work) throw ovgResourceExceeded('work units', next, this.limits.work);
    this.work = next;
    this.aggregate?.add(amount);
  }

  /** Go's `step`: one unit. */
  step(): void {
    this.reserveWork(1);
  }

  /**
   * Go's `stepN`: `n` units, exactly as `n` calls of `step` charge them. On a failure the
   * units that fit are charged and the next one fails, as one at a time would.
   */
  stepN(n: number): void {
    if (n === 0) return;
    const room = this.limits.work - this.work;
    if (n <= room) {
      this.reserveWork(n);
      return;
    }
    if (room > 0) this.reserveWork(room);
    this.reserveWork(1);
  }

  /** Go's `reserveSortWork`: n log n units for sorting `length` values. */
  reserveSortWork(length: number): void {
    if (length < 2) return;
    this.reserveWork(length * bitLength(length - 1));
  }

  /** Go's `addNode`: the node, or the node already at its point. */
  addNode(ovg: OVG, node: OVGNode): OVGNode {
    this.step();
    const occupant = ovg.occupiedPoints.get(node.point);
    if (occupant !== undefined) return occupant;
    this.reserveNodes(1);
    addOVGNodeUnchecked(ovg, node);
    return node;
  }

  /** Go's `addPoint`: a new node at `point`, or the node already there. */
  addPoint(ovg: OVG, point: Point): OVGNode {
    this.step();
    const occupant = ovg.occupiedPoints.get(point);
    if (occupant !== undefined) return occupant;
    this.reserveNodes(1);
    const node = newOVGNode(point);
    addOVGNodeUnchecked(ovg, node);
    return node;
  }

  /**
   * Go's `newDerivedNode`: a temporary node, counted before it is made. Joining an OVG later
   * counts again, in `addNode`.
   */
  newDerivedNode(point: Point): OVGNode {
    this.step();
    this.reserveNodes(1);
    return newOVGNode(point);
  }

  /** Go's `newCandidateNode`. */
  newCandidateNode(point: Point): OVGNode {
    this.step();
    return newOVGNode(point);
  }

  /** Go's `addNodeUnchecked`. */
  addNodeUnchecked(ovg: OVG, node: OVGNode): void {
    this.step();
    this.reserveNodes(1);
    addOVGNodeUnchecked(ovg, node);
  }

  /** Go's `connect`: `undefined` where `Connect` refuses (a center joins only ports). */
  connect(ovg: OVG, nodeA: OVGNode, nodeB: OVGNode): OVGEdge | undefined {
    this.step();
    if (
      (nodeA.isNodeCenter && portOwners(nodeB).size === 0) ||
      (nodeB.isNodeCenter && portOwners(nodeA).size === 0)
    ) {
      return undefined;
    }
    this.reserveEdges(1);
    return connectOVG(ovg, nodeA, nodeB);
  }

  /** Go's `pointNearGraphNode`: the point is near a node that is not a container. */
  pointNearGraphNode(graph: Graph, point: Point): boolean {
    for (const node of graph.nodes) {
      this.step();
      // Visibility nodes may lie on container boundaries.
      if (node.isContainer) continue;
      if (isPointNear(node, point)) return true;
    }
    return false;
  }

  /**
   * Go's `tightBoundingBox`: the box around `nodes`, or infinite bounds for none. Go returns
   * no box when a node is unplaced; every caller then fails, so the port throws.
   */
  tightBoundingBox(nodes: readonly Node[]): { tl: Point; br: Point } {
    if (nodes.length === 0) {
      return { tl: newPoint(-Infinity, -Infinity), br: newPoint(Infinity, Infinity) };
    }
    const first = nodes[0] as Node;
    const start = placed(first);
    let minX = start.x;
    let minY = start.y;
    let maxX = start.x + first.width;
    let maxY = start.y + first.height;
    for (const node of nodes) {
      this.step();
      const t = placed(node);
      minX = Math.min(minX, t.x);
      minY = Math.min(minY, t.y);
      maxX = Math.max(maxX, t.x + node.width);
      maxY = Math.max(maxY, t.y + node.height);
    }
    return { tl: newPoint(minX, minY), br: newPoint(maxX, maxY) };
  }

  /** Go's `ovgBoundingBox`: the box around the OVG's points, or infinite bounds for none. */
  ovgBoundingBox(ovg: OVG): { tl: Point; br: Point } {
    if (ovg.nodes.length === 0) {
      return { tl: newPoint(-Infinity, -Infinity), br: newPoint(Infinity, Infinity) };
    }
    const first = (ovg.nodes[0] as OVGNode).point;
    let minX = first.x;
    let minY = first.y;
    let maxX = first.x;
    let maxY = first.y;
    for (const node of ovg.nodes) {
      this.step();
      minX = Math.min(minX, node.point.x);
      minY = Math.min(minY, node.point.y);
      maxX = Math.max(maxX, node.point.x);
      maxY = Math.max(maxY, node.point.y);
    }
    return { tl: newPoint(minX, minY), br: newPoint(maxX, maxY) };
  }

  /** Go's `portsByOrientation`: the owner's distinct ports that serve `orientation`. */
  portsByOrientation(ovg: OVG, owner: Node, orientation: Orientation): OVGNode[] {
    const ports: OVGNode[] = [];
    const seen = new Set<OVGNode>();
    for (const port of ovg.ports.get(owner) ?? []) {
      this.step();
      if (seen.has(port)) continue;
      seen.add(port);
      if (hasPortDirection(port, owner, orientation)) ports.push(port);
    }
    return ports;
  }

  /** Go's `isDescendantOf`: through containers, cluster vessels and sequence vessels. */
  isDescendantOf(descendant: Node | undefined, ancestor: Node | undefined): boolean {
    for (let current = descendant; ; ) {
      this.step();
      if (ancestor === current) return true;
      if (current === undefined) return false;
      const parent = ancestryParent(current);
      if (parent === undefined) return ancestor === undefined;
      current = parent;
    }
  }

  /** Go's `hasFixedAncestor`: the node or an owning container is pinned. */
  hasFixedAncestor(node: Node): boolean {
    for (let current: Node | undefined = node; current !== undefined; ) {
      this.step();
      if (current.fixedTopLeft !== undefined) return true;
      current = owningContainer(current);
    }
    return false;
  }

  /** Go's `sameNodes`: the two lists hold the same nodes in the same order. */
  sameNodes(a: readonly Node[], b: readonly Node[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      this.step();
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  /**
   * Go's `isRestrictedSequencePort`: the point is a port only of sequence steps, on sides a
   * step does not connect from (the first step's left, the last step's right, top, bottom).
   */
  isRestrictedSequencePort(node: OVGNode): boolean {
    const owners = portOwners(node);
    if (owners.size === 0) return false;
    for (const [owner, metadata] of owners) {
      this.step();
      const { sequence } = owner;
      if (sequence === undefined) return false;
      const open = anyDirection(metadata.directions, (direction) => {
        if (direction === Orientation.Left) return sequenceFirst(sequence) === owner;
        if (direction === Orientation.Right) return sequenceLast(sequence) === owner;
        return true;
      });
      if (open) return false;
    }
    return true;
  }

  /**
   * Go's `containerRDFSOrder`: the containers under `root`, innermost first, each after its
   * descendants, children taken last to first; a cluster's member containers count as
   * children.
   */
  containerRDFSOrder(graph: Graph, root: Node | undefined): Node[] {
    const order: Node[] = [];
    if (root !== undefined && !root.isContainer) return order;
    const children = graph.containers.get(root) ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      const child = children[i] as Node;
      this.step();
      if (child.isContainer) {
        order.push(...this.containerRDFSOrder(graph, child), child);
      } else if (child.isClusterVessel) {
        const members = graph.clusters.get(child)?.nodes ?? [];
        for (let j = members.length - 1; j >= 0; j--) {
          const member = members[j] as Node;
          this.step();
          if (!member.isContainer) continue;
          order.push(...this.containerRDFSOrder(graph, member), member);
        }
      }
    }
    return order;
  }

  /**
   * Go's `reserveHierarchyTransform`: the whole cost of a coordinate transform, charged before
   * it changes anything, so that undoing it cannot fail.
   */
  reserveHierarchyTransform(ovg: OVG, graphNodeCount: number): void {
    this.reserveWork(graphNodeCount);
    for (const node of ovg.nodes) {
      this.step();
      this.reserveWork(2);
      for (const _ of portOwners(node).keys()) {
        this.step();
        this.reserveWork(1);
      }
    }
  }
}

/** A placed node's corner. Go dereferences it, and an unplaced node panics there. */
function placed(node: Node): Point {
  if (node.topLeft === undefined) {
    throw new InvariantError(`OVG bounding box contains unplaced node ${String(node.id)}`);
  }
  return node.topLeft;
}

/** Go's `ancestryParent` (layoutgraph topology_preflight.go), as `isDescendantOf` walks. */
export function ancestryParent(node: Node): Node | undefined {
  if (node.container !== undefined) return node.container;
  if (node.cluster !== undefined) return node.cluster.vessel;
  if (node.sequence !== undefined) return node.sequence.vessel;
  return undefined;
}
