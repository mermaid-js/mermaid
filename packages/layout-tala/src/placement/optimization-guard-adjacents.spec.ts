// Mermaid's own code, under the MIT License: see the NOTICE file.

import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { COLUMN } from '../layoutgraph/cluster.ts';
import type { Cluster, EdgeAbduction } from '../layoutgraph/cluster.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, newGraph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import { newTree } from '../layoutgraph/tree.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import { MAX_OPTIMIZATION_WORK_UNITS, OptimizationWorkGuard } from '../limits/optimization.ts';
import { adjacents } from './metrics.ts';
import { appendOptimizerTreeNears, optimizerAdjacents } from './optimization-guard-adjacents.ts';
import { optimizerTreeRoot } from './optimization-guard-ancestry.ts';

function placedNode(g: ReturnType<typeof newGraph>, id: number, x: number, y: number) {
  const node = newNode(id, 20, 20);
  node.topLeft = newPoint(x, y);
  addNewNodeToContainer(g, undefined, node);
  return node;
}

describe('optimizerTreeRoot', () => {
  it('walks to the root and rejects cycles', () => {
    const g = newGraph();
    const guard = new OptimizationWorkGuard('TreeRoot', MAX_OPTIMIZATION_WORK_UNITS);
    expect(optimizerTreeRoot(undefined, guard)).toBeUndefined();

    const a = placedNode(g, 1, 0, 0);
    const b = placedNode(g, 2, 10, 0);
    const root: Tree = newTree(a);
    const child: Tree = newTree(b);
    child.parent = root;
    root.children.push(child);
    expect(optimizerTreeRoot(child, guard)).toBe(root);

    root.parent = child;
    expect(() => optimizerTreeRoot(child, guard)).toThrow('cycle in tree ancestry');
  });
});

describe('appendOptimizerTreeNears and optimizerAdjacents member nears', () => {
  it('collects nears from cluster, sequence, and tree members and rejects shared tree nodes', () => {
    const g = newGraph();
    const guard = new OptimizationWorkGuard('Adjacents', MAX_OPTIMIZATION_WORK_UNITS);

    const target = placedNode(g, 10, 200, 0);
    const cNode = placedNode(g, 1, 0, 0);
    const sNode = placedNode(g, 2, 20, 0);
    const tNode = placedNode(g, 3, 40, 0);
    const tChildNode = placedNode(g, 4, 60, 0);
    cNode.nears.add(target);
    sNode.nears.add(target);
    tChildNode.nears.add(target);

    const vessel = placedNode(g, 5, 0, 0);
    vessel.isClusterVessel = true;
    const cluster: Cluster = {
      nodes: [cNode],
      vessel,
      graph: g,
      container: undefined,
      arrangement: COLUMN,
      desiredArrangement: COLUMN,
      padding: 10,
      edgeAbductions: [],
      fixedSize: false,
    };
    g.clusters.set(vessel, cluster);
    g.sequences.set(vessel, {
      vessel,
      nodes: [sNode],
      graph: g,
      edgeAbductions: [],
      container: undefined,
    });
    const childTree: Tree = newTree(tChildNode);
    const rootTree: Tree = newTree(tNode);
    rootTree.children.push(childTree);
    childTree.parent = rootTree;
    g.trees.set(vessel, [rootTree]);

    expect(optimizerAdjacents(vessel, undefined, guard)).toEqual([target, target, target]);
    expect(adjacents(vessel, undefined)).toEqual([target, target, target]);
    expect(appendOptimizerTreeNears([], undefined, guard)).toEqual([]);

    rootTree.children.push(childTree);
    expect(() => appendOptimizerTreeNears([], rootTree, guard)).toThrow(
      'cycle or shared child in a tree'
    );
  });

  it('resolves abducted endpoints in both directions including self-loops', () => {
    const g = newGraph();
    const a = placedNode(g, 1, 0, 0);
    const b = placedNode(g, 2, 100, 0);
    const orig = placedNode(g, 3, 200, 0);
    const e1 = newEdge(a, b);
    e1.id = 1;
    const e2 = newEdge(a, a);
    e2.id = 2;
    a.edges.push(e1, e2);
    const abductions: EdgeAbduction[] = [
      {
        edge: e1,
        originallyFrom: undefined,
        originallyTo: orig,
        currentFrom: a,
        currentTo: b,
      },
      {
        edge: e2,
        originallyFrom: orig,
        originallyTo: undefined,
        currentFrom: a,
        currentTo: a,
      },
    ];
    expect(adjacents(a, abductions)).toEqual([orig, orig]);
  });
});
