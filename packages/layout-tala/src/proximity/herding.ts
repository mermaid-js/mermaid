// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/proximity/herding.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/proximity/herding.go (d2 411e9ce52):
// `AssignHerds`, `connectedHerds`, `ApplyVirally`, `CanUseBothSides`, `GroupSheep`,
// `descendantOf` and `SyncHerdFences`.

import { getOpposite, isHorizontal, isVertical } from '../geo/orientation-methods.ts';
import { Orientation } from '../geo/orientation.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { InvariantError } from '../invariant/errors.ts';
import { boundingBox } from '../layoutgraph/bounds.ts';
import { COLUMN, ROW } from '../layoutgraph/cluster.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { HerdAssignment, Node } from '../layoutgraph/node.ts';
import { orientationToString } from '../geo/orientation-string.ts';
import {
  copyHerdAssignment,
  newHerdAssignment,
  oppositeSidePairCount,
  pairOppositeSide,
  pairSameSide,
  sameSidePairCount,
} from '../layoutgraph/herding.ts';
import { nodeDebugId } from '../layoutgraph/node-placement-access.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { sortFunc } from '../xsort/index.ts';
import { groupVessel } from './nears.ts';

/** Go's `GroupSheep` result: root's children by uncle, and each child's cousins by uncle. */
export interface Sheep {
  grouped: Map<Node, Node[]>;
  cousins: Map<Node, Map<Node, Node[]>>;
}

/** Go's `herdComponent`. */
interface HerdComponent {
  nodes: Node[];
  uncles: Node[];
}

/**
 * Go's `proximity.AssignHerds`: chooses one container side for siblings whose outside cousins
 * should stay reachable during placement.
 */
export function assignHerds(
  ctx: RunContext,
  graph: Graph,
  root: Node | undefined,
  abductions: readonly (EdgeAbduction | undefined)[]
): void {
  const { grouped, cousins } = groupSheep(ctx, graph, root, abductions);
  const uncleOrder: Node[] = [];
  for (const [uncle, nodes] of grouped) {
    if (nodes.length <= 1) {
      grouped.delete(uncle);
      cousins.delete(uncle);
    } else {
      uncleOrder.push(uncle);
    }
  }
  sortFunc(uncleOrder, (a, b) => compareEntityIds(a.id, b.id));

  const components = connectedHerds(uncleOrder, grouped);
  const unbiased = { side: 0 };
  for (const component of components) {
    assignComponent(graph, component, grouped, cousins, unbiased);
  }
  applyVirally(ctx, uncleOrder, grouped);

  for (const uncle of uncleOrder) {
    for (const node of grouped.get(uncle) ?? []) {
      if (node.herdAssignment !== undefined && node.isClusterVessel) {
        alignClusterArrangement(graph, node, node.herdAssignment.orientation);
      }
    }
  }
}

/** The arrangement of a herded vessel's cluster follows its side. */
function alignClusterArrangement(graph: Graph, node: Node, orientation: Orientation): void {
  const vertical = orientation === Orientation.Top || orientation === Orientation.Bottom;
  const horizontal = orientation === Orientation.Left || orientation === Orientation.Right;
  if (!vertical && !horizontal) return;
  // Go reads the cluster only here, and panics when the vessel has none.
  const cluster = graph.clusters.get(node);
  if (cluster === undefined) {
    throw new GoPanic(`TALA cluster vessel ${String(node.id)} has no cluster`);
  }
  if (vertical && cluster.arrangement === COLUMN) cluster.arrangement = ROW;
  else if (horizontal && cluster.arrangement === ROW) cluster.arrangement = COLUMN;
}

/** The children of a herding uncle; Go fails on an uncle without any. */
function uncleChildren(graph: Graph, uncle: Node): Node[] {
  const children = graph.containers.get(uncle) ?? [];
  if (children.length === 0) {
    throw new InvariantError(`herding uncle ${nodeDebugId(uncle)} has no children`);
  }
  return children;
}

/** The sides a connected herd may still use, and the side its first placed cousin prefers. */
interface SideChoice {
  sides: Orientation[];
  preferred: Orientation;
}

