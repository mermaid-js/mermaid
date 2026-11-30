// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg.go (d2 411e9ce52): the OVG's
// sweeps, `connectNodes`, `mapNodesToContainer` and `flagNodesNearPorts`, and the merges of a
// hierarchy's OVG, `mergePorts` and `mergeNonPorts`.

import { containerRdfsOrder } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { containsPointOnBox } from '../layoutgraph/node-routing.ts';
import type { OVG } from './ovg.ts';
import { connectNodesOnSameLine, newOVGLineView } from './ovg-fastpath-loops.ts';
import type { OVGLineView } from './ovg-fastpath-loops.ts';
import { fixedOverlapsForBuild, sortedPortOwners } from './ovg-index.ts';
import { groupLines } from './ovg-lines.ts';
import type { OVGLineGroups } from './ovg-lines.ts';
import { addPortMetadata, adjacentOVGNode, isPort, isPortOf, portOwners } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import { checkedOVGEdgeCapacity, MAX_INT } from './ovg-resource.ts';
import type { OVGBuildGuard } from './ovg-resource.ts';
import { NODE_PROXIMITY_THRESHOLD } from './tuning.ts';

/**
 * Go's `(*OVG).connectNodes`: a sweep over each row and column of OVG nodes that joins each
 * node to the next one on its line, unless a graph node stands between them. Tunnel ends and
 * the sequence ports a step does not connect from take no part.
 */
export function connectNodes(ovg: OVG, graph: Graph, guard: OVGBuildGuard): void {
  if (ovg.edges.length > guard.edges) guard.reserveEdges(ovg.edges.length - guard.edges);
  const eligible: OVGNode[] = [];
  for (const node of ovg.nodes) {
    guard.step();
    // Tunnel ends join only each other (and their node's center).
    if (node.isTunnel) continue;
    if (guard.isRestrictedSequencePort(node)) continue;
    eligible.push(node);
  }
  const horizontal = groupLines(eligible, true);
  const vertical = groupLines(eligible, false);
  // Validates the sweep's bound on new edges, as Go's preallocation does.
  checkedOVGEdgeCapacity(
    ovg.edges.length,
    eligible.length,
    horizontal.positions.length,
    vertical.positions.length,
    guard.limits.edges,
    MAX_INT
  );
  const fixedOverlaps = fixedOverlapsForBuild(ovg, graph, ovg.nodesInsideBoundingBox, guard);
  const view = newOVGLineView(ovg, fixedOverlaps);
  sweep(ovg, horizontal, true, view, guard);
  sweep(ovg, vertical, false, view, guard);
}

/** One direction of `connectNodes`: the lines' order is charged as sorting map keys was. */
function sweep(
  ovg: OVG,
  lines: OVGLineGroups,
  isHorizontal: boolean,
  view: OVGLineView,
  guard: OVGBuildGuard
): void {
  guard.stepN(lines.positions.length);
  guard.reserveSortWork(lines.positions.length);
  lines.positions.forEach((position, i) => {
    guard.step();
    connectNodesOnSameLine(ovg, lines.lines[i] as OVGNode[], position, isHorizontal, view, guard);
  });
}

/** Go's `(*OVG).mapNodesToContainer`: each OVG node's innermost container. */
export function mapNodesToContainer(ovg: OVG, graph: Graph, guard: OVGBuildGuard): void {
  // Go's routing `containerRDFSOrder`, which charges as layoutgraph's does.
  const dfsContainerOrder = containerRdfsOrder(graph, undefined, guard);
  for (const ovgNode of ovg.nodes) {
    guard.step();
    for (const container of dfsContainerOrder) {
      guard.step();
      if (containsPointOnBox(container, ovgNode.point)) {
        ovgNode.container = container;
        break;
      }
    }
  }
}

/** The neighbours of `node` on a line through `port`. */
function alignedNeighbours(node: OVGNode, port: OVGNode, guard: OVGBuildGuard): OVGNode[] {
  const found: OVGNode[] = [];
  for (const e of node.edges ?? []) {
    guard.step();
    const adj = adjacentOVGNode(node, e);
    if (adj.point.x !== port.point.x && adj.point.y !== port.point.y) continue;
    found.push(adj);
  }
  return found;
}

/**
 * Go's `(*OVG).flagNodesNearPorts`: from each port, along its lines, the OVG nodes closer than
 * the proximity threshold are flagged as near the port's owner, so that route search
 * penalizes them. The owner's other ports are followed but not flagged.
 */
export function flagNodesNearPorts(ovg: OVG, guard: OVGBuildGuard): void {
  for (const [owner, ports] of ovg.ports) {
    guard.step();
    for (const port of ports) {
      guard.step();
      flagNearPort(owner, port, guard);
    }
  }
}

/** The search of `flagNodesNearPorts` from one port, along its lines. */
function flagNearPort(owner: Node, port: OVGNode, guard: OVGBuildGuard): void {
  const seen = new Set<OVGNode>([port]);
  const queue = alignedNeighbours(port, port, guard);
  // The loop reaches what it appends: an array's iterator reads its length each step.
  for (const curr of queue) {
    guard.step();
    if (seen.has(curr)) continue;
    seen.add(curr);
    // The owner's own ports are followed, not flagged.
    if (!isPortOf(curr, owner)) {
      if (Math.abs(curr.point.y - port.point.y) >= NODE_PROXIMITY_THRESHOLD) continue;
      if (Math.abs(curr.point.x - port.point.x) >= NODE_PROXIMITY_THRESHOLD) continue;
      (curr.isNearPort ??= new Set()).add(owner);
    }
    queue.push(...alignedNeighbours(curr, port, guard));
  }
}

/**
 * Go's `(*OVG).mergePorts`: a hierarchy OVG's ports joined to this one, by owner in a fixed
 * order. A port at a point the OVG already has merges its roles into that node.
 */
export function mergePorts(ovg: OVG, other: OVG, guard: OVGBuildGuard): void {
  for (const n of sortedPortOwners(other.ports)) {
    const ports = other.ports.get(n) ?? [];
    guard.reserveWork(ports.length + 1);
    const canonicalPorts = ports.map((port) => {
      const canonical = guard.addNode(ovg, port);
      if (canonical !== port) {
        for (const [owner, metadata] of portOwners(port)) {
          guard.step();
          addPortMetadata(canonical, owner, metadata);
        }
      }
      return canonical;
    });
    ovg.ports.set(n, canonicalPorts);
  }
  guard.reserveWork(other.nodesInsideBoundingBox.length);
  ovg.nodesInsideBoundingBox.push(...other.nodesInsideBoundingBox);
}

/** Go's `(*OVG).mergeNonPorts`: a hierarchy OVG's other points joined to this one. */
export function mergeNonPorts(ovg: OVG, other: OVG, guard: OVGBuildGuard): void {
  for (const n of other.nodes) {
    guard.step();
    if (!isPort(n)) guard.addNode(ovg, n);
  }
}
