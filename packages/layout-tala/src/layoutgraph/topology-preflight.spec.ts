// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/atomicity_p1_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/atomicity_p1_test.go,
// topology_limit_text_test.go and preflight_hints_test.go (d2 411e9ce52):
// TestEnginePreflightFindsHiddenOversizedTopologyAndAllowsNilTreeRoot,
// TestEnginePreflightBoundsCapacityDepthCyclesAndNilRecords,
// TestTopologyLimitErrorsDoNotNameTheReference and TestValidateEngineGraphHintsMatchMaps.
//
// An array has no spare capacity, so the tests that reserve a slice's capacity fill the list
// with references to one record instead, which crosses the same limit with the same text.
// The port has no hints, so the hints test keeps what it checks besides: graphs that share
// nodes and edges answer the same however often and in whatever order they are validated.
import { describe, expect, it } from 'vitest';
import {
  MAX_ENGINE_NODES,
  MAX_ENGINE_ROUTE_POINTS,
  MAX_ENGINE_TREE_DEPTH,
} from '../limits/work.ts';
import type { Cluster } from './cluster.ts';
import type { Edge } from './edge.ts';
import { addNewNodeToContainer, addNodeUnchecked, connect, newGraph } from './graph.ts';
import type { Graph } from './graph.ts';
import { newNode } from './node.ts';
import type { Node } from './node.ts';
import type { Sequence } from './sequence.ts';
import { MAX_TOPOLOGY_REFERENCES } from './structure-limits.ts';
import { TopologyError } from './topology-preflight-errors.ts';
import {
  validate,
  validateEngineGraph,
  validateSubgraphCombination,
} from './topology-preflight.ts';
import { newTree } from './tree.ts';

function addNode(g: Graph, id: number): Node {
  const node = newNode(id, 1, 1);
  addNodeUnchecked(g, node);
  return node;
}

function newCluster(vessel: Node, nodes: Node[], graph: Graph): Cluster {
  return {
    vessel,
    nodes,
    arrangement: '',
    desiredArrangement: '',
    graph,
    edgeAbductions: [],
    padding: 0,
    fixedSize: false,
    container: undefined,
  };
}

function newSequence(vessel: Node, graph: Graph): Sequence {
  return { vessel, nodes: [], graph, edgeAbductions: [], container: undefined };
}

/** The error a validation throws, or `undefined`. */
function preflightError(graph: Graph | undefined): unknown {
  try {
    validateEngineGraph('test', graph);
  } catch (error) {
    return error;
  }
  return undefined;
}

const REFERENCE_LIMIT = `topology references exceed limit ${MAX_TOPOLOGY_REFERENCES}`;

