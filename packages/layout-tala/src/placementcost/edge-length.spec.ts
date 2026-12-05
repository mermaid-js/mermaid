// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost (d2 411e9ce52):
// edge_length_inline_test.go (`TestEvaluateNodeEdgeLengthMatchesReference`),
// edge_length_runtime_test.go (the parallel-edge, cache and crossing-grouping tests) and
// edge_length_fanout_test.go (`TestEdgeLengthSharedEvaluationMatchesInline`), with exact cases
// worked out by hand from the Go source.
//
// Not ported: the tests of Go's cancellation polling, panic sanitizing, goroutine fan-out,
// pooled scratch and sweep/early-exit modes (the port has none of these, D775).
import { Orientation } from '../geo/orientation.ts';
import {
  getOpposite,
  isDiagonal as isDiagonalOrientation,
  isHorizontal,
  isVertical,
} from '../geo/orientation-methods.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { COLUMN, ROW } from '../layoutgraph/cluster.ts';
import {
  directedEndpoints,
  hasLargeArrowheadLabel,
  hasTableColumn,
  isBetweenTableColumns,
  isDirected,
} from '../layoutgraph/edge-arrows.ts';
import {
  graphCrossingCost,
  graphTurnCost,
  lookupEdgeLengthCost,
  routingCosts,
} from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import {
  adjacent,
  center,
  containerDirection,
  distanceTo,
  effectiveContainer,
  isClusterVessel,
  isContainerNode,
  isDescendantOf,
  nearestSharedAncestor,
  orientation,
  passesThrough,
} from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { axisScore } from './axis.ts';
import { clusterExactlyTwoExternalConnectedNodes } from './cluster.ts';
import type { EdgeLengthOptions, EdgePrep } from './edge-length.ts';
import { flowContinuityCost } from './flow-continuity.ts';
import {
  SIDE_EDGE_SPACING,
  SIZELESS_DIRECTION_DELTA_FACTOR,
  compassAxisDelta,
  compassDelta,
  depth,
  directionCompass,
  distanceBetweenTableColumns,
  distanceToPoint,
  placementDistance,
  sizelessOrientation,
} from './geometry.ts';
import { excludesNode, includingBounds, scoringNodeBounds } from './obstruction-bounds.ts';
import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/index.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import {
  evaluateNodeEdgeLength,
  nodeEdgeLength,
  nodesEdgeLength,
  prepareNodeEdgeLength,
} from './edge-length.ts';
import { nodeEdgeLengthTerm } from './edge-length-fanout.ts';
import { edgeLength, graphEdgeCrossings, placementEdgeLengthState } from './graph.ts';
import {
  moveWithChildren,
  newEdgeLengthRuntimeGraph,
  newLargeEdgeLengthGraph,
  newParallelLabeledEdgeLengthGraph,
  newRandomScoringGraph,
  placed,
} from './testing/scoring.ts';

const O = Orientation;

function horizontalMidpoint(a: Node, b: Node): [number, boolean] {
  const at = a.topLeft as Point;
  const bt = b.topLeft as Point;
  const ceil = Math.min(at.x + a.width, bt.x + b.width);
  const floor = Math.max(at.x, bt.x);
  const mid = (floor + ceil) / 2;
  const semi =
    Math.abs(at.x - bt.x) > SIDE_EDGE_SPACING ||
    Math.abs(at.x + a.width - (bt.x + b.width)) > SIDE_EDGE_SPACING;
  return [mid, semi];
}

function verticalMidpoint(a: Node, b: Node): [number, boolean] {
  const at = a.topLeft as Point;
  const bt = b.topLeft as Point;
  const ceil = Math.min(at.y + a.height, bt.y + b.height);
  const floor = Math.max(at.y, bt.y);
  const mid = (floor + ceil) / 2;
  const semi =
    Math.abs(at.y - bt.y) > SIDE_EDGE_SPACING ||
    Math.abs(at.y + a.height - (bt.y + b.height)) > SIDE_EDGE_SPACING;
  return [mid, semi];
}