/** Part of Go's `AssignHerds`: narrows the herd's sides by one placed cousin. */
function narrowByCousin(choice: SideChoice, uncle: Node, cousin: Node): void {
  const assignment = cousin.herdAssignment;
  if (assignment === undefined) return;
  const orientation = assignment.orientation;
  if (!isHorizontal(orientation) && !isVertical(orientation)) {
    throw new InvariantError(`cousin ${nodeDebugId(cousin)} has an invalid herd orientation`);
  }
  const bothSides = canUseBothSides(uncle, orientation);
  const opposite = getOpposite(orientation);
  choice.sides = choice.sides.filter(
    (side) => side === opposite || (bothSides && side === orientation)
  );
  if (choice.preferred !== Orientation.NONE) return;
  choice.preferred = opposite;
  if (bothSides && sameSidePairCount(assignment) < oppositeSidePairCount(assignment)) {
    choice.preferred = orientation;
  }
}

/**
 * Part of Go's `AssignHerds`. Overlapping groups describe a single equality constraint: every
 * member must use the same side. Choose that side only after intersecting all placed cousins'
 * available sides, so a later uncle cannot change one member and invalidate an earlier group.
 */
function componentSides(
  graph: Graph,
  component: HerdComponent,
  grouped: Map<Node, Node[]>,
  cousins: Map<Node, Map<Node, Node[]>>
): SideChoice {
  const choice: SideChoice = {
    sides: [Orientation.Top, Orientation.Right, Orientation.Bottom, Orientation.Left],
    preferred: Orientation.NONE,
  };
  for (const uncle of component.uncles) {
    const children = uncleChildren(graph, uncle);
    if ((children[0] as Node).topLeft === undefined) continue;
    for (const { cousin } of cousinPairs(grouped, cousins, uncle)) {
      narrowByCousin(choice, uncle, cousin);
    }
  }
  return choice;
}

/** The loop body of `AssignHerds` for one connected herd. */
function assignComponent(
  graph: Graph,
  component: HerdComponent,
  grouped: Map<Node, Node[]>,
  cousins: Map<Node, Map<Node, Node[]>>,
  unbiased: { side: number }
): void {
  const { sides, preferred: first } = componentSides(graph, component, grouped, cousins);
  if (sides.length === 0) {
    // Herding is a placement preference. Cousins on incompatible sides can make that
    // preference impossible for a valid graph; then the whole connected herd places freely.
    for (const node of component.nodes) node.herdAssignment = undefined;
    return;
  }
  let preferred = first;
  if (preferred === Orientation.NONE) {
    preferred = sides[unbiased.side % sides.length] as Orientation;
    unbiased.side++;
  } else if (!sides.includes(preferred)) {
    preferred = sides[0] as Orientation;
  }
  for (const node of component.nodes) {
    const assignment = newHerdAssignment();
    assignment.orientation = preferred;
    node.herdAssignment = assignment;
  }
  // Pair counts influence later herds, so record only the final choice.
  pairComponent(graph, component, grouped, cousins, preferred);
}

function pairComponent(
  graph: Graph,
  component: HerdComponent,
  grouped: Map<Node, Node[]>,
  cousins: Map<Node, Map<Node, Node[]>>,
  preferred: Orientation
): void {
  for (const uncle of component.uncles) {
    const first = (graph.containers.get(uncle) ?? [])[0];
    if (first === undefined) throw new GoPanic('TALA herding uncle has no children');
    if (first.topLeft === undefined) continue;
    for (const { node, cousin } of cousinPairs(grouped, cousins, uncle)) {
      if (cousin.herdAssignment === undefined) continue;
      const own = node.herdAssignment as HerdAssignment;
      if (preferred === cousin.herdAssignment.orientation) {
        pairSameSide(own, uncle);
        pairSameSide(cousin.herdAssignment, uncle);
      } else {
        pairOppositeSide(own, uncle);
        pairOppositeSide(cousin.herdAssignment, uncle);
      }
    }
  }
}

/** Each grouped node of `uncle` with each of its cousins, in Go's nested loop order. */
function cousinPairs(
  grouped: Map<Node, Node[]>,
  cousins: Map<Node, Map<Node, Node[]>>,
  uncle: Node
): { node: Node; cousin: Node }[] {
  const pairs: { node: Node; cousin: Node }[] = [];
  for (const node of grouped.get(uncle) ?? []) {
    for (const cousin of cousins.get(uncle)?.get(node) ?? []) pairs.push({ node, cousin });
  }
  return pairs;
}