describe('validateEngineGraph', () => {
  it('refuses no graph', () => {
    expect(() => validate('test', undefined)).toThrow(
      new TopologyError('TALA engine requires a graph')
    );
  });

  it('finds oversized topology hidden outside the node list', () => {
    const g = newGraph();
    const hidden = Array.from({ length: MAX_ENGINE_NODES + 1 }, (_, i) => newNode(i + 1, 1, 1));
    g.containers.set(undefined, hidden);
    expect(() => validateEngineGraph('test', g)).toThrow(
      new TopologyError(`TALA engine unique node count exceeds limit ${MAX_ENGINE_NODES}`)
    );
  });

  it('allows trees keyed by the root', () => {
    const valid = newGraph();
    valid.trees.set(undefined, [newTree(newNode(1, 1, 1))]);
    expect(preflightError(valid)).toBeUndefined();
  });

  it('bounds the references of all lists together', () => {
    const g = newGraph();
    const node = newNode(1, 1, 1);
    g.nodes = Array.from({ length: MAX_TOPOLOGY_REFERENCES + 2 }, () => node);
    expect(() => validateEngineGraph('test', g)).toThrow(
      new TopologyError(`TALA engine ${REFERENCE_LIMIT}`)
    );
  });

  it('bounds the route points', () => {
    const g = newGraph();
    const edge = connect(g, addNode(g, 1), addNode(g, 2));
    const point = { x: 0, y: 0 };
    edge.points = Array.from({ length: MAX_ENGINE_ROUTE_POINTS + 1 }, () => point);
    expect(() => validateEngineGraph('test', g)).toThrow(
      new TopologyError(`TALA engine route point count exceeds limit ${MAX_ENGINE_ROUTE_POINTS}`)
    );
  });

  it('refuses a missing structural child', () => {
    const g = newGraph();
    g.containers.set(undefined, [undefined as unknown as Node]);
    expect(() => validateEngineGraph('test', g)).toThrow(
      new TopologyError('TALA engine topology contains nil container child')
    );
  });

  it('refuses a descendant cycle', () => {
    const g = newGraph();
    const a = addNode(g, 1);
    const b = addNode(g, 2);
    a.isContainer = true;
    b.isContainer = true;
    g.containers.set(a, [b]);
    g.containers.set(b, [a]);
    expect(() => validateEngineGraph('test', g)).toThrow(
      new TopologyError('TALA engine descendant cycle detected at node 1')
    );
  });

  it('bounds the container depth', () => {
    const g = newGraph();
    let parent: Node | undefined;
    for (let i = 0; i <= MAX_ENGINE_TREE_DEPTH; i++) {
      const node = addNode(g, i + 1);
      node.isContainer = true;
      node.container = parent;
      g.containers.set(parent, [node]);
      parent = node;
    }
    expect(() => validateEngineGraph('test', g)).toThrow(
      new TopologyError(`TALA engine container parent depth exceeds limit ${MAX_ENGINE_TREE_DEPTH}`)
    );
  });

  it('bounds the descendant depth where the parent links are short', () => {
    const g = newGraph();
    let parent: Node | undefined;
    for (let i = 0; i <= MAX_ENGINE_TREE_DEPTH; i++) {
      const node = addNode(g, i + 1);
      node.isContainer = true;
      g.containers.set(parent, [node]);
      parent = node;
    }
    expect(() => validateEngineGraph('test', g)).toThrow(
      new TopologyError(`TALA engine descendant depth exceeds limit ${MAX_ENGINE_TREE_DEPTH}`)
    );
  });

  it('refuses a tree child cycle', () => {
    const g = newGraph();
    const a = newTree(newNode(1, 1, 1));
    const b = newTree(newNode(2, 1, 1));
    a.children = [b];
    b.children = [a];
    g.trees.set(undefined, [a]);
    expect(() => validateEngineGraph('test', g)).toThrow(
      new TopologyError('TALA engine tree child cycle detected')
    );
  });

  it('refuses an effective container cycle', () => {
    const g = newGraph();
    const a = addNode(g, 1);
    const b = addNode(g, 2);
    const vesselA = addNode(g, 3);
    const vesselB = addNode(g, 4);
    vesselA.isClusterVessel = true;
    vesselB.isClusterVessel = true;
    const clusterA = newCluster(vesselA, [a], g);
    const clusterB = newCluster(vesselB, [b], g);
    a.cluster = clusterA;
    b.cluster = clusterB;
    vesselA.container = b;
    vesselB.container = a;
    g.clusters.set(vesselA, clusterA);
    g.clusters.set(vesselB, clusterB);
    expect(() => validateEngineGraph('test', g)).toThrow(
      /^TALA engine effective container parent cycle detected at node \d$/
    );
  });

  it('bounds the effective container depth', () => {
    const g = newGraph();
    const members: Node[] = [];
    const vessels: Node[] = [];
    for (let i = 0; i <= MAX_ENGINE_TREE_DEPTH; i++) {
      members.push(addNode(g, i + 1));
      const vessel = addNode(g, 10_000 + i);
      vessel.isClusterVessel = true;
      vessels.push(vessel);
    }
    for (const [i, member] of members.entries()) {
      const vessel = vessels[i] as Node;
      const cluster = newCluster(vessel, [member], g);
      member.cluster = cluster;
      vessel.container = members[i + 1];
      g.clusters.set(vessel, cluster);
    }
    expect(() => validateEngineGraph('test', g)).toThrow(
      new TopologyError(
        `TALA engine effective container parent depth exceeds limit ${MAX_ENGINE_TREE_DEPTH}`
      )
    );
  });

  describe.each([
    {
      name: 'cluster ancestry',
      setOwner: (member: Node, vessel: Node, graph: Graph): void => {
        const cluster = newCluster(vessel, [], graph);
        member.cluster = cluster;
        graph.clusters.set(vessel, cluster);
      },
    },
    {
      name: 'sequence ancestry',
      setOwner: (member: Node, vessel: Node, graph: Graph): void => {
        const sequence = newSequence(vessel, graph);
        member.sequence = sequence;
        graph.sequences.set(vessel, sequence);
      },
    },
  ])('$name', ({ setOwner }) => {
    it('refuses a cycle', () => {
      const g = newGraph();
      const a = addNode(g, 1);
      const b = addNode(g, 2);
      setOwner(a, b, g);
      setOwner(b, a, g);
      expect(() => validateEngineGraph('test', g)).toThrow(
        new TopologyError('TALA engine ancestry parent cycle detected at node 1')
      );
    });

    it('bounds the depth', () => {
      const g = newGraph();
      const nodes = Array.from({ length: MAX_ENGINE_TREE_DEPTH + 1 }, (_, i) => addNode(g, i + 1));
      for (let i = 0; i + 1 < nodes.length; i++)
        setOwner(nodes[i] as Node, nodes[i + 1] as Node, g);
      expect(() => validateEngineGraph('test', g)).toThrow(
        new TopologyError(
          `TALA engine ancestry parent depth exceeds limit ${MAX_ENGINE_TREE_DEPTH}`
        )
      );
    });
  });
});