/** Go's `referenceEvaluateNodeEdgeLength`. */
function referenceEvaluateNodeEdgeLength(
  node: Node,
  options: EdgeLengthOptions,
  s: EdgePrep
): number {
  const includeSizes = options.includeNodeSizes === true;
  const directionPenalty = options.penalizeDirection === true;
  const graph = node.graph as Graph;
  let minGapSize = 0;
  if (options.includeNodeSizes === true && options.enforceMinimumGap === true) {
    minGapSize = graph.cellSize;
  }
  const nodeReplacements = s.nRepl;
  const adjReplacements = s.aRepl;
  const direction = s.setup.direction;
  const directionFactor = s.setup.directionFactor;
  const compass = directionCompass(direction);
  let totalDistance = 0;
  const nodeContainer = effectiveContainer(node);
  for (let i = 0; i < node.edges.length; i++) {
    const e = node.edges[i]!;
    const adjacentNode = adjacent(node, e);
    // Used during initialization and when adjacent is outer container
    if (adjacentNode.topLeft === undefined) continue;
    let nodeReplacement = nodeReplacements[i]!;
    let adjacentNodeReplacement = adjReplacements[i]!;

    let nodeVal: Point | undefined;
    let adjacentNodeVal: Point | undefined;

    // Lazy calculation of centers and edge direction - only when needed
    let nodeCenter: Point | undefined;
    let adjacentNodeCenter: Point | undefined;
    let edgeDirection: Orientation = O.TopLeft;
    let edgeDirectionCalculated = false;
    let edgeDir: Orientation;

    const getCenters = (): void => {
      if (nodeCenter === undefined) {
        nodeCenter = center(nodeReplacement);
        adjacentNodeCenter = center(adjacentNodeReplacement);
      }
    };

    const getEdgeDirection = (): Orientation => {
      if (!edgeDirectionCalculated) {
        edgeDirection = includeSizes
          ? orientation(nodeReplacement, adjacentNodeReplacement)
          : sizelessOrientation(nodeReplacement, adjacentNodeReplacement);
        edgeDirectionCalculated = true;
      }
      return edgeDirection;
    };

    let isDiagonal = false;
    let isSemiDiagonal = false;
    if (includeSizes) {
      edgeDir = getEdgeDirection();
      if (edgeDir === O.NONE) continue;
      edgeDir = getEdgeDirection();
      if (isDiagonalOrientation(edgeDir)) isDiagonal = true;
      const nrTop = nodeReplacement.topLeft as Point;
      const arTop = adjacentNodeReplacement.topLeft as Point;
      switch (edgeDir) {
        case O.Top: {
          const [mid, semi] = horizontalMidpoint(nodeReplacement, adjacentNodeReplacement);
          nodeVal = newPoint(mid, nrTop.y + nodeReplacement.height);
          adjacentNodeVal = newPoint(mid, arTop.y);
          isSemiDiagonal = semi;
          break;
        }
        case O.Bottom: {
          const [mid, semi] = horizontalMidpoint(nodeReplacement, adjacentNodeReplacement);
          nodeVal = newPoint(mid, nrTop.y);
          adjacentNodeVal = newPoint(mid, arTop.y + adjacentNodeReplacement.height);
          isSemiDiagonal = semi;
          break;
        }
        case O.Left: {
          const [mid, semi] = verticalMidpoint(nodeReplacement, adjacentNodeReplacement);
          nodeVal = newPoint(nrTop.x + nodeReplacement.width, mid);
          adjacentNodeVal = newPoint(arTop.x, mid);
          isSemiDiagonal = semi;
          break;
        }
        case O.Right: {
          const [mid, semi] = verticalMidpoint(nodeReplacement, adjacentNodeReplacement);
          nodeVal = newPoint(nrTop.x, mid);
          adjacentNodeVal = newPoint(arTop.x + adjacentNodeReplacement.width, mid);
          isSemiDiagonal = semi;
          break;
        }
        case O.TopLeft:
        case O.TopRight:
        case O.BottomLeft:
        case O.BottomRight:
          getCenters();
          nodeVal = nodeCenter;
          adjacentNodeVal = adjacentNodeCenter;
          break;
        case O.NONE:
          break;
      }
      if (nodeReplacement.cluster !== undefined || adjacentNodeReplacement.cluster !== undefined) {
        isSemiDiagonal = false;
        isDiagonal = false;
        getCenters();
        const nc = nodeCenter as Point;
        const ac = adjacentNodeCenter as Point;
        switch (edgeDir) {
          case O.Top:
          case O.TopLeft:
          case O.TopRight:
            nodeVal = newPoint(nc.x, nrTop.y + nodeReplacement.height);
            adjacentNodeVal = newPoint(ac.x, arTop.y);
            break;
          case O.Bottom:
          case O.BottomLeft:
          case O.BottomRight:
            nodeVal = newPoint(nc.x, nrTop.y);
            adjacentNodeVal = newPoint(ac.x, arTop.y + adjacentNodeReplacement.height);
            break;
          case O.Left:
            nodeVal = newPoint(nrTop.x + nodeReplacement.width, nc.y);
            adjacentNodeVal = newPoint(arTop.x, ac.y);
            break;
          case O.Right:
            nodeVal = newPoint(nrTop.x, nc.y);
            adjacentNodeVal = newPoint(arTop.x + adjacentNodeReplacement.width, ac.y);
            break;
          case O.NONE:
            break;
        }
      }
    } else {
      nodeVal = nodeReplacement.topLeft;
      adjacentNodeVal = adjacentNodeReplacement.topLeft;
    }

    // ... and the distance is a straight line
    let distance: number;
    if (includeSizes && hasTableColumn(e)) {
      let from = nodeReplacement;
      let to = adjacentNodeReplacement;
      if (node !== e.from) [from, to] = [to, from];
      distance = distanceBetweenTableColumns(graph, e, from, to);
    } else if (
      nodeReplacement.cluster !== undefined ||
      adjacentNodeReplacement.cluster !== undefined
    ) {
      if (nodeReplacement.cluster !== undefined) {
        distance = placementDistance(
          nodeReplacement.cluster.vessel,
          adjacentNodeReplacement,
          includeSizes
        );
      } else {
        distance = placementDistance(
          (adjacentNodeReplacement.cluster as { vessel: Node }).vessel,
          nodeReplacement,
          includeSizes
        );
      }
    } else if (isDiagonal) {
      const nv = nodeVal as Point;
      const av = adjacentNodeVal as Point;
      distance =
        distanceToPoint(nodeReplacement, newPoint(nv.x, av.y), includeSizes) +
        distanceToPoint(adjacentNodeReplacement, newPoint(nv.x, av.y), includeSizes);
      if (includeSizes) distance += graphTurnCost(graph);
    } else {
      distance = placementDistance(nodeReplacement, adjacentNodeReplacement, includeSizes);
    }

    if (
      includeSizes &&
      isContainerNode(node) &&
      isContainerNode(adjacentNode) &&
      nodeContainer === effectiveContainer(adjacentNode)
    ) {
      let containerAlignmentPenalty = 0;
      const nt = node.topLeft as Point;
      const at = adjacentNode.topLeft;
      if (
        Math.min(node.width, adjacentNode.width) >
          Math.max(node.width, adjacentNode.width) * 0.75 &&
        nt.x !== at.x &&
        nt.x + node.width !== at.x + adjacentNode.width &&
        (nt.x + node.width) / 2 !== (at.x + adjacentNode.width) / 2
      ) {
        containerAlignmentPenalty = graphTurnCost(graph);
      }
      if (
        Math.min(node.height, adjacentNode.height) >
          Math.max(node.height, adjacentNode.height) * 0.75 &&
        nt.y !== at.y &&
        nt.y + node.height !== at.y + adjacentNode.height &&
        (nt.y + node.height) / 2 !== (at.y + adjacentNode.height) / 2
      ) {
        containerAlignmentPenalty = graphTurnCost(graph);
      }
      distance += containerAlignmentPenalty;
    }

    if (includeSizes && !isBetweenTableColumns(e)) {
      const bounds = includingBounds(
        scoringNodeBounds(nodeReplacement),
        scoringNodeBounds(adjacentNodeReplacement)
      );
      let passesThroughCornerA = false;
      let passesThroughCornerB = false;
      const nodeValP = nodeVal as Point;
      const adjacentNodeValP = adjacentNodeVal as Point;

      const checkBestRouteBlocked = (otherNode: Node): boolean => {
        if (
          isDescendantOf(otherNode, nodeReplacement) ||
          isDescendantOf(otherNode, adjacentNodeReplacement)
        ) {
          return false;
        }
        if (isDiagonal) {
          if (
            !passesThroughCornerA &&
            (passesThrough(otherNode, nodeValP, newPoint(nodeValP.x, adjacentNodeValP.y)) ||
              passesThrough(otherNode, adjacentNodeValP, newPoint(nodeValP.x, adjacentNodeValP.y)))
          ) {
            passesThroughCornerA = true;
          }
          if (
            !passesThroughCornerB &&
            (passesThrough(otherNode, nodeValP, newPoint(adjacentNodeValP.x, nodeValP.y)) ||
              passesThrough(otherNode, adjacentNodeValP, newPoint(adjacentNodeValP.x, nodeValP.y)))
          ) {
            passesThroughCornerB = true;
          }
          if (passesThroughCornerA && passesThroughCornerB) return true;
        } else if (passesThrough(otherNode, nodeValP, adjacentNodeValP)) {
          return true;
        }
        return false;
      };

      // The L shape that goes clockwise
      let isL1Blocked = false;
      // The L shape that goes counterclockwise
      let isL2Blocked = false;

      if (isSemiDiagonal) {
        edgeDir = getEdgeDirection();
        const nt = nodeReplacement.topLeft as Point;
        const at = adjacentNodeReplacement.topLeft as Point;
        switch (edgeDir) {
          case O.Left:
          case O.Right:
            if (Math.abs(nt.y - at.y) <= SIDE_EDGE_SPACING) {
              isL1Blocked = true;
            } else if (
              Math.abs(nt.y + nodeReplacement.height - (at.y + adjacentNodeReplacement.height)) <=
              SIDE_EDGE_SPACING
            ) {
              isL2Blocked = true;
            }
            break;
          case O.Top:
          case O.Bottom:
            if (Math.abs(nt.x - at.x) <= SIDE_EDGE_SPACING) {
              isL2Blocked = true;
            } else if (
              Math.abs(nt.x + nodeReplacement.width - (at.x + adjacentNodeReplacement.width)) <=
              SIDE_EDGE_SPACING
            ) {
              isL1Blocked = true;
            }
            break;
          case O.TopLeft:
          case O.TopRight:
          case O.BottomLeft:
          case O.BottomRight:
          case O.NONE:
            break;
        }
      }

      // Only used for semi-diagonals
      const checkAlternateRouteBlocked = (otherNode: Node): boolean => {
        if (
          isDescendantOf(otherNode, nodeReplacement) ||
          isDescendantOf(otherNode, adjacentNodeReplacement)
        ) {
          return false;
        }
        getCenters();
        edgeDir = getEdgeDirection();
        const X = (n: Node): number => (n.topLeft as Point).x;
        const Y = (n: Node): number => (n.topLeft as Point).y;
        const P = newPoint;
        const swap = (): void => {
          [nodeReplacement, adjacentNodeReplacement] = [adjacentNodeReplacement, nodeReplacement];
          [nodeCenter, adjacentNodeCenter] = [adjacentNodeCenter, nodeCenter];
        };
        const verticalCase = (): void => {
          const nr = nodeReplacement;
          const ar = adjacentNodeReplacement;
          const nc = nodeCenter as Point;
          const ac = adjacentNodeCenter as Point;
          const floor = Math.max(X(nr), X(ar));
          const ceil = Math.min(X(nr) + nr.width, X(ar) + ar.width);
          if (!isL2Blocked) {
            const minX = Math.min(X(nr), X(ar));
            const lowerMidX = minX + Math.abs(floor - minX) / 2;
            if (
              X(nr) < X(ar) &&
              (passesThrough(otherNode, P(lowerMidX, nc.y), P(lowerMidX, ac.y)) ||
                passesThrough(otherNode, P(lowerMidX, ac.y), ac))
            ) {
              isL2Blocked = true;
            }
            if (
              X(nr) > X(ar) &&
              (passesThrough(otherNode, nc, P(lowerMidX, nc.y)) ||
                passesThrough(otherNode, P(lowerMidX, ac.y), P(lowerMidX, nc.y)))
            ) {
              isL2Blocked = true;
            }
          }
          if (!isL1Blocked) {
            const maxX = Math.max(X(nr) + nr.width, X(ar) + ar.width);
            const upperMidX = maxX - Math.abs(ceil - maxX) / 2;
            if (
              X(nr) + nr.width > X(ar) + ar.width &&
              (passesThrough(otherNode, P(upperMidX, nc.y), P(upperMidX, ac.y)) ||
                passesThrough(otherNode, ac, P(upperMidX, ac.y)))
            ) {
              isL1Blocked = true;
            }
            if (
              X(nr) + nr.width < X(ar) + ar.width &&
              (passesThrough(otherNode, nc, P(upperMidX, nc.y)) ||
                passesThrough(otherNode, P(upperMidX, ac.y), P(upperMidX, nc.y)))
            ) {
              isL1Blocked = true;
            }
          }
        };
        const horizontalCase = (): void => {
          const nr = nodeReplacement;
          const ar = adjacentNodeReplacement;
          const nc = nodeCenter as Point;
          const ac = adjacentNodeCenter as Point;
          const floor = Math.max(Y(nr), Y(ar));
          const ceil = Math.min(Y(nr) + nr.height, Y(ar) + ar.height);
          if (!isL1Blocked) {
            const minY = Math.min(Y(nr), Y(ar));
            const lowerMidY = minY + Math.abs(floor - minY) / 2;
            if (
              Y(nr) < Y(ar) &&
              (passesThrough(otherNode, P(nc.x, lowerMidY), P(ac.x, lowerMidY)) ||
                passesThrough(otherNode, ac, P(ac.x, lowerMidY)))
            ) {
              isL1Blocked = true;
            }
            if (
              Y(nr) > Y(ar) &&
              (passesThrough(otherNode, nc, P(nc.x, lowerMidY)) ||
                passesThrough(otherNode, P(ac.x, lowerMidY), P(nc.x, lowerMidY)))
            ) {
              isL1Blocked = true;
            }
          }
          if (!isL2Blocked) {
            const maxY = Math.max(Y(nr) + nr.height, Y(ar) + ar.height);
            const upperMidY = maxY - Math.abs(ceil - maxY) / 2;
            if (
              Y(nr) + nr.height > Y(ar) + ar.height &&
              (passesThrough(otherNode, P(nc.x, upperMidY), P(ac.x, upperMidY)) ||
                passesThrough(otherNode, ac, P(ac.x, upperMidY)))
            ) {
              isL2Blocked = true;
            }
            if (
              Y(nr) + nr.height < Y(ar) + ar.height &&
              (passesThrough(otherNode, nc, P(nc.x, upperMidY)) ||
                passesThrough(otherNode, P(ac.x, upperMidY), P(nc.x, upperMidY)))
            ) {
              isL2Blocked = true;
            }
          }
        };
        switch (edgeDir) {
          case O.Top:
            verticalCase();
            break;
          case O.Bottom:
            swap();
            verticalCase();
            swap();
            break;
          case O.Left:
            horizontalCase();
            break;
          case O.Right:
            swap();
            horizontalCase();
            swap();
            break;
          case O.TopLeft:
          case O.TopRight:
          case O.BottomLeft:
          case O.BottomRight:
          case O.NONE:
            throw new Error('did not expect diagonal');
        }
        return isL1Blocked && isL2Blocked;
      };

      let bestRouteBlocked = false;
      let alternateRouteBlocked = !isSemiDiagonal;
      const obstructionSets: (readonly Node[])[] = [];
      const keys: (Node | undefined)[] = [];
      const ancestor = nearestSharedAncestor(nodeReplacement, adjacentNodeReplacement);

      for (const start of [nodeReplacement, adjacentNodeReplacement]) {
        let curr = effectiveContainer(start);
        for (;;) {
          if (keys.includes(curr)) break;
          obstructionSets.push(graph.containers.get(curr) ?? []);
          keys.push(curr);
          if (curr === undefined) break;
          curr = effectiveContainer(curr);
          if (curr === ancestor) break;
        }
      }

      for (const obstructions of obstructionSets) {
        for (const obstruction of obstructions) {
          if (excludesNode(bounds, obstruction)) continue;
          if (
            isDescendantOf(nodeReplacement, obstruction) ||
            isDescendantOf(adjacentNodeReplacement, obstruction)
          ) {
            continue;
          }
          if (obstruction.topLeft === undefined) continue;
          if (obstruction.graph !== nodeReplacement.graph) continue;
          if (obstruction === nodeReplacement || obstruction === adjacentNodeReplacement) continue;
          if (
            isClusterVessel(obstruction) &&
            ((nodeReplacement.cluster !== undefined &&
              nodeReplacement.cluster.vessel === obstruction) ||
              (adjacentNodeReplacement.cluster !== undefined &&
                adjacentNodeReplacement.cluster.vessel === obstruction))
          ) {
            continue;
          }
          if (!bestRouteBlocked && checkBestRouteBlocked(obstruction)) bestRouteBlocked = true;
          if (
            bestRouteBlocked &&
            !alternateRouteBlocked &&
            checkAlternateRouteBlocked(obstruction)
          ) {
            alternateRouteBlocked = true;
          }
          if (bestRouteBlocked && alternateRouteBlocked) break;
        }
        if (bestRouteBlocked && alternateRouteBlocked) break;
      }
      if (bestRouteBlocked) {
        let passThroughCost: number;
        if (
          nodeReplacement.cluster !== undefined ||
          adjacentNodeReplacement.cluster !== undefined
        ) {
          passThroughCost = graphTurnCost(graph) * 2;
        } else if (isDiagonal) {
          passThroughCost = graphTurnCost(graph);
        } else if (isSemiDiagonal) {
          passThroughCost = alternateRouteBlocked ? graphTurnCost(graph) * 2 : graphTurnCost(graph);
        } else {
          passThroughCost = graphTurnCost(graph) * 2;
        }
        distance += passThroughCost;
      }

      const badClusterArrangementPenalty = graphTurnCost(graph);

      // The same penalties for the cluster at either end, written out twice as in Go.
      if (nodeReplacement.cluster !== undefined) {
        const cluster = nodeReplacement.cluster;
        if (cluster.arrangement === ROW) {
          edgeDir = getEdgeDirection();
          if (edgeDir === O.Left || edgeDir === O.Right)
            distance += badClusterArrangementPenalty * 2;
        } else if (cluster.arrangement === COLUMN) {
          edgeDir = getEdgeDirection();
          if (edgeDir === O.Top || edgeDir === O.Bottom)
            distance += badClusterArrangementPenalty * 2;
        }
        const thisClusterDirection = orientation(cluster.vessel, adjacentNodeReplacement);
        const ext = clusterExactlyTwoExternalConnectedNodes(cluster);
        if (ext.exactlyTwo) {
          const otherClusterNode = (
            ext.first === adjacentNodeReplacement ? ext.second : ext.first
          ) as Node;
          const otherClusterDirection = orientation(cluster.vessel, otherClusterNode);
          distance += sameSide(
            cluster.arrangement,
            otherClusterDirection,
            thisClusterDirection,
            badClusterArrangementPenalty
          );
        }
        let cost = graphTurnCost(graph);
        if (cluster.arrangement === ROW) {
          if (thisClusterDirection === O.Top || thisClusterDirection === O.Bottom) {
            cost = Math.abs(center(cluster.vessel).x - center(adjacentNodeReplacement).x);
          }
        } else if (
          cluster.arrangement === COLUMN &&
          (thisClusterDirection === O.Right || thisClusterDirection === O.Left)
        ) {
          cost = Math.abs(center(cluster.vessel).y - center(adjacentNodeReplacement).y);
        }
        distance += cost;
      }
      if (adjacentNodeReplacement.cluster !== undefined) {
        const cluster = adjacentNodeReplacement.cluster;
        if (cluster.arrangement === ROW) {
          edgeDir = getEdgeDirection();
          if (edgeDir === O.Left || edgeDir === O.Right)
            distance += badClusterArrangementPenalty * 2;
        } else if (cluster.arrangement === COLUMN) {
          edgeDir = getEdgeDirection();
          if (edgeDir === O.Top || edgeDir === O.Bottom)
            distance += badClusterArrangementPenalty * 2;
        }
        const thisClusterDirection = orientation(cluster.vessel, nodeReplacement);
        const ext = clusterExactlyTwoExternalConnectedNodes(cluster);
        if (ext.exactlyTwo) {
          const otherClusterNode = (ext.first === nodeReplacement ? ext.second : ext.first) as Node;
          const otherClusterDirection = orientation(cluster.vessel, otherClusterNode);
          distance += sameSide(
            cluster.arrangement,
            otherClusterDirection,
            thisClusterDirection,
            badClusterArrangementPenalty
          );
        }
        let cost = graphTurnCost(graph);
        if (cluster.arrangement === ROW) {
          if (thisClusterDirection === O.Top || thisClusterDirection === O.Bottom) {
            cost = Math.abs(center(cluster.vessel).x - center(nodeReplacement).x);
          }
        } else if (
          cluster.arrangement === COLUMN &&
          (thisClusterDirection === O.Right || thisClusterDirection === O.Left)
        ) {
          cost = Math.abs(center(cluster.vessel).y - center(nodeReplacement).y);
        }
        distance += cost;
      }
    }

    if (includeSizes && isBetweenTableColumns(e)) {
      const columnIndex = (
        e.from === nodeReplacement ? e.toTableColumnIndex : e.fromTableColumnIndex
      ) as number;
      for (const e2 of adjacentNodeReplacement.edges) {
        if (!isBetweenTableColumns(e2)) continue;
        const otherTable = adjacent(adjacentNodeReplacement, e2);
        const otherColumnIndex = (
          e2.from === otherTable ? e2.toTableColumnIndex : e2.fromTableColumnIndex
        ) as number;
        const directionToOther = orientation(nodeReplacement, otherTable);
        let sameSideTables = false;
        const otherEdgeDirection = orientation(otherTable, adjacentNodeReplacement);
        edgeDir = getEdgeDirection();
        const east = [O.BottomRight, O.Right, O.TopRight] as Orientation[];
        const west = [O.BottomLeft, O.Left, O.TopLeft] as Orientation[];
        if (east.includes(edgeDir) && east.includes(otherEdgeDirection)) sameSideTables = true;
        else if (west.includes(edgeDir) && west.includes(otherEdgeDirection)) sameSideTables = true;
        if (sameSideTables) {
          if (([O.TopRight, O.Top, O.TopLeft] as Orientation[]).includes(directionToOther)) {
            if (otherColumnIndex < columnIndex) distance += graphCrossingCost(graph);
          } else if (
            ([O.BottomRight, O.Bottom, O.BottomLeft] as Orientation[]).includes(directionToOther) &&
            otherColumnIndex > columnIndex
          )
            distance += graphCrossingCost(graph);
        }
      }
    }

    // If the distance is less than the minGapSize (and it's enforced), we don't want to reward that
    distance = Math.max(distance, minGapSize);

    // Add a penalty according to edge direction
    let outerNode = nodeReplacement;
    if (
      nodeReplacement.container !== adjacentNodeReplacement.container &&
      depth(nodeReplacement) > depth(adjacentNodeReplacement)
    )
      outerNode = adjacentNodeReplacement;
    if (directionPenalty && (isDirected(e) || containerDirection(outerNode) !== O.NONE)) {
      edgeDir = getEdgeDirection();
      let from = e.from;
      const semantic = directedEndpoints(e);
      if (semantic !== undefined) from = semantic.from;
      if (from === node) edgeDir = getOpposite(edgeDir);
      let directionUsed = edgeDir;
      if (nodeReplacement.cluster !== undefined || adjacentNodeReplacement.cluster !== undefined) {
        switch (direction) {
          case O.Left:
            if (directionUsed === O.TopLeft || directionUsed === O.BottomLeft)
              directionUsed = O.Left;
            break;
          case O.Right:
            if (directionUsed === O.TopRight || directionUsed === O.BottomRight)
              directionUsed = O.Right;
            break;
          case O.Top:
            if (directionUsed === O.TopLeft || directionUsed === O.TopRight) directionUsed = O.Top;
            break;
          case O.Bottom:
            if (directionUsed === O.BottomLeft || directionUsed === O.BottomRight)
              directionUsed = O.Bottom;
            break;
          case O.TopLeft:
          case O.TopRight:
          case O.BottomLeft:
          case O.BottomRight:
          case O.NONE:
            break;
        }
      }
      let dirDelta = Math.abs(compassDelta(compass, directionCompass(directionUsed)));
      if (!isDirected(e)) {
        dirDelta =
          0.1 * dirDelta +
          0.9 * Math.abs(compassAxisDelta(compass, directionCompass(directionUsed)));
      }
      let baseCost = graph.cellSize;
      if (!includeSizes) baseCost = 1;
      distance += directionFactor * dirDelta * baseCost * SIZELESS_DIRECTION_DELTA_FACTOR;
    }

    if (includeSizes) {
      if (hasLargeArrowheadLabel(e)) {
        edgeDir = getEdgeDirection();
        if (!isHorizontal(edgeDir)) distance += 10 * graphTurnCost(graph);
      } else if (e.label !== undefined && (!directionPenalty || !isVertical(direction))) {
        const count = s.labelCounts[i] as number;
        if (count > 2) {
          edgeDir = getEdgeDirection();
          if (!isHorizontal(edgeDir)) distance += count * graphTurnCost(graph);
        }
      }
    }
    totalDistance += distance;
  }

  if (node.nears.size > 0) {
    let minDistanceToNear = Infinity;
    for (const near of node.nears) {
      if (near.topLeft === undefined) {
        minDistanceToNear = 0;
        continue;
      }
      minDistanceToNear = Math.min(minDistanceToNear, distanceTo(node, near, includeSizes));
    }
    totalDistance += minDistanceToNear;
  }

  if (node.herdAssignment !== undefined && includeSizes) {
    let d = 0;
    const nt = node.topLeft as Point;
    switch (node.herdAssignment.orientation) {
      case O.Bottom:
        d = node.herdAssignment.val - (nt.y + node.height);
        break;
      case O.Top:
        d = nt.y - node.herdAssignment.val;
        break;
      case O.Left:
        d = nt.x - node.herdAssignment.val;
        break;
      case O.Right:
        d = node.herdAssignment.val - (nt.x + node.width);
        break;
      case O.TopLeft:
      case O.TopRight:
      case O.BottomLeft:
      case O.BottomRight:
      case O.NONE:
        break;
    }
    if (d >= 0) totalDistance += d;
    else totalDistance -= d - graph.cellSize;
  }

  const siblings = graph.commonUncleSiblings?.get(node);
  if (siblings !== undefined) {
    const axis = axisScore(siblings);
    const cost = includeSizes ? graph.cellSize : 1;
    totalDistance += cost * (1 - axis) * (siblings.length - 1);
  }

  if (includeSizes) totalDistance += flowContinuityCost(node, s);
  return totalDistance;
}

