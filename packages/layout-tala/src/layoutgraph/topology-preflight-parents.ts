// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/topology_preflight.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/topology_preflight.go
// (d2 411e9ce52): `validateNodeParentRelation` and its `parentRelationScratch`. Go's pool of
// scratches (`parentRelationScratchPool`, `borrowParentRelationScratch`,
// `returnParentRelationScratch`) is storage made for each call. `ancestryParent` is in
// graph-walk.ts.

import { MAX_ENGINE_TREE_DEPTH } from '../limits/work.ts';
import type { Node } from './node.ts';
import { TopologyError } from './topology-preflight-errors.ts';
import type { WorkStepper } from './work.ts';

/** Go's `parentPathEntry`: a node on a parent walk and its inventory slot (-1 outside it). */
interface ParentPathEntry {
  readonly node: Node;
  readonly slot: number;
}

const UNSEEN = 0;
const ON_PATH = 1;
const DONE = 2;

/**
 * Go's `parentRelationScratch`: the walk state of an inventory's nodes by slot, and maps for
 * a node reached outside the inventory.
 */
class ParentRelationScratch {
  readonly state: Uint8Array;
  private readonly depths: Int32Array;
  readonly path: ParentPathEntry[] = [];
  private readonly extraState = new Map<Node, number>();
  private readonly extraDepth = new Map<Node, number>();

  constructor(nodeCount: number) {
    this.state = new Uint8Array(nodeCount);
    this.depths = new Int32Array(nodeCount);
  }

  stateOf(node: Node, slot: number): number {
    return (slot >= 0 ? this.state[slot] : this.extraState.get(node)) ?? UNSEEN;
  }

  setState(node: Node, slot: number, state: number): void {
    if (slot >= 0) this.state[slot] = state;
    else this.extraState.set(node, state);
  }

  depthOf(node: Node, slot: number): number {
    return (slot >= 0 ? this.depths[slot] : this.extraDepth.get(node)) ?? 0;
  }

  setDepth(node: Node, slot: number, depth: number): void {
    if (slot >= 0) this.depths[slot] = depth;
    else this.extraDepth.set(node, depth);
  }
}

/**
 * The end of Go's `validateNodeParentRelation` loop: the depth of each node on the path, from
 * the top down, under a parent of depth `above`.
 */
function settlePathDepths(scratch: ParentRelationScratch, relation: string, above: number): void {
  let depth = above;
  for (let i = scratch.path.length - 1; i >= 0; i--) {
    const p = scratch.path[i] as ParentPathEntry;
    depth++;
    if (depth > MAX_ENGINE_TREE_DEPTH) {
      throw new TopologyError(
        `TALA engine ${relation} depth exceeds limit ${MAX_ENGINE_TREE_DEPTH}`
      );
    }
    scratch.setDepth(p.node, p.slot, depth);
    scratch.setState(p.node, p.slot, DONE);
  }
}

/**
 * Go's `validateNodeParentRelation`: walks the parent chain of every inventory node once.
 * `slotOf` gives an inventory node's slot in `order`, and -1 for any other node and for the
 * root. One unit per node. Throws Go's error for a cycle and for a chain deeper than
 * `MAX_ENGINE_TREE_DEPTH` (Go's `maxEngineTopologyDepth`).
 */
export function validateNodeParentRelation(
  guard: WorkStepper,
  slotOf: (node: Node | undefined) => number,
  order: readonly Node[],
  relation: string,
  parentOf: (node: Node) => Node | undefined
): void {
  const scratch = new ParentRelationScratch(order.length);
  for (let start = 0; start < order.length; start++) {
    if (scratch.state[start] === DONE) continue;
    scratch.path.length = 0;
    let current = order[start];
    let slot = start;
    while (current !== undefined && scratch.stateOf(current, slot) === UNSEEN) {
      guard.step();
      scratch.setState(current, slot, ON_PATH);
      scratch.path.push({ node: current, slot });
      current = parentOf(current);
      slot = slotOf(current);
    }
    if (current !== undefined && scratch.stateOf(current, slot) === ON_PATH) {
      throw new TopologyError(
        `TALA engine ${relation} cycle detected at node ${String(current.id)}`
      );
    }
    const above = current === undefined ? 0 : scratch.depthOf(current, slot);
    settlePathDepths(scratch, relation, above);
  }
}