describe('the reference limit (TestTopologyLimitErrorsDoNotNameTheReference)', () => {
  it('does not name the reference that crossed it', () => {
    const g = newGraph();
    const reserving = newNode(1, 100, 100);
    addNewNodeToContainer(g, undefined, reserving);
    const child = newNode(2, 10, 10);
    addNewNodeToContainer(g, reserving, child);
    g.containers.set(
      reserving,
      Array.from({ length: MAX_TOPOLOGY_REFERENCES - 40 }, () => child)
    );
    const many = newNode(3, 400, 100);
    addNewNodeToContainer(g, undefined, many);
    for (let i = 0; i < 30; i++) addNewNodeToContainer(g, many, newNode(10 + i, 5, 5));
    expect(() => validateEngineGraph('test', g)).toThrow(
      new TopologyError(`TALA engine ${REFERENCE_LIMIT}`)
    );
  });

  it('has the CombineSubgraphs text for a node whose edge list crosses it', () => {
    const g = newGraph();
    const a = newNode(1, 10, 10);
    const b = newNode(2, 10, 10);
    addNewNodeToContainer(g, undefined, a);
    addNewNodeToContainer(g, undefined, b);
    const edge = connect(g, a, b);
    a.edges = Array.from({ length: MAX_TOPOLOGY_REFERENCES + 1 }, () => edge);
    expect(() => validateSubgraphCombination([g])).toThrow(
      new TopologyError(`TALA CombineSubgraphs ${REFERENCE_LIMIT}`)
    );
  });
});

describe('validateSubgraphCombination', () => {
  it('accepts subgraphs that share records, and refuses a missing graph or record', () => {
    const g = newGraph();
    const a = newNode(1, 10, 10);
    const b = newNode(2, 10, 10);
    addNewNodeToContainer(g, undefined, a);
    addNewNodeToContainer(g, undefined, b);
    const edge = connect(g, a, b);
    const sub = newGraph();
    sub.nodes = [a];
    sub.edges = [edge];
    expect(() => validateSubgraphCombination([g, sub])).not.toThrow();
    expect(() => validateSubgraphCombination([g, undefined])).toThrow(
      new TopologyError('TALA CombineSubgraphs received a nil graph')
    );
    a.edges.push(undefined as unknown as Edge);
    expect(() => validateSubgraphCombination([sub])).toThrow(
      new TopologyError('TALA CombineSubgraphs node-owned topology contains nil node edge')
    );
    a.edges.pop();
    a.container = b;
    b.container = a;
    expect(() => validateSubgraphCombination([sub])).toThrow(
      new TopologyError('TALA engine container parent cycle detected at node 1')
    );
  });
});

/** A small nested graph with edges, and a second graph that shares some of its records. */
function sharedGraphs(): { g: Graph; sub: Graph; nodes: Node[] } {
  const g = newGraph();
  const nodes: Node[] = [];
  for (let i = 0; i < 12; i++) {
    const node = newNode(i + 1, 10, 10);
    addNewNodeToContainer(g, i % 3 === 0 ? undefined : nodes[i - (i % 3)], node);
    nodes.push(node);
  }
  for (let i = 0; i + 4 < nodes.length; i++) connect(g, nodes[i] as Node, nodes[i + 4] as Node);
  const sub = newGraph();
  sub.nodes = g.nodes.filter((_, i) => i % 2 === 0);
  sub.edges = g.edges.filter((_, i) => i % 2 === 1);
  return { g, sub, nodes };
}