/** The penalty when both external nodes of a cluster lie on one side of it. */
function sameSide(
  arrangement: string,
  otherDirection: Orientation,
  thisDirection: Orientation,
  penalty: number
): number {
  const sets: Record<string, Orientation[][]> = {
    [ROW]: [
      [O.TopLeft, O.Top, O.TopRight],
      [O.BottomLeft, O.Bottom, O.BottomRight],
    ],
    [COLUMN]: [
      [O.TopLeft, O.Left, O.BottomLeft],
      [O.TopRight, O.Right, O.BottomRight],
    ],
  };
  for (const side of sets[arrangement] ?? []) {
    if (side.includes(otherDirection)) return side.includes(thisDirection) ? penalty : 0;
  }
  return 0;
}

function sameBits(a: number, b: number): boolean {
  return Object.is(a, b);
}

function compareNodeEvaluation(n: Node, options: EdgeLengthOptions): void {
  const prep = prepareNodeEdgeLength(n, options);
  const got = evaluateNodeEdgeLength(n, options, prep);
  const want = referenceEvaluateNodeEdgeLength(n, options, prep);
  if (!sameBits(got, want)) {
    throw new Error(`node ${n.id}: evaluateNodeEdgeLength ${got}, reference ${want}`);
  }
}

describe('evaluateNodeEdgeLength against the unsplit reference', () => {
  // The values must agree bit for bit, with non-finite, NaN and huge geometry on the node or on
  // a possible obstacle taking the slow paths.
  it('matches on random scoring graphs, with and without clusters', () => {
    const random = new GoRand(11);
    for (let trial = 0; trial < 60; trial++) {
      const g = newRandomScoringGraph(random, trial % 2 === 1);
      if (trial % 2 === 1) expect(g.clusters.size).toBeGreaterThan(0);
      const abductions: EdgeAbduction[] = [];
      for (const e of g.edges) {
        if (e.from.container !== undefined && random.intn(2) === 0) {
          abductions.push({
            edge: e,
            originallyFrom: e.from,
            originallyTo: undefined,
            currentFrom: e.from.container,
            currentTo: e.to,
          });
        }
      }
      const optionSets: EdgeLengthOptions[] = [
        { includeNodeSizes: true, penalizeDirection: true },
        { includeNodeSizes: true, enforceMinimumGap: true },
        { edgeAbductions: abductions, includeNodeSizes: true, penalizeDirection: true },
        { includeNodeSizes: false, penalizeDirection: true },
      ];
      for (const options of optionSets) {
        for (const n of g.nodes) {
          if (random.intn(4) === 0) {
            const odd = g.nodes[random.intn(g.nodes.length)] as Node;
            for (const m of [n, odd]) {
              const topLeft = m.topLeft as { x: number; y: number };
              const saved = { x: topLeft.x, y: topLeft.y, width: m.width };
              const value = [Infinity, -Infinity, NaN, -1e308, 1e308][random.intn(5)] as number;
              const which = random.intn(3);
              if (which === 0) topLeft.x = value;
              else if (which === 1) topLeft.y = value;
              else m.width = value;
              compareNodeEvaluation(n, options);
              topLeft.x = saved.x;
              topLeft.y = saved.y;
              m.width = saved.width;
            }
          }
          compareNodeEvaluation(n, options);
        }
      }
    }
  });
});