/** What `connectedHerds` has seen. */
interface HerdSearch {
  herds: Map<Node, Node[]>;
  byNode: Map<Node, Node[]>;
  seenUncles: Set<Node>;
  seenNodes: Set<Node>;
}

/** Adds every node of the component's uncles, and the uncles of those nodes, until none is new. */
function growComponent(search: HerdSearch, component: HerdComponent): void {
  // The list grows while it is walked, as Go's indexed loop walks it.
  for (const uncle of component.uncles) {
    for (const node of search.herds.get(uncle) ?? []) {
      if (search.seenNodes.has(node)) continue;
      search.seenNodes.add(node);
      component.nodes.push(node);
      for (const related of search.byNode.get(node) ?? []) {
        if (search.seenUncles.has(related)) continue;
        search.seenUncles.add(related);
        component.uncles.push(related);
      }
    }
  }
}

/** Go's `connectedHerds`: joins groups that share a node, in a fixed order. */
function connectedHerds(herdOrder: readonly Node[], herds: Map<Node, Node[]>): HerdComponent[] {
  const byNode = new Map<Node, Node[]>();
  for (const uncle of herdOrder) {
    for (const node of herds.get(uncle) ?? []) {
      const uncles = byNode.get(node);
      if (uncles === undefined) byNode.set(node, [uncle]);
      else uncles.push(uncle);
    }
  }
  const search: HerdSearch = { herds, byNode, seenUncles: new Set(), seenNodes: new Set() };
  const components: HerdComponent[] = [];
  for (const uncle of herdOrder) {
    if (search.seenUncles.has(uncle)) continue;
    const component: HerdComponent = { nodes: [], uncles: [uncle] };
    search.seenUncles.add(uncle);
    growComponent(search, component);
    components.push(component);
  }
  return components;
}

/** Go's `proximity.ApplyVirally`: spreads each known herd side through its groups, in order. */
export function applyVirally(
  _ctx: RunContext,
  herdOrder: readonly Node[],
  herds: Map<Node, Node[]>
): void {
  for (;;) {
    let end = true;
    for (const uncle of herdOrder) {
      if (spreadHerd(herds.get(uncle) ?? [])) end = false;
    }
    if (end) return;
  }
}

/** Part of Go's `ApplyVirally`: one group takes its first known side; whether any node took it. */
function spreadHerd(nodes: readonly Node[]): boolean {
  const assignment = nodes.find(
    (node) =>
      node.herdAssignment !== undefined && node.herdAssignment.orientation !== Orientation.NONE
  )?.herdAssignment;
  if (assignment === undefined) return false;
  let spread = false;
  for (const node of nodes) {
    if (node.herdAssignment === undefined) {
      spread = true;
      node.herdAssignment = copyHerdAssignment(assignment);
    } else if (
      node.herdAssignment.orientation !== Orientation.NONE &&
      node.herdAssignment.orientation !== assignment.orientation
    ) {
      throw new InvariantError(
        `node ${nodeDebugId(node)} has herd orientation ${orientationToString(node.herdAssignment.orientation)}; expected ${orientationToString(assignment.orientation)}`
      );
    }
  }
  return spread;
}

/**
 * Go's `proximity.CanUseBothSides`: `node` is long enough across `orientation` to hold herd
 * members on both parallel sides.
 */
export function canUseBothSides(node: Node, orientation: Orientation): boolean {
  const isWide = node.width >= 2 * node.height;
  const isTall = node.height >= 2 * node.width;
  return (
    ((orientation === Orientation.Top || orientation === Orientation.Bottom) && isWide) ||
    ((orientation === Orientation.Left || orientation === Orientation.Right) && isTall)
  );
}

/** A cousin an abduction reaches, and the endpoint it now has. */
interface FoundCousin {
  cousin: Node;
  current: Node | undefined;
}

/** The cousin an abduction connects `node` to, and the endpoint it now has. */
function abductionCousin(abduction: EdgeAbduction, node: Node): FoundCousin | undefined {
  const from = groupVessel(abduction.originallyFrom);
  const to = groupVessel(abduction.originallyTo);
  if (abduction.originallyTo !== undefined && (from === node || descendantOf(from, node))) {
    return reachedCousin(to, abduction.currentTo);
  }
  if (abduction.originallyFrom !== undefined && (to === node || descendantOf(to, node))) {
    return reachedCousin(from, abduction.currentFrom);
  }
  return undefined;
}