describe('graphs that share records (TestValidateEngineGraphHintsMatchMaps)', () => {
  const malformed: {
    name: string;
    spoil: (g: Graph, nodes: Node[]) => void;
    error: string | undefined;
    subError?: string;
  }[] = [
    { name: 'well formed', spoil: () => undefined, error: undefined },
    {
      name: 'a parent cycle',
      spoil: (_g, nodes) => {
        (nodes[0] as Node).container = nodes[1];
      },
      error: 'TALA engine container parent cycle detected at node 1',
      subError: 'TALA engine container parent cycle detected at node 1',
    },
    {
      name: 'a node listed twice',
      spoil: (g) => {
        g.nodes.push(g.nodes[3] as Node);
      },
      error: undefined,
    },
    {
      name: 'an edge to a node outside the graph',
      spoil: (g) => {
        (g.edges[0] as Edge).to = newNode(9000, 10, 10);
      },
      error: undefined,
    },
    {
      name: 'a missing edge in a node',
      spoil: (_g, nodes) => {
        (nodes[0] as Node).edges.push(undefined as unknown as Edge);
      },
      error: 'TALA engine topology contains nil node edge',
      subError: 'TALA engine topology contains nil node edge',
    },
    {
      name: 'a deep chain of containers outside the node list',
      spoil: (_g, nodes) => {
        let current = nodes[0] as Node;
        for (let d = 0; d < MAX_ENGINE_TREE_DEPTH; d++) {
          const parent = newNode(10_000 + d, 10, 10);
          current.container = parent;
          current = parent;
        }
      },
      error: `TALA engine container parent depth exceeds limit ${MAX_ENGINE_TREE_DEPTH}`,
      subError: `TALA engine container parent depth exceeds limit ${MAX_ENGINE_TREE_DEPTH}`,
    },
    {
      name: 'a missing node',
      spoil: (g) => {
        g.nodes.push(undefined as unknown as Node);
      },
      error: 'graph node at index 12 is nil',
    },
  ];

  it.each(malformed)('$name: every validation answers the same', (c) => {
    const { g, sub, nodes } = sharedGraphs();
    c.spoil(g, nodes);
    const message = (graph: Graph): string | undefined => {
      const error = preflightError(graph);
      return error instanceof TopologyError ? error.message : (error as undefined);
    };
    for (const order of [
      [g, sub, g, sub],
      [sub, g, sub, g],
    ]) {
      for (const graph of order) {
        expect(message(graph)).toBe(graph === g ? c.error : c.subError);
      }
    }
  });
});

describe('the tree checks', () => {
  function forest(): {
    g: Graph;
    root: ReturnType<typeof newTree>;
    child: ReturnType<typeof newTree>;
  } {
    const g = newGraph();
    const root = newTree(addNode(g, 1));
    const child = newTree(addNode(g, 2));
    child.parent = root;
    root.children = [child];
    g.trees.set(undefined, [root]);
    g.nodeToTree.set(root.node, root);
    g.nodeToTree.set(child.node, child);
    return { g, root, child };
  }
  const message = (g: Graph): string | undefined =>
    (preflightError(g) as Error | undefined)?.message;

  it('accepts an installed forest with its aliases, and a root under a placement wrapper', () => {
    const { g, root } = forest();
    expect(message(g)).toBeUndefined();
    const wrapper = newTree(newNode(3, 1, 1));
    wrapper.children = [root];
    root.parent = wrapper;
    expect(message(g)).toBeUndefined();
    wrapper.children = [root, root];
    expect(message(g)).toBe('TALA engine tree root has an inconsistent placement parent');
  });

  it('refuses a tree with two owners', () => {
    const twice = forest();
    twice.g.trees.set(twice.child.node, [twice.root]);
    expect(message(twice.g)).toBe('TALA engine tree is listed as more than one root');

    const repeated = forest();
    repeated.root.children = [repeated.child, repeated.child];
    expect(message(repeated.g)).toBe('TALA engine tree is repeated under one parent');

    const shared = forest();
    const other = newTree(addNode(shared.g, 3));
    other.parent = shared.root;
    other.children = [shared.child];
    shared.root.children = [shared.child, other];
    expect(message(shared.g)).toBe('TALA engine tree child has an inconsistent parent');

    const installed = forest();
    installed.g.trees.set(installed.child.node, [installed.child]);
    expect(message(installed.g)).toBe('TALA engine tree is listed as more than one root');
  });

  it('refuses a parent cycle, a stale child link and a node in two trees', () => {
    const cycle = forest();
    cycle.root.parent = cycle.child;
    expect(message(cycle.g)).toBe('TALA engine tree parent cycle detected');

    const stale = forest();
    stale.child.parent = undefined;
    expect(message(stale.g)).toBe('TALA engine tree child has an inconsistent parent');

    const two = forest();
    const second = newTree(two.root.node);
    two.g.trees.set(undefined, [two.root, second]);
    expect(message(two.g)).toBe('TALA engine node 1 is owned by multiple trees');
  });

  it('refuses aliases that are not the inverse of the forest', () => {
    const wrong = forest();
    wrong.g.nodeToTree.set(wrong.root.node, wrong.child);
    expect(message(wrong.g)).toBe('TALA engine node-to-tree alias does not match the tree node');

    const outside = forest();
    const orphan = newTree(addNode(outside.g, 3));
    outside.g.nodeToTree.set(orphan.node, orphan);
    expect(message(outside.g)).toBe(
      'TALA engine node-to-tree alias references a tree outside the installed forest'
    );

    const partial = forest();
    partial.g.nodeToTree.delete(partial.child.node);
    expect(message(partial.g)).toBe(
      'TALA engine node-to-tree aliases do not cover the installed forest'
    );
  });

  it('refuses a cluster vessel without its cluster', () => {
    const g = newGraph();
    const vessel = addNode(g, 7);
    vessel.isClusterVessel = true;
    expect(message(g)).toBe('TALA engine cluster vessel 7 has no cluster record');
  });
});