/** Two placed nodes, `a` at the origin, joined by one edge from `a` to `b`. */
function pair(
  b: { x: number; y: number; width: number; height: number },
  extra: (g: Graph, a: Node, bNode: Node) => void = () => undefined
): { g: Graph; a: Node; b: Node } {
  const g = newGraph();
  const a = placed(1, 20, 20, 0, 0);
  const bNode = placed(2, b.width, b.height, b.x, b.y);
  addNewNodeToContainer(g, undefined, a);
  addNewNodeToContainer(g, undefined, bNode);
  connect(g, a, bNode);
  extra(g, a, bNode);
  g.cellSize = 10;
  return { g, a, b: bNode };
}

describe('nodeEdgeLength by hand', () => {
  it('is the origin distance plus an alignment pull when sizes are left out', () => {
    // placementDistance, sizeless: |dx| = 100, |dy| = 40 -> 100,40 are the origins' distance
    // (distance between the points) plus min(|dx|, |dy|) / 20.
    const { a } = pair({ x: 30, y: 40, width: 20, height: 20 });
    const origins = 50;
    expect(nodeEdgeLength(a, {})).toBe(origins + Math.min(30, 40) / 20);
  });

  it('is the gap between the boxes plus the center pull when sizes are included', () => {
    // b is 100 to the right of a's right edge (a spans 0..20, b starts at 120) and level.
    const { a } = pair({ x: 120, y: 0, width: 20, height: 20 });
    // distanceTo = 100; xCenter = |10 - 130| / 40 = 3, yCenter = 0 -> min = 0.
    expect(nodeEdgeLength(a, { includeNodeSizes: true })).toBe(100);
  });

  it('adds twice the turn cost for a node that blocks a straight route', () => {
    const options = { includeNodeSizes: true };
    const open = pair({ x: 200, y: 0, width: 20, height: 20 });
    const blocked = pair({ x: 200, y: 0, width: 20, height: 20 }, (graph) => {
      addNewNodeToContainer(graph, undefined, placed(3, 20, 20, 100, 0));
    });
    const clear = nodeEdgeLength(open.a, options);
    const withBlocker = nodeEdgeLength(blocked.a, options);
    // The turn cost is derived once: 0.125 * 1 edge * the longest edge, 180 between the boxes.
    expect(open.g.turnCost).toBe(0.125 * 1 * 180);
    expect(withBlocker - clear).toBe(2 * open.g.turnCost);
  });

  it('adds one turn cost for the L route of a diagonal edge', () => {
    // b lies below and to the right: the route is two legs, (a -> corner) and (corner -> b), of
    // 190 each between the boxes and the corner point, and one turn.
    const { g, a } = pair({ x: 200, y: 200, width: 20, height: 20 });
    const value = nodeEdgeLength(a, { includeNodeSizes: true });
    expect(value).toBe(190 + 190 + graphTurnCost(g));
  });

  it('penalizes a labeled edge that runs against the container direction', () => {
    const { g, a } = pair({ x: 120, y: 0, width: 20, height: 20 });
    g.directions.set(undefined, Orientation.Bottom);
    g.edges[0]!.targetArrowhead = TRIANGLE_ARROWHEAD;
    const plain = nodeEdgeLength(a, { includeNodeSizes: true });
    const penalized = nodeEdgeLength(a, { includeNodeSizes: true, penalizeDirection: true });
    // directionFactor 6, the edge runs Left from a (a is the source: opposite = Right); compass
    // Bottom is 4, Right is 2: delta 2; baseCost = cell size 10; factor 0.25.
    expect(penalized - plain).toBe(6 * 2 * 10 * 0.25);
  });
});

