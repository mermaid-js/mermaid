// Ported from d2 d2layouts/d2talalayout/internal/placementcost/symmetry_test.go,
// symmetry_obstructed_test.go and the reference in symmetry_reference_test.go (d2 411e9ce52).
// Not ported: the cancellation, pool and Go-only membership-representation tests. The scoring
// polls of Go have no counterpart (D775).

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
import { center, isDescendantOf, passesThrough } from '../layoutgraph/node-geometry.ts';
import { newNode, setNodeNumColumns, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { axisScore } from './axis.ts';
import { edgeLength } from './graph.ts';
import { nodeEdgeLength } from './edge-length.ts';
import { excludesNode, includingBounds, scoringNodeBounds } from './obstruction-bounds.ts';
import {
  columnCrossingCost,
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
