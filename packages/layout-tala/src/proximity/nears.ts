// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/proximity/nears.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/proximity/nears.go (d2 411e9ce52):
// `AssignNears`, `assignNearsWithWorkLimit`, `groupVessel` and `isDescendantOf`.

import { InvariantError } from '../invariant/errors.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { ancestryParent } from '../layoutgraph/graph-walk.ts';
import { adjacent } from '../layoutgraph/node-geometry.ts';
import { sortNodesById } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { MAX_TOPOLOGY_REFERENCES } from '../layoutgraph/structure-limits.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';

const referencesExceeded = (): Error =>
  new Error(`TALA AssignNears topology references exceed limit ${MAX_TOPOLOGY_REFERENCES}`);

/**
 * Go's `proximity.AssignNears`: marks siblings that are not connected but share an outside
 * neighbour as near, so placement keeps them together.
 */
export function assignNears(
  ctx: RunContext,
  graph: Graph,
  root: Node | undefined,
  abductions: readonly (EdgeAbduction | undefined)[]
): void {
  assignNearsWithWorkLimit(ctx, graph, root, abductions, MAX_ENGINE_WORK_UNITS);
}

/** The near sets `assignNearsWithWorkLimit` replaces, and the references it has counted. */
class NearReplacements {
  readonly replacement = new Map<Node, Set<Node>>();
  references = 0;

  constructor(private readonly guard: WorkGuard) {}

  /** Go's `mutableNears` closure. */
  mutable(node: Node): Set<Node> {
    const existing = this.replacement.get(node);
    if (existing !== undefined) return existing;
    if (node.nears.size > MAX_TOPOLOGY_REFERENCES - this.references) throw referencesExceeded();
    this.references += node.nears.size;
    const replacement = new Set<Node>();
    for (const near of node.nears) {
      this.guard.step();
      replacement.add(near);
    }
    this.replacement.set(node, replacement);
    return replacement;
  }

  /** Adds `other` to `nears` if it is new, counting the reference. */
  add(nears: Set<Node>, other: Node): void {
    if (nears.has(other)) return;
    if (this.references >= MAX_TOPOLOGY_REFERENCES) throw referencesExceeded();
    nears.add(other);
    this.references++;
  }
}

/** Go's `shallowEnd` closure: a direct child or a top-level endpoint. */
function shallowEnd(node: Node | undefined, root: Node | undefined): boolean {
  if (node === undefined) return true;
  const parent = ancestryParent(node);
  return parent === undefined || parent === root;
}

/** The uncle and the child of root that one abduction connects, if any. */
function abductionUncle(
  abduction: EdgeAbduction,
  children: readonly Node[],
  root: Node | undefined,
  guard: WorkGuard
): { uncle: Node | undefined; connected: Node | undefined } {
  const originallyFrom = groupVessel(abduction.originallyFrom);
  const originallyTo = groupVessel(abduction.originallyTo);
  const shallow = shallowEnd(originallyFrom, root) && shallowEnd(originallyTo, root);
  for (const node of children) {
    guard.step();
    let fromDescendant = node === originallyFrom;
    let toDescendant = node === originallyTo;
    if (!shallow) {
      fromDescendant = isDescendantOf(originallyFrom, node, guard);
      toDescendant = isDescendantOf(originallyTo, node, guard);
    }
    if (fromDescendant) return { uncle: abduction.currentTo, connected: node };
    if (toDescendant) return { uncle: abduction.currentFrom, connected: node };
  }
  return { uncle: undefined, connected: undefined };
}