describe('nodeEdgeLength with parallel labeled edges', () => {
  it.each([127, 128])('counts all of %i parallel labeled edges', (edgeCount) => {
    const { graph, from, options } = newParallelLabeledEdgeLengthGraph(edgeCount);
    const labeled = nodeEdgeLength(from, options);
    for (const edge of graph.edges) edge.label = undefined;
    const unlabeled = nodeEdgeLength(from, options);
    expect(labeled - unlabeled).toBe(edgeCount * edgeCount);
  });

  it('sums nodes in order', () => {
    const g = newEdgeLengthRuntimeGraph();
    const options = { includeNodeSizes: true, penalizeDirection: true };
    let sum = 0;
    for (const n of g.nodes) sum += nodeEdgeLength(n, options);
    expect(nodesEdgeLength(g.nodes, options)).toBe(sum);
  });
});

describe('edgeLength', () => {
  it('stores and reads the graph cache', () => {
    const g = newEdgeLengthRuntimeGraph();
    const options = { includeNodeSizes: true, penalizeDirection: true };
    const state = placementEdgeLengthState(g, routingCosts(g), options);
    expect(state).not.toBe(0n);
    const first = edgeLength(g, options);
    expect(edgeLength(g, options)).toBe(first);
    expect(lookupEdgeLengthCost(g, state)).toBe(first);
  });

  it('has no cache key for a graph with an unplaced node', () => {
    const g = newEdgeLengthRuntimeGraph();
    (g.nodes[0] as Node).topLeft = undefined;
    expect(placementEdgeLengthState(g, routingCosts(g), {})).toBe(0n);
  });

  it('is the node terms in node order plus the crossing cost', () => {
    const g = newLargeEdgeLengthGraph();
    const optionSets: EdgeLengthOptions[] = [
      { edgeAbductions: undefined, includeNodeSizes: true, penalizeDirection: true },
      { edgeAbductions: undefined, includeNodeSizes: false, penalizeDirection: true },
      { edgeAbductions: [], includeNodeSizes: true, penalizeDirection: false },
    ];
    for (const options of optionSets) {
      resetCosts(g);
      let total = 0;
      for (const n of g.nodes) total += nodeEdgeLengthTerm(n, options, g.cellSize);
      total += graphCrossingCost(g) * graphEdgeCrossings(g);
      resetCosts(g);
      expect(edgeLength(g, options)).toBe(total);
    }
  });
});

