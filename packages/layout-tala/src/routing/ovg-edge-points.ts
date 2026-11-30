// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg.go (d2 411e9ce52): the points
// that edges, trees and tunnels add, `addEdgesNodes` with `addEdgeFillPoints`,
// `perimeterPoints`, `halfwayPoints`, `addTreeNodes` and `addTunnels`.

import { InvariantError } from '../invariant/errors.ts';
import { newPoint, copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import { getOpposite } from '../geo/orientation-methods.ts';
import { round } from '../go-math/mod.ts';
import type { Arrowhead } from '../layoutgraph/edge-style.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Hierarchy } from '../layoutgraph/hierarchy.ts';
import type { Node } from '../layoutgraph/node.ts';
import { orientation } from '../layoutgraph/node-geometry.ts';
import type { OVG } from './ovg.ts';
import {
  nearCounted,
  newOVGNearScan,
  newOVGPortView,
  unobstructedCounted,
} from './ovg-fastpath.ts';
import { fixedOverlapsForBuild, newOVGPortIndex } from './ovg-index.ts';
import { addPortMetadata, addPortOwner, isPortOf, newOVGNode, portOwners } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import type { OVGBuildGuard } from './ovg-resource.ts';
import { isSentinelEdgeSourceTree, treeEdgePathForBuild } from './tree-routes.ts';
import type { TreeEdgePath } from './tree-routes.ts';
import { buildTunnels } from './tunnel.ts';
import { OVERSHOOT_AMOUNT } from './tuning.ts';

/**
 * Go's `(*OVG).addEdgesNodes` and `addEdgeFillPoints`: for each edge that is not a loop and
 * not inside one routing hierarchy, points round and between its two ends, kept where they
 * are clear of nodes and see a port.
 */
export function addEdgesNodes(
  ovg: OVG,
  graph: Graph,
  hierarchies: ReadonlyMap<Node, Hierarchy>,
  guard: OVGBuildGuard
): void {
  const fixedOverlaps = fixedOverlapsForBuild(ovg, graph, graph.nodes, guard);
  const portIndex = newOVGPortIndex(ovg.ports, graph, fixedOverlaps, guard);
  const view = newOVGPortView(ovg, portIndex);
  const near = newOVGNearScan(graph.nodes);
  for (const edge of graph.edges) {
    guard.step();
    if (isLoop(edge)) continue;
    const group = hierarchies.get(edge.from);
    // The hierarchy already supplies lanes between these ends.
    if (group !== undefined && group === hierarchies.get(edge.to)) continue;
    const fillPoints = [
      ...perimeterPoints(ovg, edge.from, edge.to, guard),
      ...halfwayPoints(ovg, edge.from, edge.to, guard),
    ];
    for (const fillPoint of fillPoints) {
      // The stepped loop's two steps, pointNearGraphNode, then the port test.
      const [nearNode, scanned] = nearCounted(near, fillPoint);
      const units = scanned + 2;
      if (nearNode) {
        guard.stepN(units);
        continue;
      }
      const [unobstructed, more] = unobstructedCounted(
        view,
        fillPoint,
        portIndex.ownersByX.get(fillPoint.x),
        portIndex.ownersByY.get(fillPoint.y),
        1
      );
      guard.stepN(units + more);
      if (unobstructed) guard.addNode(ovg, newOVGNode(fillPoint));
    }
  }
}

/**
 * Go's `(*OVG).perimeterPoints`: on the box round both ends, overshot by 100, a point in line
 * with each port facing it, and the box's corners.
 */
export function perimeterPoints(
  ovg: OVG,
  node: Node,
  otherNode: Node,
  guard: OVGBuildGuard
): Point[] {
  const a = node.topLeft as Point;
  const b = otherNode.topLeft as Point;
  const top = Math.min(a.y, b.y) - OVERSHOOT_AMOUNT;
  const bottom = Math.max(a.y + node.height, b.y + otherNode.height) + OVERSHOOT_AMOUNT;
  const left = Math.min(a.x, b.x) - OVERSHOOT_AMOUNT;
  const right = Math.max(a.x + node.width, b.x + otherNode.width) + OVERSHOOT_AMOUNT;
  const fillPoints: Point[] = [];
  const sides: readonly [Orientation, (port: Point) => Point][] = [
    [Orientation.Top, (port) => newPoint(port.x, top)],
    [Orientation.Bottom, (port) => newPoint(port.x, bottom)],
    [Orientation.Left, (port) => newPoint(left, port.y)],
    [Orientation.Right, (port) => newPoint(right, port.y)],
  ];
  for (const graphNode of [node, otherNode]) {
    guard.step();
    for (const [side, onBox] of sides) {
      for (const portNode of guard.portsByOrientation(ovg, graphNode, side)) {
        guard.step();
        fillPoints.push(onBox(portNode.point));
      }
    }
  }
  fillPoints.push(
    newPoint(left, top),
    newPoint(right, top),
    newPoint(left, bottom),
    newPoint(right, bottom)
  );
  return fillPoints;
}

/** Which sides the halfway points fill, seen from `node` towards the other end. */
const FILLS: Readonly<Partial<Record<Orientation, readonly [boolean, boolean, boolean, boolean]>>> =
  {
    // [top, right, bottom, left]
    [Orientation.Top]: [false, false, true, false],
    [Orientation.TopLeft]: [false, true, true, false],
    [Orientation.TopRight]: [false, false, true, true],
    [Orientation.Bottom]: [true, false, false, false],
    [Orientation.BottomLeft]: [true, true, false, false],
    [Orientation.BottomRight]: [true, false, false, true],
    [Orientation.Left]: [false, true, false, false],
    [Orientation.Right]: [false, false, false, true],
  };

interface Extent {
  tl: Point;
  br: Point;
  ports: OVGNode[];
}

/**
 * The box and ports an end fills halfway points from: its own, or its cluster's box, or its
 * sequence's box with every step's ports.
 */
function halfwayExtent(ovg: OVG, node: Node, guard: OVGBuildGuard): Extent {
  let tl = copyPoint(node.topLeft as Point);
  let br = newPoint(round(tl.x + node.width), round(tl.y + node.height));
  // All of a cluster's nodes use halfway points of the whole cluster.
  if (node.cluster !== undefined) ({ tl, br } = guard.tightBoundingBox(node.cluster.nodes));
  let ports = ovg.ports.get(node) ?? [];
  if (node.sequence !== undefined) {
    ({ tl, br } = guard.tightBoundingBox(node.sequence.nodes));
    ports = [...ports];
    for (const n of node.sequence.nodes) {
      guard.step();
      if (n !== node) ports.push(...(ovg.ports.get(n) ?? []));
    }
  }
  return { tl, br, ports };
}

/**
 * Go's `(*OVG).halfwayPoints`: points halfway between the two ends, in line with their ports,
 * on the sides that face each other, and the corners where two such lines meet.
 */
export function halfwayPoints(
  ovg: OVG,
  node: Node,
  otherNode: Node,
  guard: OVGBuildGuard
): Point[] {
  const fills = FILLS[orientation(node, otherNode)];
  if (fills === undefined) return [];
  const [fillTop, fillRight, fillBottom, fillLeft] = fills;
  const own = halfwayExtent(ovg, node, guard);
  const other = halfwayExtent(ovg, otherNode, guard);
  const fillPoints: Point[] = [];
  const addAlong = (at: (port: Point) => Point) => {
    for (const portNode of [...own.ports, ...other.ports]) {
      guard.step();
      fillPoints.push(at(portNode.point));
    }
  };
  const topY = (own.tl.y + other.br.y) / 2;
  const bottomY = (other.tl.y + own.br.y) / 2;
  const leftX = (own.tl.x + other.br.x) / 2;
  const rightX = (other.tl.x + own.br.x) / 2;
  if (fillTop) addAlong((port) => newPoint(port.x, topY));
  if (fillBottom) addAlong((port) => newPoint(port.x, bottomY));
  if (fillLeft) addAlong((port) => newPoint(leftX, port.y));
  if (fillRight) addAlong((port) => newPoint(rightX, port.y));
  // The corners of the halfway lines.
  if (fillRight && fillBottom) fillPoints.push(newPoint(rightX, bottomY));
  if (fillRight && fillTop) fillPoints.push(newPoint(rightX, topY));
  if (fillLeft && fillTop) fillPoints.push(newPoint(leftX, topY));
  if (fillLeft && fillBottom) fillPoints.push(newPoint(leftX, bottomY));
  return fillPoints;
}

/** Go's `map[*OVGNode]map[layoutgraph.Arrowhead]struct{}`: the arrowheads used at each port. */
export type PortArrowheads = Map<OVGNode, Set<Arrowhead>>;

function notePortArrowhead(arrowheads: PortArrowheads, port: OVGNode, arrowhead: Arrowhead): void {
  let set = arrowheads.get(port);
  if (set === undefined) {
    set = new Set();
    arrowheads.set(port, set);
  }
  set.add(arrowhead);
}

/**
 * Go's `(*OVG).addTreeNodes`: the two bends of each tree edge's S-shaped route, and the port
 * it leaves the child by when that is a new, parent-aligned one.
 */
export function addTreeNodes(ovg: OVG, graph: Graph, guard: OVGBuildGuard): void {
  const portArrowheads: PortArrowheads = new Map();
  for (const node of graph.nodes) {
    guard.step();
    const tree = graph.nodeToTree.get(node);
    if (tree === undefined) continue;
    const treePath = treeEdgePathForBuild(tree, ovg.ports, portArrowheads, guard);
    guard.addPoint(ovg, treePath.sourceMidpoint);
    guard.addPoint(ovg, treePath.targetMidpoint);
    const sentinelEdge = tree.sentinelEdge;
    // Go dereferences the sentinel edge (and panics without one).
    if (sentinelEdge === undefined) throw new InvariantError('tree has no sentinel edge');
    const childIsSource = isSentinelEdgeSourceTree(tree);
    addTreeChildPort(ovg, node, treePath, childIsSource, guard);
    if (childIsSource) {
      notePortArrowhead(portArrowheads, treePath.targetPortNode, sentinelEdge.targetArrowhead);
    } else {
      notePortArrowhead(portArrowheads, treePath.sourcePortNode, sentinelEdge.sourceArrowhead);
    }
  }
}

/** The tree path's child port, made the child's port when it is a new, parent-aligned one. */
function addTreeChildPort(
  ovg: OVG,
  node: Node,
  treePath: TreeEdgePath,
  childIsSource: boolean,
  guard: OVGBuildGuard
): void {
  const childPort = childIsSource ? treePath.sourcePortNode : treePath.targetPortNode;
  const port = guard.addNode(ovg, childPort);
  if (isPortOf(port, node)) return;
  const ports = ovg.ports.get(node);
  if (ports === undefined) ovg.ports.set(node, [port]);
  else ports.push(port);
  const toTarget = treePath.sourceOrientationToTarget;
  addPortOwner(port, node, childIsSource ? getOpposite(toTarget) : toTarget, false);
}

/**
 * Go's `(*OVG).addTunnels`: the entries of each tunnel between two adjacent nodes, made the
 * OVG's own nodes and ports of their nodes, and joined to each other.
 */
export function addTunnels(ovg: OVG, graph: Graph, guard: OVGBuildGuard): void {
  for (const tunnel of buildTunnels(graph, guard)) {
    guard.step();
    for (const entry of [tunnel.entryA, tunnel.entryB]) {
      guard.step();
      const candidate = entry.ovgNode;
      const canonical = guard.addNode(ovg, candidate);
      if (canonical !== candidate) {
        for (const [owner, metadata] of portOwners(candidate)) {
          guard.step();
          addPortMetadata(canonical, owner, metadata);
        }
        entry.ovgNode = canonical;
      }
      entry.ovgNode.isTunnel = true;
      const ports = ovg.ports.get(entry.node);
      if (ports === undefined) ovg.ports.set(entry.node, [entry.ovgNode]);
      else ports.push(entry.ovgNode);
    }
    guard.connect(ovg, tunnel.entryA.ovgNode, tunnel.entryB.ovgNode);
  }
}
