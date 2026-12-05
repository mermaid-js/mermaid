// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go (d2 411e9ce52): the
// port questions of route search (`usedPorts`, `centerSymmetricalPorts`, `tablePorts`,
// `blockPortsOutside`, `markAdjacentNodes`, `isUndesirableClusterArrangement`,
// `clusterHasDesirableArrangementTo`). See ovg-edge-router.ts.
//
// Go's `map[geo.Point]bool` sets are `PointMap<true>` here, keyed by value.

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { COLUMN, isActiveCluster, ROW } from '../layoutgraph/cluster.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { adjacent, orientation } from '../layoutgraph/node-geometry.ts';
import { mirroredPorts } from '../layoutgraph/routing-access.ts';
import { portIndices } from '../nodeshape/ports.ts';
import { tablePortIndex } from '../nodeshape/table.ts';
import { PointMap } from './ovg.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import type { OVGNode } from './ovg-node.ts';

/** Go's `map[geo.Point]bool`, as a set of points. */
export type PointSet = PointMap<true>;

/** The ports the routes at an edge's ends already use. */
export interface UsedPorts {
  readonly sourcePortsUsed: PointSet;
  readonly targetPortsUsed: PointSet;
  /** The ports of routes between the same two nodes, in the same direction. */
  readonly duplicateSourcePortsUsed: PointSet;
  readonly duplicateTargetPortsUsed: PointSet;
  /** The ports routes from (or to) the other members of a cluster share. */
  readonly sharedClusterSourcePortsUsed: PointSet;
  readonly sharedClusterTargetPortsUsed: PointSet;
}

/** Marks the first port of `ports` that is `routeNode`, a step for each port tried. */
function markPort(
  router: OVGEdgeRouter,
  ports: readonly OVGNode[],
  routeNode: OVGNode,
  into: PointSet
): void {
  for (const portNode of ports) {
    router.work.step();
    if (routeNode === portNode) {
      into.set(portNode.point, true);
      return;
    }
  }
}

/** The edge's ends, the route at one of them, and the sets the route adds to. */
export interface UsedPortsScan {
  readonly gSource: Node;
  readonly gTarget: Node;
  readonly sourceClusterNodes: ReadonlyMap<Node, boolean>;
  readonly targetClusterNodes: ReadonlyMap<Node, boolean>;
  readonly undesirableClusterArrangement: boolean;
  readonly used: UsedPorts;
}

function addRoutePorts(
  router: OVGEdgeRouter,
  s: UsedPortsScan,
  route: { gEdge: Edge; ovgNodes: OVGNode[]; fromPort: Point; toPort: Point }
): void {
  const { gSource, gTarget, used } = s;
  const e = route.gEdge;
  if (e.from !== gSource && e.to !== gSource && e.from !== gTarget && e.to !== gTarget) return;
  if (e.from === gSource && e.to === gTarget) {
    used.duplicateSourcePortsUsed.set(route.fromPort, true);
    used.duplicateTargetPortsUsed.set(route.toPort, true);
  }
  // Toward a cluster, a port the other members' routes do not share costs extra, which makes
  // cluster routes share ports (ClusterPortSharing step 1).
  if (!s.undesirableClusterArrangement) {
    if (e.to === gTarget && s.sourceClusterNodes.has(e.from)) {
      used.sharedClusterTargetPortsUsed.set(route.toPort, true);
    }
    if (e.from === gSource && s.targetClusterNodes.has(e.to)) {
      used.sharedClusterSourcePortsUsed.set(route.fromPort, true);
    }
  }
  const sourcePorts = router.ovg.ports.get(gSource) ?? [];
  const targetPorts = router.ovg.ports.get(gTarget) ?? [];
  for (const routeNode of route.ovgNodes) {
    router.work.step();
    markPort(router, sourcePorts, routeNode, used.sourcePortsUsed);
    markPort(router, targetPorts, routeNode, used.targetPortsUsed);
  }
}

