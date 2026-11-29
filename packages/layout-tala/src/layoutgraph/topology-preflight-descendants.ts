// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/topology_preflight.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/topology_preflight.go
// (d2 411e9ce52): the descendant walk of `validateEngineGraphWith`, which bounds the depth of
// the union of direct containers, cluster members and sequence steps, and refuses a cycle in
// it. Go's pooled buffers (`preflightScratch`) are made for each walk.

import { MAX_ENGINE_TREE_DEPTH } from '../limits/work.ts';
import type { Graph } from './graph.ts';
import type { Node } from './node.ts';
import { TopologyError } from './topology-preflight-errors.ts';
import type { TopologyInventory } from './topology-preflight-inventory.ts';

/** Go's `preflightDescendantFrame`: a node whose children `begin` to `end` are being walked. */
interface DescendantFrame {
  /** The root is no node. */
  readonly node: Node | undefined;
  readonly slot: number;
  readonly begin: number;
  readonly end: number;
  index: number;
}

const UNSEEN = 0;
const OPEN = 1;
const DONE = 2;

/**
 * The walk's storage. Colours and heights are kept by inventory slot (the root has the slot
 * after the last node); a node outside the inventory, which the inventory walk should make
 * impossible, has them in maps. The children of every open frame are in one flat buffer.
 */
class DescendantWalk {
  private readonly rootSlot: number;
  private readonly color: Uint8Array;
  private readonly height: Int32Array;
  private readonly extraColor = new Map<Node | undefined, number>();
  private readonly extraHeight = new Map<Node | undefined, number>();
  readonly childBuffer: Node[] = [];
  readonly childSlots: number[] = [];

  constructor(
    private readonly graph: Graph,
    private readonly inventory: TopologyInventory
  ) {
    this.rootSlot = inventory.nodeQueue.length;
    this.color = new Uint8Array(this.rootSlot + 1);
    this.height = new Int32Array(this.rootSlot + 1);
  }

  /** Go's `descendantSlot`. */
  slotOf(node: Node | undefined): number {
    return node === undefined ? this.rootSlot : this.inventory.slotOf(node);
  }

  colorOf(node: Node | undefined, slot: number): number {
    return (slot >= 0 ? this.color[slot] : this.extraColor.get(node)) ?? UNSEEN;
  }

  setColor(node: Node | undefined, slot: number, color: number): void {
    if (slot >= 0) this.color[slot] = color;
    else this.extraColor.set(node, color);
  }

  heightOf(node: Node | undefined, slot: number): number {
    return (slot >= 0 ? this.height[slot] : this.extraHeight.get(node)) ?? 0;
  }

  setHeight(node: Node | undefined, slot: number, height: number): void {
    if (slot >= 0) this.height[slot] = height;
    else this.extraHeight.set(node, height);
  }

  /** Drops the children from `length` on, as Go shortens the two buffers. */
  truncate(length: number): void {
    this.childBuffer.length = length;
    this.childSlots.length = length;
  }

  /**
   * Go's `appendDescendantChildren`: the children of a container (or of the root), then the
   * members of a cluster vessel, then the steps of a sequence vessel.
   */
  appendChildren(node: Node | undefined): void {
    const { childBuffer } = this;
    const start = childBuffer.length;
    this.appendContained(node);
    if (node !== undefined) {
      this.appendClusterMembers(node);
      this.appendSequenceSteps(node);
    }
    for (let i = start; i < childBuffer.length; i++) {
      this.childSlots.push(this.slotOf(childBuffer[i]));
    }
  }

  /** The first part of Go's `appendDescendantChildren`: a container's or the root's children. */
  private appendContained(node: Node | undefined): void {
    if (node !== undefined && !node.isContainer) return;
    for (const child of this.graph.containers.get(node) ?? []) this.childBuffer.push(child);
  }

  /** The second part of Go's `appendDescendantChildren`: the members of a cluster vessel. */
  private appendClusterMembers(node: Node): void {
    if (node.isClusterVessel !== true) return;
    const cluster = this.graph.clusters.get(node);
    if (cluster === undefined) {
      throw new TopologyError(
        `TALA engine cluster vessel ${String(node.id)} has no cluster record`
      );
    }
    for (const member of cluster.nodes) this.childBuffer.push(member);
  }

  /** The last part of Go's `appendDescendantChildren`: the steps of a sequence vessel. */
  private appendSequenceSteps(node: Node): void {
    if (!this.graph.sequences.has(node)) return;
    const sequence = this.graph.sequences.get(node);
    if (sequence === undefined) throw this.inventory.structuralNil('sequence record');
    for (const step of sequence.nodes) this.childBuffer.push(step);
  }

  /** Go's end of a frame: the node's height from its children's, and the depth limit. */
  close(frame: DescendantFrame): void {
    const ownHeight = frame.node === undefined ? 0 : 1;
    let height = ownHeight;
    for (let i = frame.begin; i < frame.end; i++) {
      const childHeight =
        ownHeight + this.heightOf(this.childBuffer[i], this.childSlots[i] as number);
      if (childHeight > height) height = childHeight;
    }
    if (height > MAX_ENGINE_TREE_DEPTH) {
      throw new TopologyError(
        `TALA engine descendant depth exceeds limit ${MAX_ENGINE_TREE_DEPTH}`
      );
    }
    this.setHeight(frame.node, frame.slot, height);
    this.setColor(frame.node, frame.slot, DONE);
    this.truncate(frame.begin);
  }

  /** Walks everything under `start` that no earlier walk closed; one unit per child link. */
  walkFrom(start: Node | undefined): void {
    const startSlot = this.slotOf(start);
    if (this.colorOf(start, startSlot) !== UNSEEN) return;
    this.truncate(0);
    this.appendChildren(start);
    this.setColor(start, startSlot, OPEN);
    const stack: DescendantFrame[] = [
      { node: start, slot: startSlot, begin: 0, end: this.childBuffer.length, index: 0 },
    ];
    for (let frame = stack.at(-1); frame !== undefined; frame = stack.at(-1)) {
      if (frame.begin + frame.index >= frame.end) {
        this.close(frame);
        stack.pop();
        continue;
      }
      const child = this.childBuffer[frame.begin + frame.index] as Node;
      const childSlot = this.childSlots[frame.begin + frame.index] as number;
      frame.index++;
      this.inventory.guard.step();
      const color = this.colorOf(child, childSlot);
      if (color === OPEN) {
        throw new TopologyError(
          `TALA engine descendant cycle detected at node ${String(child.id)}`
        );
      }
      if (color === UNSEEN) {
        const begin = this.childBuffer.length;
        this.appendChildren(child);
        this.setColor(child, childSlot, OPEN);
        const end = this.childBuffer.length;
        stack.push({ node: child, slot: childSlot, begin, end, index: 0 });
      }
    }
  }
}

/**
 * Go's descendant walk of `validateEngineGraphWith`: from the root, when the graph has a top
 * level, and then from every inventory node. Throws Go's error for a cycle, for a nesting
 * deeper than `MAX_ENGINE_TREE_DEPTH` and for a cluster vessel without its cluster.
 */
export function validateDescendantRelation(graph: Graph, inventory: TopologyInventory): void {
  const walk = new DescendantWalk(graph, inventory);
  if (graph.containers.has(undefined)) walk.walkFrom(undefined);
  for (const node of inventory.nodeQueue) walk.walkFrom(node);
}
