// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/symmetry_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/symmetry_test.go,
// symmetry_obstructed_test.go and the reference in symmetry_reference_test.go (d2 411e9ce52).
// Not ported: the cancellation and pool tests. The scoring polls of Go have no counterpart
// (D775). TestSymmetryFrameMembershipRepresentationsAgree is ported without its threshold loop:
// the port has no set threshold, so the comparison with the reference runs once.

import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { GoRand } from '../go-rand/rand.ts';
import { entityId } from '../layoutgraph/id.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import {
  addNewNodeToContainer,
  addNodeToContainer,
  addNodeUnchecked,
  connect,
  newGraph,
} from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isActiveCluster } from '../layoutgraph/cluster.ts';
import type { Cluster, EdgeAbduction } from '../layoutgraph/cluster.ts';
import { isActiveSequence } from '../layoutgraph/sequence.ts';
import type { Sequence } from '../layoutgraph/sequence.ts';
import type { Point } from '../geo/point.ts';
import {
  center,
  distanceTo,
  isDescendantOf,
  overlapsAlongDimension,
  passesThrough,
} from '../layoutgraph/node-geometry.ts';
import { newNode, setNodeNumColumns, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { axisScore } from './axis.ts';
import { edgeLength } from './graph.ts';
import { nodeEdgeLength } from './edge-length.ts';
import { excludesNode, includingBounds, scoringNodeBounds } from './obstruction-bounds.ts';
import {
  columnCrossingCost,
  isMirrored,
  nodeSymmetry,
  nodeSymmetryWith,
  nodesSymmetry,
  obstructed,
  symmetryScore,
} from './symmetry.ts';

function at(node: Node, x: number, y: number): Node {
  node.topLeft = newPoint(x, y);
  return node;
}

/** Go's `graph.AddNode` for a placed node, then `AddNodeToContainer(nil, n)`. */
function placed(g: Graph, id: number, w: number, h: number, x: number, y: number): Node {
  const n = at(newNode(entityId(id), w, h), x, y);
  addNodeUnchecked(g, n);
  addNodeToContainer(g, undefined, n);
  return n;
}

function score(node: Node, neighbors: Node[]): { score: number; matched: Set<Node> } {
  const r = symmetryScore(node, neighbors);
  const matched = new Set<Node>();
  r.matched.forEach((m, i) => {
    if (m) matched.add(neighbors[i] as Node);
  });
  return { score: r.score, matched };
}

describe('nodeSymmetry', () => {
  it('TestIsLocallySymmetrical', () => {
    const g = newGraph();
    const a = newNode(1, 5, 5);
    const b = newNode(2, 5, 5);
    const c = newNode(3, 5, 5);
    addNodeUnchecked(g, a);
    addNodeUnchecked(g, b);
    addNodeUnchecked(g, c);
    at(a, 0, 2);
    at(b, 0, 10);
    at(c, 0, 4);
    connect(g, a, c);
    connect(g, b, c);
    computeCellSize(g);
    const sym = (n: Node) => nodeSymmetryWith(n, undefined, true);

    expect(sym(a)).toBe(0);
    expect(sym(b)).toBe(0);
    expect(sym(c)).toBe(0);

    at(c, 0, 6);
    expect(sym(a)).toBe(1);
    expect(sym(b)).toBe(1);
    expect(sym(c)).toBe(1);

    at(a, 0, 0);
    at(b, 10, 10);
    at(c, 0, 10);
    expect(sym(a)).toBe(0);
    expect(sym(b)).toBe(0);
    expect(sym(c)).toBe(0);

    at(a, 0, 10);
    at(b, 20, 10);
    at(c, 10, 0);
    expect(sym(a)).toBe(0.25);
    expect(sym(b)).toBe(0.25);
    expect(sym(c) - 0.166).toBeLessThanOrEqual(0.1);

    at(c, 10, 0);
    // Add a non symmetric node
    const d = at(newNode(1, 5, 5), 30, 30);
    addNodeUnchecked(g, d);
    connect(g, a, d);
    expect(sym(a) - 0.166).toBeLessThanOrEqual(0.1);
    expect(sym(b) - 0.166).toBeLessThanOrEqual(0.1);
    expect(sym(c) - 0.166).toBeLessThanOrEqual(0.1);
    expect(sym(d)).toBe(0);
  });
});

describe('symmetryScore', () => {
  function fiveNodes(layout: [number, number, number, number][]): Node[] {
    const g = newGraph();
    return layout.map(([id, , x, y], i) => {
      void i;
      return placed(g, id, 100, 100, x, y);
    });
  }

  it('TestComputeSymmetryScoreForAlignedNodes', () => {
    const [n1, n2, n3, n4, n5] = fiveNodes([
      [1, 0, 200, 200],
      [2, 0, 200, 0],
      [3, 0, 400, 200],
      [4, 0, 0, 200],
      [5, 0, 200, 400],
    ]) as [Node, Node, Node, Node, Node];
    const adjacent = [n2, n3, n4, n5];
    const r = score(n1, adjacent);
    expect(r.score).toBe(4.0);
    for (const n of adjacent) expect(r.matched.has(n)).toBe(true);
  });

  it('TestComputeSymmetryScoreMisalignedNodes', () => {
    const [n1, n2, n3, n4, n5] = fiveNodes([
      [1, 0, 200, 200],
      [2, 0, 0, 0],
      [3, 0, 400, 0],
      [4, 0, 400, 400],
      [5, 0, 0, 400],
    ]) as [Node, Node, Node, Node, Node];
    const adjacent = [n2, n3, n4, n5];
    const r = score(n1, adjacent);
    expect(r.score).toBe(1.0);
    for (const n of adjacent) expect(r.matched.has(n)).toBe(true);
  });

  it('TestComputeSymmetryScoreOddMisalignedNodes', () => {
    const [n1, n2, n3, n4] = fiveNodes([
      [1, 0, 200, 200],
      [2, 0, 0, 0],
      [3, 0, 400, 0],
      [4, 0, 400, 400],
    ]) as [Node, Node, Node, Node];
    // n2-n3 is preferred over n3-n4 because of the node order here
    const r = score(n1, [n2, n3, n4]);
    expect(r.score).toBe(0.5);
    expect(r.matched.has(n4)).toBe(false);
    expect(r.matched.has(n2)).toBe(true);
    expect(r.matched.has(n3)).toBe(true);
  });

  it('TestComputeSymmetryScoreOddMisalignedNodesWithObstruction', () => {
    const g = newGraph();
    const n1 = placed(g, 1, 100, 100, 400, 200);
    const n2 = placed(g, 2, 100, 100, 0, 0);
    const n3 = placed(g, 3, 100, 100, 600, 0);
    const n4 = placed(g, 4, 100, 100, 600, 400);
    placed(g, 5, 100, 500, 200, 0);
    // n3-n4 is used because n2-n3 has an obstruction
    const r = score(n1, [n2, n3, n4]);
    expect(r.score).toBe(0.5);
    expect(r.matched.has(n2)).toBe(false);
    expect(r.matched.has(n4)).toBe(true);
    expect(r.matched.has(n3)).toBe(true);
  });

  it('TestComputeSymmetryScoreObstruction', () => {
    const g = newGraph();
    const n1 = placed(g, 1, 100, 100, 200, 0);
    const n2 = placed(g, 2, 100, 0, 0, 0);
    placed(g, 3, 100, 0, 400, 0);
    const n4 = placed(g, 4, 100, 100, 600, 0);
    const r = score(n1, [n2, n4]);
    expect(r.score).toBe(0.0);
    expect(r.matched.size).toBe(0);
  });

  it('TestComputeSymmetryScoreDiagonal', () => {
    const g = newGraph();
    const n1 = placed(g, 1, 100, 100, 200, 200);
    const n2 = placed(g, 2, 100, 0, 400, 0);
    const n3 = placed(g, 3, 100, 0, 0, 400);
    const r = score(n1, [n2, n3]);
    expect(r.score).toBe(0.0);
    expect(r.matched.size).toBe(0);
  });

  it('TestConsiderSubgraphsWhenCheckingForObstructions', () => {
    // Two separate subgraphs: a -- b -- c and d -- e. SplitSubgraphs is not ported, so the
    // split is made by hand: each node's graph is the subgraph that holds it.
    const g = newGraph();
    const a = placed(g, 1, 10, 10, 0, 0);
    const b = placed(g, 2, 10, 10, 50, 0);
    const c = placed(g, 3, 10, 10, 100, 0);
    const d = placed(g, 4, 10, 10, 75, 0);
    const e = placed(g, 5, 10, 10, 75, 50);
    connect(g, a, b);
    connect(g, b, c);
    connect(g, d, e);

    const first = newGraph();
    first.nodes = [a, b, c];
    first.edges = g.edges.slice(0, 2);
    first.containers = g.containers;
    const second = newGraph();
    second.nodes = [d, e];
    second.edges = g.edges.slice(2);
    second.containers = g.containers;
    for (const n of first.nodes) n.graph = first;
    for (const n of second.nodes) n.graph = second;
    expect(first.nodes).toHaveLength(3);
    expect(second.nodes).toHaveLength(2);
    first.cellSize = g.cellSize;

    const length = nodeEdgeLength(b, { includeNodeSizes: true });
    // 80 is the length a -- b = 40 + b -- c = 40. Anything more considers the obstruction d.
    expect(length).toBe(80);
    expect(nodeSymmetryWith(b, undefined, false)).toBe(1);
  });
});

describe('axisScore', () => {
  it('TestAxisScore', () => {
    const n1 = at(newNode(1, 101, 10), 0, 0);
    const n2 = at(newNode(2, 100, 10), 0, 100);
    expect(axisScore([n1, n2])).toBe(1.0);

    const n3 = at(newNode(3, 100, 10), 0, 200);
    expect(axisScore([n1, n2, n3])).toBe(1.0);

    at(n3, 70, 200);
    expect(axisScore([n1, n2, n3])).toBe(1.33 / 2);

    at(n2, 700, 200);
    expect(axisScore([n1, n2, n3])).toBe(0);

    at(n2, -70, 100);
    expect(axisScore([n1, n2, n3])).toBe(0.66 / 2);

    at(n2, 30, 100);
    at(n3, 30, 200);
    expect(axisScore([n1, n2, n3])).toBe((0.66 + 0.66) / 2);
  });

  it('scores a vertical axis with the 3x and 2x size multipliers', () => {
    // n1 is the tallest. n2 (30 high, between 25% and 75%) is reached by one sample line
    // (y = 50): 0.33 * 2. n3 (20 high, under 25%... no: under 25 = 25% of 100) is reached by
    // one line (y = 25): 0.33 * 3 = 0.99, which counts as 1.
    const n1 = at(newNode(1, 10, 100), 0, 0);
    const n2 = at(newNode(2, 10, 30), 100, 35);
    const n3 = at(newNode(3, 10, 20), -100, 20);
    expect(axisScore([n1, n2, n3])).toBe((0.33 * 2 + 1) / 2);
  });
});

describe('edgeLength with arrows', () => {
  it('TestSourceArrowDistanceMatchesEquivalentTargetArrow', () => {
    const makeGraph = (sourceOnly: boolean): Graph => {
      const g = newGraph();
      const left = at(newNode(1, 40, 40), 0, 0);
      const right = at(newNode(2, 40, 40), 200, 0);
      addNodeUnchecked(g, left);
      addNodeUnchecked(g, right);
      g.directions.set(undefined, Orientation.Right);
      if (sourceOnly) {
        connect(g, left, right).sourceArrowhead = TRIANGLE_ARROWHEAD;
      } else {
        connect(g, right, left).targetArrowhead = TRIANGLE_ARROWHEAD;
      }
      computeCellSize(g);
      return g;
    };
    const options = { includeNodeSizes: true, penalizeDirection: true };
    expect(edgeLength(makeGraph(true), options)).toBe(edgeLength(makeGraph(false), options));
  });
});

describe('columnCrossingCost', () => {
  it('costs crossing column edges between facing tables and nothing for other shapes', () => {
    const g = newGraph();
    const left = placed(g, 1, 100, 100, 0, 0);
    const right = placed(g, 2, 100, 100, 300, 0);
    for (const t of [left, right]) {
      setShape(t, 'Table');
      setNodeNumColumns(t, 2);
    }
    // left[0] -> right[1] crosses left[1] -> right[0]
    const e1 = connect(g, left, right);
    e1.fromTableColumnIndex = 0;
    e1.toTableColumnIndex = 1;
    const e2 = connect(g, left, right);
    e2.fromTableColumnIndex = 1;
    e2.toTableColumnIndex = 0;
    computeCellSize(g);
    expect(columnCrossingCost(left, undefined)).toBeGreaterThan(0);

    // Parallel edges do not cross.
    e1.toTableColumnIndex = 0;
    e2.toTableColumnIndex = 1;
    expect(columnCrossingCost(left, undefined)).toBe(0);

    setShape(left, 'Square');
    expect(columnCrossingCost(left, undefined)).toBe(0);
  });
});

describe('nodesSymmetry', () => {
  it('sums the node symmetry in order', () => {
    const g = newGraph();
    const n1 = placed(g, 1, 100, 100, 200, 200);
    const n2 = placed(g, 2, 100, 100, 200, 0);
    const n3 = placed(g, 3, 100, 100, 400, 200);
    const n4 = placed(g, 4, 100, 100, 0, 200);
    const n5 = placed(g, 5, 100, 100, 200, 400);
    for (const n of [n2, n3, n4, n5]) connect(g, n1, n);
    computeCellSize(g);
    const each = [n1, n2, n3, n4, n5].map((n) => nodeSymmetryWith(n, undefined, true));
    expect(nodesSymmetry([n1, n2, n3, n4, n5], undefined)).toBe(each.reduce((a, b) => a + b, 0));
  });
});

// The reference of symmetry_reference_test.go: the unoptimised obstruction check.
function refObstructed(
  centerNode: Node,
  a: Node,
  b: Node,
  sib1: readonly (Node | undefined)[],
  sib2: readonly (Node | undefined)[]
): boolean {
  const bounds = includingBounds(
    includingBounds(scoringNodeBounds(centerNode), scoringNodeBounds(a)),
    scoringNodeBounds(b)
  );
  const check = (sibs: readonly (Node | undefined)[]): boolean => {
    for (const s of sibs) {
      if (s?.topLeft === undefined || s.graph !== centerNode.graph) continue;
      if (s === centerNode || s === a || s === b) continue;
      if (excludesNode(bounds, s)) continue;
      if (isDescendantOf(centerNode, s) || isDescendantOf(a, s) || isDescendantOf(b, s)) continue;
      if (isDescendantOf(s, centerNode) || isDescendantOf(s, a) || isDescendantOf(s, b)) continue;
      if (
        passesThrough(s, center(centerNode), center(a)) ||
        passesThrough(s, center(centerNode), center(b))
      ) {
        return true;
      }
    }
    return false;
  };
  return check(sib1) || check(sib2);
}

/**
 * Go's `randomObstructionScene`: containers, nested children, unpositioned nodes and odd
 * geometry, plus a foreign node of another graph.
 */
function randomObstructionScene(rng: GoRand): { g: Graph; nodes: Node[]; foreign: Node } {
  const g = newGraph();
  let id = 1;
  const coord = (): number => {
    switch (rng.intn(40)) {
      case 0:
        return Number.NaN;
      case 1:
        return rng.intn(2) === 0 ? Infinity : -Infinity;
      case 2:
        return Number.MAX_VALUE / 2;
      default:
        return rng.intn(60) * 10;
    }
  };
  const size = (): number => {
    switch (rng.intn(40)) {
      case 0:
        return -rng.intn(5) * 10;
      case 1:
        return Number.NaN;
      default:
        return (1 + rng.intn(8)) * 10;
    }
  };
  const nodes: Node[] = [];
  const count = 6 + rng.intn(30);
  for (let i = 0; i < count; i++) {
    const w = size();
    const h = size();
    const n = newNode(entityId(id), w, h);
    id++;
    if (rng.intn(12) !== 0) {
      const x = coord();
      const y = coord();
      n.topLeft = newPoint(x, y);
    }
    let parent: Node | undefined;
    if (nodes.length > 0 && rng.intn(4) === 0) {
      parent = nodes[rng.intn(nodes.length)];
      if (parent !== undefined && !parent.isContainer) parent.isContainer = true;
    }
    addNewNodeToContainer(g, parent, n);
    nodes.push(n);
  }
  const other = newGraph();
  const fw = 30;
  const foreign = newNode(entityId(id), fw, fw);
  const fx = coord();
  const fy = coord();
  foreign.topLeft = newPoint(fx, fy);
  addNewNodeToContainer(other, undefined, foreign);
  return { g, nodes, foreign };
}

describe('obstructed', () => {
  it('TestObstructedMatchesReference', () => {
    const rng = new GoRand(7);
    const positioned = (nodes: Node[]): Node | undefined => {
      for (let i = 0; i < 100; i++) {
        const n = nodes[rng.intn(nodes.length)] as Node;
        if (n.topLeft !== undefined) return n;
      }
      return undefined;
    };
    let compared = 0;
    let obstructedCount = 0;
    for (let trial = 0; trial < 3000; trial++) {
      const { g, nodes, foreign } = randomObstructionScene(rng);
      const c = positioned(nodes);
      const a = positioned(nodes);
      const b = positioned(nodes);
      if (c === undefined || a === undefined || b === undefined) continue;
      const pick = (): (Node | undefined)[] => {
        const sibs: (Node | undefined)[] = [];
        if (rng.intn(3) === 0) {
          sibs.push(...(g.containers.get(undefined) ?? []));
        } else {
          const n = rng.intn(90);
          for (let i = 0; i < n; i++) {
            switch (rng.intn(25)) {
              case 0:
                sibs.push(undefined);
                break;
              case 1:
                sibs.push(foreign);
                break;
              case 2:
                sibs.push(c);
                break;
              default:
                sibs.push(nodes[rng.intn(nodes.length)]);
            }
          }
        }
        return sibs;
      };
      const sib1 = pick();
      const sib2 = pick();
      const want = refObstructed(c, a, b, sib1, sib2);
      expect(obstructed(c, a, b, sib1, sib2), `trial ${trial}`).toBe(want);
      compared++;
      if (want) obstructedCount++;
    }
    expect(compared).toBeGreaterThanOrEqual(1000);
    expect(obstructedCount).toBeGreaterThanOrEqual(50);
    expect(compared - obstructedCount).toBeGreaterThanOrEqual(50);
  });
});

/** Go's `newWideSymmetryGraph`: a hub with many neighbors and a container with protruding children. */
function newWideSymmetryGraph(): Graph {
  const g = newGraph();
  const hub = at(newNode(1, 40, 40), 1000, 1000);
  addNewNodeToContainer(g, undefined, hub);
  let id = 2;
  let previous: Node | undefined;
  for (let i = 0; i < 20; i++) {
    for (const side of [-1, 1]) {
      const n = newNode(id++, 30, 30);
      const offset = 100 + 40 * (i % 5);
      if (i % 2 === 0) at(n, 1005 + side * offset, 1005 + Math.trunc(i / 5) * 50);
      else at(n, 1005 + Math.trunc(i / 5) * 50, 1005 + side * offset);
      addNewNodeToContainer(g, undefined, n);
      connect(g, hub, n);
      if (i % 7 === 0) connect(g, n, hub);
      if (previous !== undefined && i % 3 === 0) connect(g, previous, n);
      previous = n;
    }
  }
  const container = at(newNode(id++, 300, 300), 1500, 1500);
  container.isContainer = true;
  addNewNodeToContainer(g, undefined, container);
  for (let i = 0; i < 3; i++) {
    const child = at(newNode(id++, 30, 30), 1550 + i * 60, 1550);
    addNewNodeToContainer(g, container, child);
    connect(g, child, hub);
    connect(g, child, g.nodes[2 + i] as Node);
  }
  connect(g, container, hub);
  computeCellSize(g);
  return g;
}

// The original symmetry implementation of symmetry_reference_test.go, translated literally
// (no context, polling or scratch pools), as the reference for the frame-based one.
function refNodesSymmetry(
  nodes: readonly Node[],
  abductions: readonly EdgeAbduction[] | undefined
): number {
  let sum = 0;
  for (const node of nodes) sum += refNodeSymmetry(node, abductions, true);
  return sum;
}

function refExportedNodeSymmetry(
  node: Node,
  abductions: readonly EdgeAbduction[] | undefined
): number {
  return refNodeSymmetry(node, abductions, true);
}

function refNodeSymmetry(
  node: Node,
  edgeAbductions: readonly EdgeAbduction[] | undefined,
  checkNeighbors: boolean
): number {
  let total = 0;
  let maxScore = 0;
  const abds = edgeAbductions ?? [];
  const used: boolean[] = abds.map(() => false);
  let deduped: Node[] = [];
  const added = new Set<Node>();
  const graph = node.graph as Graph;

  if (node.isContainer) {
    const childNodes: Node[] = [];
    if (edgeAbductions === undefined) {
      for (const child of graph.containers.get(node) ?? []) {
        for (const e of child.edges) {
          const adj = e.from === child ? e.to : e.from;
          if (!isDescendantOf(adj.container, node)) {
            added.add(child);
            childNodes.push(child);
            break;
          }
        }
      }
    } else {
      for (let i = 0; i < abds.length; i++) {
        const abd = abds[i] as EdgeAbduction;
        if (used[i] === true) continue;
        if (abd.currentFrom === node && abd.originallyFrom !== undefined) {
          used[i] = true;
          if (added.has(abd.originallyFrom)) continue;
          added.add(abd.originallyFrom);
          childNodes.push(abd.originallyFrom);
        }
        if (abd.currentTo === node && abd.originallyTo !== undefined) {
          used[i] = true;
          if (added.has(abd.originallyTo)) continue;
          added.add(abd.originallyTo);
          childNodes.push(abd.originallyTo);
        }
      }
    }
    for (const child of childNodes) {
      total += refNodeSymmetry(child, edgeAbductions, checkNeighbors);
      maxScore++;
    }
  }

  for (const e of node.edges) {
    const adjacentNode = e.from === node ? e.to : e.from;
    let replacement = adjacentNode;
    let connectedToChild = false;
    if (node.isContainer) {
      for (let i = 0; i < abds.length; i++) {
        const abd = abds[i] as EdgeAbduction;
        if (
          abd.currentFrom === node &&
          abd.currentTo === adjacentNode &&
          abd.originallyFrom !== undefined
        ) {
          connectedToChild = true;
          break;
        }
        if (abd.currentFrom === adjacentNode && abd.currentTo === node) {
          used[i] = true;
          if (abd.originallyTo !== undefined) {
            connectedToChild = true;
            break;
          }
        }
      }
    }
    if (connectedToChild) continue;

    for (let i = 0; i < abds.length; i++) {
      const abd = abds[i] as EdgeAbduction;
      if (used[i] === true) continue;
      if (abd.currentFrom?.isClusterVessel === true) continue;
      if (abd.currentTo?.isClusterVessel === true) continue;
      if (
        (abd.currentFrom !== undefined && graph.sequences.has(abd.currentFrom)) ||
        (abd.currentTo !== undefined && graph.sequences.has(abd.currentTo))
      ) {
        continue;
      }
      if (abd.currentFrom === node && abd.currentTo === adjacentNode) {
        used[i] = true;
        if (abd.originallyTo !== undefined) replacement = abd.originallyTo;
        break;
      }
      if (abd.currentFrom === adjacentNode && abd.currentTo === node) {
        used[i] = true;
        if (abd.originallyFrom !== undefined) replacement = abd.originallyFrom;
        break;
      }
    }
    if (isActiveCluster(replacement.cluster)) replacement = (replacement.cluster as Cluster).vessel;
    else if (isActiveSequence(replacement.sequence)) {
      replacement = (replacement.sequence as Sequence).vessel;
    }
    if (added.has(replacement)) continue;
    deduped.push(replacement);
    added.add(replacement);
  }

  for (const abd of abds) {
    let connected: Node | undefined;
    if (abd.originallyFrom === node) {
      connected =
        abd.originallyTo !== undefined &&
        abd.currentTo !== undefined &&
        !abd.currentTo.isClusterVessel &&
        !graph.sequences.has(abd.currentTo)
          ? abd.originallyTo
          : abd.currentTo;
    }
    if (abd.originallyTo === node) {
      connected =
        abd.originallyFrom !== undefined &&
        abd.currentFrom !== undefined &&
        !abd.currentFrom.isClusterVessel &&
        !graph.sequences.has(abd.currentFrom)
          ? abd.originallyFrom
          : abd.currentFrom;
    }
    if (connected !== undefined) {
      if (added.has(connected)) continue;
      deduped.push(connected);
      added.add(connected);
    }
  }

  for (let i = 0; i < deduped.length; i++) {
    const d = distanceTo(node, deduped[i] as Node, true);
    if (d > 1200) {
      deduped = [...deduped.slice(0, i), ...deduped.slice(i + 1)];
      i--;
    }
  }

  const matched: boolean[] = deduped.map(() => false);
  total += refComputeSymmetryScoreInto(node, deduped, matched);
  maxScore += deduped.length;

  if (checkNeighbors) {
    deduped.forEach((adjacentNode, i) => {
      if (matched[i] === true) return;
      total += refNodeSymmetry(adjacentNode, edgeAbductions, false);
    });
  }
  if (maxScore === 0) return 0.0;
  return total / maxScore;
}

function refComputeSymmetryScoreInto(
  node: Node,
  neigh: readonly Node[],
  matched: boolean[]
): number {
  const n = neigh.length;
  if (n < 2) return 0;
  matched.fill(false);
  let total = 0;
  const graph = node.graph as Graph;
  const ownSiblings = graph.containers.get(node.container) ?? [];
  let otherSiblings: readonly Node[] = [];
  for (let i = 0; i < n; i++) {
    const n1 = neigh[i] as Node;
    if (matched[i] === true) continue;
    otherSiblings =
      n1.container !== node.container ? (graph.containers.get(n1.container) ?? []) : [];
    let bestIdx = -1;
    let best = 0;
    for (let j = i + 1; j < n; j++) {
      if (matched[j] === true) continue;
      const n2 = neigh[j] as Node;
      if (n1.container !== n2.container) continue;
      const area1 = n1.width * n1.height;
      const area2 = n2.width * n2.height;
      if (area1 > 2 * area2 || area2 > 2 * area1) continue;
      let ms = -Infinity;
      for (const isX of [true, false]) {
        const tl = node.topLeft as Point;
        const axis = isX ? tl.x + node.width / 2 : tl.y + node.height / 2;
        if (isMirrored(n1, n2, isX, axis)) {
          ms =
            overlapsAlongDimension(node, n1, isX, true) &&
            overlapsAlongDimension(node, n2, isX, true)
              ? 2
              : 0.5;
          break;
        }
      }
      if (ms < 0) continue;
      if (refObstructed(node, n1, n2, ownSiblings, otherSiblings)) continue;
      if (ms > best) {
        best = ms;
        bestIdx = j;
        if (ms === 2) break;
      }
    }
    if (bestIdx !== -1) {
      matched[i] = true;
      matched[bestIdx] = true;
      total += best;
    }
  }
  return total;
}

describe('TestSymmetryFrameMembershipRepresentationsAgree', () => {
  const g = newWideSymmetryGraph();
  const abductions: EdgeAbduction[] = [];
  for (const e of g.edges) {
    if (e.from.container !== undefined) {
      abductions.push({
        edge: e,
        originallyFrom: e.from,
        originallyTo: undefined,
        currentFrom: e.from.container,
        currentTo: e.to,
      });
    }
  }

  // The children's edges abducted to their container with both originals set.
  const bothEnds: EdgeAbduction[] = abductions.map((abd) => ({
    ...abd,
    originallyTo: abd.edge.to,
  }));
  // The same edges as seen from the hub: the hub's end is the current source, the container
  // the current target, so that the container's neighbor resolves to the child.
  const reversed: EdgeAbduction[] = abductions.map((abd) => ({
    edge: abd.edge,
    originallyFrom: abd.edge.to,
    originallyTo: abd.edge.from,
    currentFrom: abd.edge.to,
    currentTo: abd.edge.from.container,
  }));

  it.each([
    ['no abductions', undefined],
    ['abductions', abductions],
    ['abductions at both ends', bothEnds],
    ['reversed abductions', reversed],
  ] as const)('matches the reference with %s', (_name, abd) => {
    const got: number[] = [];
    const want: number[] = [];
    for (const node of g.nodes) {
      for (const checkNeighbors of [true, false]) {
        got.push(nodeSymmetryWith(node, abd, checkNeighbors));
        want.push(refNodeSymmetry(node, abd, checkNeighbors));
      }
      expect(nodeSymmetry(node, abd)).toBe(refExportedNodeSymmetry(node, abd));
    }
    got.push(nodesSymmetry(g.nodes, abd));
    want.push(refNodesSymmetry(g.nodes, abd));
    expect(got.length).toBe(want.length);
    got.forEach((value, i) => expect(Object.is(value, want[i]), `value ${i}`).toBe(true));
    expect(
      want.some((v) => v !== 0),
      'fixture produced no symmetry'
    ).toBe(true);
  });
});