/** Go's `usedPorts`: what the routes through the source and target centers use. */
export function usedPorts(
  router: OVGEdgeRouter,
  scan: Omit<UsedPortsScan, 'used'>,
  source: OVGNode,
  target: OVGNode
): UsedPorts {
  const used: UsedPorts = {
    sourcePortsUsed: new PointMap(),
    targetPortsUsed: new PointMap(),
    duplicateSourcePortsUsed: new PointMap(),
    duplicateTargetPortsUsed: new PointMap(),
    sharedClusterSourcePortsUsed: new PointMap(),
    sharedClusterTargetPortsUsed: new PointMap(),
  };
  const s: UsedPortsScan = { ...scan, used };
  for (const node of [source, target]) {
    router.work.step();
    // A route may be seen twice; it only sets members of sets.
    for (const route of router.index.routesAtNode(node)) {
      router.work.step();
      addRoutePorts(router, s, route);
    }
  }
  return used;
}

/** The ports of `node` whose mirrored port is used. */
function symmetricalPorts(
  router: OVGEdgeRouter,
  node: Node,
  used: PointSet,
  into: Set<OVGNode>
): void {
  const mirrors = new PointMap<Point>();
  for (const [port, mirror] of mirroredPorts(node)) mirrors.set(port, mirror);
  for (const port of router.ovg.ports.get(node) ?? []) {
    router.work.step();
    const mirrored = mirrors.get(port.point);
    if (mirrored !== undefined && used.get(mirrored) !== undefined) into.add(port);
  }
}

/**
 * Go's `centerSymmetricalPorts`: the ports whose mirrored port is used; a route out of one
 * looks symmetrical with the route through its mirror.
 */
export function centerSymmetricalPorts(
  router: OVGEdgeRouter,
  gSource: Node,
  gTarget: Node,
  used: UsedPorts
): Set<OVGNode> {
  const ports = new Set<OVGNode>();
  router.work.reserveSum(
    router.ovg.ports.get(gSource)?.length ?? 0,
    router.ovg.ports.get(gTarget)?.length ?? 0
  );
  symmetricalPorts(router, gSource, used.sourcePortsUsed, ports);
  symmetricalPorts(router, gTarget, used.targetPortsUsed, ports);
  return ports;
}

/** A table's ports of one column, on the given sides. */
function columnPorts(
  router: OVGEdgeRouter,
  node: Node,
  columnIndex: number,
  orientations: readonly Orientation[]
): Set<OVGNode> {
  const ports = new Set<OVGNode>();
  for (const o of orientations) {
    // Deriving the port index scans the node's edges for loop offsets first.
    router.work.add(node.edges.length + 1);
    const portIndex =
      tablePortIndex(node.shape, o, columnIndex) ?? portIndices(node.shape, o)[columnIndex];
    const port = portIndex === undefined ? undefined : router.ovg.ports.get(node)?.[portIndex];
    // Go's index panics here.
    if (port === undefined) throw new GoPanic(`TALA column ${columnIndex} has no port`);
    ports.add(port);
  }
  return ports;
}

const LEFT_TO_RIGHT: readonly [readonly Orientation[], readonly Orientation[]] = [
  [Orientation.Right],
  [Orientation.Left],
];
const RIGHT_TO_LEFT: readonly [readonly Orientation[], readonly Orientation[]] = [
  [Orientation.Left],
  [Orientation.Right],
];
const BOTH_SIDES: readonly [readonly Orientation[], readonly Orientation[]] = [
  [Orientation.Right, Orientation.Left],
  [Orientation.Right, Orientation.Left],
];
const NO_SIDES: readonly [readonly Orientation[], readonly Orientation[]] = [[], []];

const FACING_TABLE_SIDES: Partial<
  Record<Orientation, readonly [readonly Orientation[], readonly Orientation[]]>