/** Part of Go's `GroupSheep`: the far end, unless it is gone or now ends on a plain node. */
function reachedCousin(
  cousin: Node | undefined,
  current: Node | undefined
): FoundCousin | undefined {
  if (current !== undefined && !isContainerNode(current)) return undefined;
  if (cousin === undefined || owningContainer(cousin) === undefined) return undefined;
  return { cousin, current };
}

/** Go's `GroupSheep` inner loop: climbs from the cousin to the level of `current`. */
function climbToCurrent(start: Node, current: Node | undefined): Node {
  let cousin: Node | undefined = start;
  while (owningContainer(cousin) !== current) {
    if (cousin.cluster !== undefined) cousin = cousin.cluster.vessel;
    else if (cousin.sequence !== undefined) cousin = cousin.sequence.vessel;
    else cousin = owningContainer(cousin);
    if (cousin === undefined) throw new GoPanic('TALA herding climbed past the root');
  }
  return cousin;
}

/**
 * Go's `proximity.GroupSheep`: root's children by their outside uncle, with the cousins that
 * make each group.
 */
export function groupSheep(
  _ctx: RunContext,
  graph: Graph,
  root: Node | undefined,
  abductions: readonly (EdgeAbduction | undefined)[]
): Sheep {
  const sheep: Sheep = { grouped: new Map(), cousins: new Map() };
  const used = abductions.map(() => false);
  for (const node of graph.containers.get(root) ?? []) {
    for (let i = 0; i < abductions.length; i++) {
      if (used[i] === true) continue;
      const abduction = abductions[i];
      if (abduction === undefined) throw new InvariantError('herding has a nil edge abduction');
      const found = abductionCousin(abduction, node);
      if (found === undefined) continue;
      used[i] = true;
      herdSheep(sheep, node, found);
    }
  }
  return sheep;
}

/** Part of Go's `GroupSheep`: files `node` and its cousin under the cousin's uncle. */
function herdSheep(sheep: Sheep, node: Node, found: FoundCousin): void {
  const cousin = climbToCurrent(found.cousin, found.current);
  const uncle = owningContainer(cousin);
  if (uncle === undefined || !isContainerNode(uncle)) return;
  let toCousin = sheep.cousins.get(uncle);
  if (toCousin === undefined) {
    toCousin = new Map();
    sheep.cousins.set(uncle, toCousin);
  }
  const list = toCousin.get(node);
  if (list !== undefined) {
    list.push(cousin);
    return;
  }
  const byUncle = sheep.grouped.get(uncle);
  if (byUncle === undefined) sheep.grouped.set(uncle, [node]);
  else byUncle.push(node);
  toCousin.set(node, [cousin]);
}

/** Go's `descendantOf`: `node` is `ancestor` or below it; every node is below the root. */
function descendantOf(node: Node | undefined, ancestor: Node | undefined): boolean {
  let current = node;
  while (current !== undefined) {
    if (current === ancestor) return true;
    if (current.container !== undefined) current = current.container;
    else if (current.cluster !== undefined) current = current.cluster.vessel;
    else if (current.sequence !== undefined) current = current.sequence.vessel;
    else current = undefined;
  }
  return ancestor === undefined;
}

/** Go's `proximity.SyncHerdFences`: moves each herd's fence to the graph's boundary now. */
export function syncHerdFences(graph: Graph): void {
  const bounds = boundingBox(graph);
  for (const node of graph.nodes) {
    if (node.herdAssignment === undefined || node.fixedTopLeft !== undefined) continue;
    const herd = node.herdAssignment;
    const orientation = herd.orientation;
    if (
      orientation !== Orientation.Top &&
      orientation !== Orientation.Bottom &&
      orientation !== Orientation.Left &&
      orientation !== Orientation.Right
    ) {
      continue;
    }
    // Go dereferences the corners here, and panics for a graph with an unplaced node.
    if (bounds === undefined) throw new GoPanic('TALA SyncHerdFences needs a placed graph');
    if (orientation === Orientation.Top) herd.val = bounds.tl.y;
    else if (orientation === Orientation.Bottom) herd.val = bounds.br.y;
    else if (orientation === Orientation.Left) herd.val = bounds.tl.x;
    else herd.val = bounds.br.x;
  }
}