/** The first loop of `assignNearsWithWorkLimit`: each uncle's connected children. */
function collectUncles(
  graph: Graph,
  root: Node | undefined,
  abductions: readonly (EdgeAbduction | undefined)[],
  guard: WorkGuard
): Map<Node, Set<Node>> {
  const uncles = new Map<Node, Set<Node>>();
  const children = graph.containers.get(root) ?? [];
  for (const abduction of abductions) {
    guard.step();
    if (abduction === undefined) {
      throw new InvariantError('nil edge abduction while assigning nears');
    }
    if (children.length < 2 || abductions.length < 2) continue;
    const { uncle, connected } = abductionUncle(abduction, children, root, guard);
    if (uncle !== undefined && connected !== undefined) {
      let set = uncles.get(uncle);
      if (set === undefined) {
        set = new Set();
        uncles.set(uncle, set);
      }
      set.add(connected);
    }
  }
  return uncles;
}

/** Go's `hasConnection` closure. */
function hasConnection(node: Node, other: Node, guard: WorkGuard): boolean {
  for (const edge of node.edges) {
    guard.step();
    if (adjacent(node, edge) === other) return true;
  }
  return false;
}

/** Pairs the children of one uncle that are not connected yet. */
function pairUncleNodes(nodes: readonly Node[], nears: NearReplacements, guard: WorkGuard): void {
  for (let i = 0; i < nodes.length; i++) {
    const first = nodes[i] as Node;
    for (const second of nodes.slice(i + 1)) {
      guard.step();
      if (first.hierarchy !== undefined || second.hierarchy !== undefined) continue;
      if (hasConnection(first, second, guard)) continue;
      const firstNears = nears.mutable(first);
      const secondNears = nears.mutable(second);
      nears.add(firstNears, second);
      nears.add(secondNears, first);
    }
  }
}

/** Go's `assignNearsWithWorkLimit`. The near sets change only once every check has passed. */
export function assignNearsWithWorkLimit(
  ctx: RunContext,
  graph: Graph,
  root: Node | undefined,
  abductions: readonly (EdgeAbduction | undefined)[],
  workLimit: number
): void {
  const guard = new WorkGuard('AssignNears', workLimit, ctx.renderBudget ?? graph.renderBudget);
  const uncles = collectUncles(graph, root, abductions, guard);

  const orderedUncles: Node[] = [];
  for (const uncle of uncles.keys()) {
    guard.step();
    orderedUncles.push(uncle);
  }
  sortNodesById(orderedUncles);

  const nears = new NearReplacements(guard);
  for (const uncle of orderedUncles) {
    const nodes: Node[] = [];
    for (const node of uncles.get(uncle) as Set<Node>) {
      guard.step();
      nodes.push(node);
    }
    sortNodesById(nodes);
    if (nodes.length === 1) continue;
    pairUncleNodes(nodes, nears, guard);
  }

  // Go keeps the original sets to restore them when the commit below fails; without
  // cancellation (its `guard.Finish` only polls the context) it cannot fail.
  const commitOrder = [...nears.replacement.keys()];
  sortNodesById(commitOrder);
  for (const node of commitOrder) {
    node.nears = nears.replacement.get(node) as Set<Node>;
  }
}

/** Go's `groupVessel`: the vessel of the node's cluster or sequence, else the node. */
export function groupVessel(node: Node | undefined): Node | undefined {
  if (node === undefined) return undefined;
  if (node.cluster !== undefined) return node.cluster.vessel;
  if (node.sequence !== undefined) return node.sequence.vessel;
  return node;
}

/**
 * Go's `proximity.isDescendantOf`: one unit per step of the walk. Unlike `layoutgraph`'s, it
 * charges a guard and a root ancestor matches only an unset descendant.
 */
function isDescendantOf(
  descendant: Node | undefined,
  ancestor: Node | undefined,
  guard: WorkGuard
): boolean {
  let current = descendant;
  for (;;) {
    guard.step();
    if (current === ancestor) return true;
    if (current === undefined) return false;
    if (current.container !== undefined) current = current.container;
    else if (current.cluster !== undefined) current = current.cluster.vessel;
    else if (current.sequence !== undefined) current = current.sequence.vessel;
    else current = undefined;
  }
}
