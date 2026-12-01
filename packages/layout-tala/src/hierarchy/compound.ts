// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/compound.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/compound.go (d2 411e9ce52):
// `PlaceCompound`, `compoundBlock`, `compoundInterface` and `compoundEndpointOffset`. The
// ordering of the blocks' interfaces is in compound-order.ts. Go's
// `Validate(ctx, "PlaceCompound", g)` is the topology preflight, which #1479 ports.
//
// Its only caller is the engine's `CompoundCandidate` (compound_candidate.go), a proposal made
// after seed selection, which #1479 ports with seed selection.

import { isHorizontal } from '../geo/orientation-methods.ts';
import { Orientation } from '../geo/orientation.ts';
import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { GoRand } from '../go-rand/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { isSequenceVessel } from '../layoutgraph/graph-costs.ts';
import { addNewNodeToContainer, connect, direction, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { labelledNodesBoundingBox } from '../layoutgraph/node-fit.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import { translate } from '../layoutgraph/node-overlap.ts';
import { hierarchyLevel } from '../layoutgraph/node-routing.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { ensureTransactionWorkGuard } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { newGraphStateSnapshot, updateGraphState } from '../layoutgraph/transaction-state.ts';
import { restoreGraphState } from '../layoutgraph/transaction.ts';
import { MAX_GRAPH_SIZE } from '../limits/work.ts';
import type { WorkGuard } from '../limits/work.ts';
import { tableColumnPortValue } from '../nodeshape/table.ts';
import { compoundConnected, orderCompoundInterfaces } from './compound-order.ts';
import { countEdgeDirection } from './discovery-checks.ts';
import { build } from './discovery.ts';
import { candidates } from './eligibility.ts';
import { place } from './placement.ts';
import { validate } from '../layoutgraph/topology-preflight.ts';

// One connected outer graph of rigid blocks: separate outer components must not be expanded
// into one another before routing.
const MAX_COMPOUND_BLOCKS = 64;
const MAX_COMPOUND_INTERFACES = 256;

/** Go's `compoundBlock`: a top-level node, its proxy in the outer graph and its members. */
export interface CompoundBlock {
  original: Node;
  proxy: Node;
  members: Node[];
}

/**
 * Go's `compoundInterface`: an edge between two blocks. The offsets, relative to each block,
 * keep the order of the real endpoints; they are projected onto the facing sides later.
 */
export interface CompoundInterface {
  from: CompoundBlock;
  to: CompoundBlock;
  fromOffset: Point;
  toOffset: Point;
}

function placedTopLeft(node: Node): Point {
  if (node.topLeft === undefined) throw new GoPanic('TALA compound block is not placed');
  return node.topLeft;
}

/** One proxy for each top-level node, in a graph of their own. */
function makeBlocks(g: Graph, guard: WorkGuard): { proxy: Graph; blocks: CompoundBlock[] } {
  const proxy = newGraph();
  if (g.renderBudget !== undefined) proxy.renderBudget = g.renderBudget;
  proxy.directions.set(undefined, direction(g, undefined));
  const blocks: CompoundBlock[] = [];
  for (const root of g.containers.get(undefined) ?? []) {
    guard.step();
    const n = newNode(root.id, root.width, root.height);
    n.topLeft = copyPoint(placedTopLeft(root));
    addNewNodeToContainer(proxy, undefined, n);
    blocks.push({ original: root, proxy: n, members: [] });
  }
  return { proxy, blocks };
}

/** Each node's block, or `undefined` when a node cannot be part of a rigid block. */
function blockOwners(
  g: Graph,
  blocks: readonly CompoundBlock[],
  guard: WorkGuard
): Map<Node, CompoundBlock> | undefined {
  const byRoot = new Map<Node, CompoundBlock>(blocks.map((block) => [block.original, block]));
  const owner = new Map<Node, CompoundBlock>();
  for (const node of g.nodes) {
    guard.step();
    // Pinned nodes and active grouping vessels are not rigid-block input.
    if (node.fixedTopLeft !== undefined || isSequenceVessel(g, node) || node.isClusterVessel) {
      return undefined;
    }
    let root = node;
    while (root.container !== undefined) {
      guard.step();
      root = root.container;
    }
    const block = byRoot.get(root);
    if (block === undefined) return undefined;
    block.members.push(node);
    owner.set(node, block);
  }
  // Trees must be back among the nodes; a sentinel may be an authored node.
  for (const node of g.nodeToTree.keys()) {
    guard.step();
    if (!owner.has(node)) return undefined;
  }
  return owner;
}

/**
 * The outer edges, joined in the proxy graph, and whether some block has an edge inside it;
 * `undefined` when an edge leaves the blocks or there are too many.
 */
function collectInterfaces(
  g: Graph,
  proxy: Graph,
  owner: ReadonlyMap<Node, CompoundBlock>,
  guard: WorkGuard
): { interfaces: CompoundInterface[]; detailed: boolean } | undefined {
  const interfaces: CompoundInterface[] = [];
  let detailed = false;
  for (const edge of g.edges) {
    guard.step();
    const from = owner.get(edge.from);
    const to = owner.get(edge.to);
    if (from === undefined || to === undefined) return undefined;
    if (from === to) {
      detailed = detailed || (from.original.isContainer && edge.from !== edge.to);
      continue;
    }
    if (interfaces.length === MAX_COMPOUND_INTERFACES) return undefined;
    const e = connect(proxy, from.proxy, to.proxy);
    e.id = edge.id;
    e.sourceArrowhead = edge.sourceArrowhead;
    e.targetArrowhead = edge.targetArrowhead;
    if (edge.label !== undefined) e.label = { ...edge.label };
    interfaces.push({
      from,
      to,
      fromOffset: compoundEndpointOffset(edge.from, from.original, edge.fromTableColumnIndex),
      toOffset: compoundEndpointOffset(edge.to, to.original, edge.toTableColumnIndex),
    });
  }
  return { interfaces, detailed };
}

/** Ranks the proxy graph alone; `false` when the result has no directed backbone. */
function rankProxy(proxy: Graph, guard: WorkGuard): boolean {
  // The compactness heuristics for ordinary nodes do not decide whether moving these opaque
  // blocks helps; the caller compares the finished routes.
  const discovery = { skipDirectedSplitJoins: false, usedDirectedSplitJoin: false };
  const outer = build(discovery, proxy, true, candidates(proxy), undefined);
  if (outer === undefined) return false;
  const { forward, backOrNeutral } = countEdgeDirection(outer, proxy);
  if (outer.levelCount < 2 || forward === 0 || forward < 1.5 * backOrNeutral) return false;
  for (const node of proxy.nodes) {
    guard.step();
    node.hierarchy = outer;
  }
  return true;
}

/** Moves every block's members to its proxy's place; the blocks form one new hierarchy. */
function applyPlan(g: Graph, blocks: readonly CompoundBlock[], tl: Point, guard: WorkGuard): void {
  const originalBounds = labelledNodesBoundingBox(g.containers.get(undefined) ?? [], true);
  if (originalBounds === undefined) throw new GoPanic('TALA compound block is not placed');
  const originalTL = originalBounds.tl;
  const h = newHierarchy();
  h.levelCount = (blocks[0] as CompoundBlock).proxy.hierarchy?.levelCount ?? 0;
  for (const block of blocks) {
    guard.step();
    const proxyTL = placedTopLeft(block.proxy);
    const blockTL = placedTopLeft(block.original);
    const dx = proxyTL.x - tl.x + originalTL.x - blockTL.x;
    const dy = proxyTL.y - tl.y + originalTL.y - blockTL.y;
    for (const member of block.members) {
      guard.step();
      translate(member, dx, dy);
    }
    // Only the block joins the outer hierarchy; its descendants keep theirs.
    block.original.hierarchy?.levels.delete(block.original);
    block.original.hierarchy = h;
    h.levels.set(block.original, hierarchyLevel(block.proxy));
  }
}

/**
 * Go's `hierarchy.PlaceCompound`: lays the outer flow of detailed containers out as rigid
 * blocks, after their insides are placed and before routing, keeping every inner coordinate
 * relative to its container. Returns whether it changed the graph. The caller compares the
 * finished result with ordinary placement: this is a proposal, not an improvement.
 */
export function placeCompound(ctx: RunContext, g: Graph, random: GoRand | undefined): boolean {
  validate('PlaceCompound', g);
  const top = g.containers.get(undefined)?.length ?? 0;
  if (top < 3 || top > MAX_COMPOUND_BLOCKS) return false;
  const guard = ensureTransactionWorkGuard(ctx);
  const { proxy, blocks } = makeBlocks(g, guard);
  const owner = blockOwners(g, blocks, guard);
  if (owner === undefined) return false;
  const collected = collectInterfaces(g, proxy, owner, guard);
  if (collected?.detailed !== true) return false;
  if (!compoundConnected(blocks, collected.interfaces)) return false;
  if (!rankProxy(proxy, guard)) return false;
  place(ctx, proxy, undefined, random);
  const horizontal = isHorizontal(direction(proxy, undefined));
  orderCompoundInterfaces(blocks, collected.interfaces, horizontal, guard);
  const bounds = labelledNodesBoundingBox(proxy.nodes, true);
  if (bounds === undefined) throw new GoPanic('TALA compound proxy is not placed');
  const { tl, br } = bounds;
  if (br.x - tl.x > MAX_GRAPH_SIZE || br.y - tl.y > MAX_GRAPH_SIZE) return false;
  // Planning is isolated; the snapshot keeps the moves atomic.
  const state = newGraphStateSnapshot({ captureTopology: true, captureEdgeRoutes: true });
  updateGraphState(state, g, guard);
  try {
    applyPlan(g, blocks, tl, guard);
  } catch (error) {
    restoreGraphState(g, state);
    throw error;
  }
  return true;
}

/**
 * Go's `compoundEndpointOffset`: where an edge meets its block, relative to the block and
 * clamped to it: the endpoint's centre, or a table column's right port.
 */
export function compoundEndpointOffset(
  endpoint: Node,
  block: Node,
  column: number | undefined
): Point {
  let point = center(endpoint);
  if (column !== undefined) {
    const port = tableColumnPortValue(endpoint.shape, Orientation.Right, column);
    if (port !== undefined) point = port;
  }
  const blockTL = placedTopLeft(block);
  return {
    x: Math.max(0, Math.min(block.width, point.x - blockTL.x)),
    y: Math.max(0, Math.min(block.height, point.y - blockTL.y)),
  };
}