function resetCosts(g: Graph): void {
  g.edgeLengthCache.clear();
  g.crossingCost = 0;
  g.turnCost = 0;
  g.nonCenterPortCost = 0;
}

describe('graphEdgeCrossings', () => {
  function addLevel(
    g: Graph,
    container: Node | undefined,
    firstId: number,
    offset: number
  ): Node[] {
    const points: [number, number][] = [
      [offset, offset],
      [offset + 10, offset + 10],
      [offset, offset + 10],
      [offset + 10, offset],
    ];
    const nodes = points.map(([x, y], i) => placed(firstId + i, 1, 1, x, y));
    for (const n of nodes) addNewNodeToContainer(g, container, n);
    connect(g, nodes[0] as Node, nodes[1] as Node);
    connect(g, nodes[2] as Node, nodes[3] as Node);
    return nodes;
  }

  it('groups edges by container level, ignoring cross-level and incomplete edges', () => {
    const g = newGraph();
    const rootNodes = addLevel(g, undefined, 1, 0);
    const container = placed(10, 40, 40, 100, 100);
    addNewNodeToContainer(g, undefined, container);
    const nested = addLevel(g, container, 11, 100);
    connect(g, rootNodes[0] as Node, nested[0] as Node);
    g.edges.push({ ...g.edges[0]!, from: rootNodes[1] as Node, to: undefined as unknown as Node });
    for (let i = 0; i < 25; i++) {
      expect(graphEdgeCrossings(g)).toBe(2);
      expect(graphEdgeCrossings(newGraph())).toBe(0);
    }
  });

  it('counts the crossing of two diagonals', () => {
    const g = newGraph();
    addLevel(g, undefined, 1, 0);
    expect(graphEdgeCrossings(g)).toBe(1);
  });
});

describe('moves', () => {
  it('re-scoring after a move and its undo gives the same value', () => {
    const g = newLargeEdgeLengthGraph();
    computeCellSize(g);
    const options = { includeNodeSizes: true, penalizeDirection: true };
    const before = edgeLength(g, options);
    const n = g.nodes[5] as Node;
    moveWithChildren(g, n, 40, 25);
    expect(edgeLength(g, options)).not.toBe(before);
    moveWithChildren(g, n, -40, -25);
    expect(edgeLength(g, options)).toBe(before);
  });
});