> = {
  [Orientation.Left]: LEFT_TO_RIGHT,
  [Orientation.TopLeft]: LEFT_TO_RIGHT,
  [Orientation.BottomLeft]: LEFT_TO_RIGHT,
  [Orientation.Right]: RIGHT_TO_LEFT,
  [Orientation.TopRight]: RIGHT_TO_LEFT,
  [Orientation.BottomRight]: RIGHT_TO_LEFT,
};

/** The sides of source and target an edge between table columns leaves and enters by. */
function tableSides(
  source: Node,
  target: Node,
  facingPorts: boolean
): readonly [readonly Orientation[], readonly Orientation[]] {
  if (!facingPorts) return BOTH_SIDES;
  return FACING_TABLE_SIDES[orientation(source, target)] ?? NO_SIDES;
}

/**
 * Go's `tablePorts`: the ports of the edge's columns, on both sides of each table, or with
 * `facingPorts` on the facing sides only (none when the nodes overlap or are above each other).
 */
export function tablePorts(
  router: OVGEdgeRouter,
  edge: Edge,
  source: Node,
  target: Node,
  facingPorts: boolean
): { sourcePorts: Set<OVGNode> | undefined; targetPorts: Set<OVGNode> | undefined } {
  const [sourceSides, targetSides] = tableSides(source, target, facingPorts);
  const from = edge.fromTableColumnIndex;
  const to = edge.toTableColumnIndex;
  const sourcePorts =
    from === undefined ? undefined : columnPorts(router, source, from, sourceSides);
  const targetPorts = to === undefined ? undefined : columnPorts(router, target, to, targetSides);
  return { sourcePorts, targetPorts };
}

/** Go's `blockPortsOutside`: blocks every port of `node` that `allowed` does not hold. */
export function blockPortsOutside(
  router: OVGEdgeRouter,
  node: Node,
  allowed: ReadonlySet<OVGNode> | undefined,
  blocked: PointSet
): void {
  for (const port of router.ovg.ports.get(node) ?? []) {
    router.work.step();
    if (allowed?.has(port) !== true) blocked.set(port.point, true);
  }
}

/** Go's `markAdjacentNodes`: adds every neighbour of `node` to `into`. */
export function markAdjacentNodes(
  router: OVGEdgeRouter,
  node: Node,
  into: Map<Node, boolean>
): void {
  for (const e of node.edges) {
    router.work.step();
    into.set(adjacent(node, e), true);
  }
}

/**
 * Go's `clusterHasDesirableArrangementTo`: a row cluster lies above or below `node`, a column
 * cluster beside it. An inactive cluster's vessel may be stale, so its first and last members
 * bound it.
 */
export function clusterHasDesirableArrangementTo(cluster: Cluster, node: Node): boolean {
  let bounds: Node = cluster.vessel;
  if (!isActiveCluster(cluster)) {
    const first = cluster.nodes[0] as Node;
    const last = cluster.nodes[cluster.nodes.length - 1] as Node;
    const topLeft = { ...(first.topLeft as Point) };
    const lastTopLeft = last.topLeft as Point;
    const bottomRight = { x: lastTopLeft.x + last.width, y: lastTopLeft.y + last.height };
    bounds = newNode(0, bottomRight.x - topLeft.x, bottomRight.y - topLeft.y);
    bounds.topLeft = topLeft;
  }
  const o = orientation(bounds, node);
  if (o === Orientation.Top || o === Orientation.Bottom) return cluster.arrangement === ROW;
  if (o === Orientation.Left || o === Orientation.Right) return cluster.arrangement === COLUMN;
  return false;
}

/**
 * Go's `isUndesirableClusterArrangement`: an end's cluster is not arranged for this edge (a
 * column of members above the other end), so it is routed as if it were not a cluster.
 */
export function isUndesirableClusterArrangement(gSource: Node, gTarget: Node): boolean {
  if (
    gSource.cluster !== undefined &&
    !clusterHasDesirableArrangementTo(gSource.cluster, gTarget)
  ) {
    return true;
  }
  return (
    gTarget.cluster !== undefined && !clusterHasDesirableArrangementTo(gTarget.cluster, gSource)
  );
}
