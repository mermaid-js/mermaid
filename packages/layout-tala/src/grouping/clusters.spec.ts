// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/grouping), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/grouping (d2 411e9ce52): clusters_test.go,
// clusters_atomicity_test.go and cluster_discovery_parity_test.go.
//
// Not here: TestJointDistancedClustersWithNears and TestDistanceClustersChargesNearTreeDepth,
// which test `Nodes.DistanceClusters` and are in layoutgraph/nodes-clusters.spec.ts (#1471).
// TestClustersDFSOrder is here too: it tests `Graph.ClusterRDFSOrder`, which #1472 ported
// (layoutgraph/refinement-access.ts).
//
// Go's cancellation and panic probes fail the run from inside its context once a cluster is
// installed. Here a probe on the cluster map throws at the same point; Go's two tests differ only
// in cancelling or panicking, and so are one here. Go checks slice aliases (backing arrays);
// here the arrays themselves are compared by identity and content.
// TestAddClustersCanceledBeforeWorkPreservesExistingOwnership cancels before any work: here a
// transaction guard with no budget ends the run at its first unit.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { ROW } from '../layoutgraph/cluster.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import { isDirected } from '../layoutgraph/edge-arrows.ts';
import { NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import type { Arrowhead } from '../layoutgraph/edge-style.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { isSequenceVessel } from '../layoutgraph/graph-costs.ts';
import { isTreeSentinel } from '../layoutgraph/graph-placement.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import {
  addNewNodeToContainer,
  connect,
  containerRdfsOrder,
  newGraph,
} from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { entityId } from '../layoutgraph/id.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { isTable } from '../layoutgraph/node-geometry.ts';
import { isBidirectional, isUndirected } from '../layoutgraph/node-placement-access.ts';
import { addEdgeToNode, newNode, removeEdgeFromNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { clusterRdfsOrder, hasLeakyEdge } from '../layoutgraph/refinement-access.ts';
import { contextWithTransactionWorkGuard, newRunContext } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import type { Sequence } from '../layoutgraph/sequence.ts';
import { MAX_TRANSACTION_WORK_UNITS, WorkGuard, WorkLimitError } from '../limits/work.ts';
import { addClusters } from './add-clusters.ts';
import {
  buildClusterDiscoveryIndex,
  clusterIncidentEdges,
  signaturesMatch,
} from './cluster-discovery.ts';
import type { ClusterEdgeSignature } from './cluster-discovery.ts';
import { abductClusterEdges, addCluster, createVessel } from './clusters.ts';

const PROBE = 'AddClusters post-mutation probe';
const ctx = (): RunContext => newRunContext('AddClustersTransactions');

function placed(id: number | bigint, width: number, height: number, x: number, y: number): Node {
  const node = newNode(entityId(id), width, height);
  node.topLeft = newPoint(x, y);
  return node;
}

/** a with two leaves b and c, the graph of most of clusters_test.go. */
function fork(g: Graph, aId: number | bigint = 1): Node[] {
  const a = placed(aId, 5, 5, 0, 100);
  const b = placed(2, 5, 5, 80, 80);
  const c = placed(3, 5, 5, 80, 120);
  for (const n of [a, b, c]) addNode(g, n);
  connect(g, a, b);
  connect(g, a, c);
  return [a, b, c];
}

describe('clusters_test.go', () => {
  it('TestAddClusters', () => {
    const g = newGraph();
    const [a, b, c] = fork(g) as [Node, Node, Node];
    g.containers = new Map([[undefined, [a, b, c]]]);
    addClusters(ctx(), g, 1, new GoRand(1));
    expect(g.clusters.size).toBe(1);
    const cluster = [...g.clusters.values()][0] as Cluster;
    expect(cluster.nodes).toHaveLength(2);
    expect(cluster.nodes).toContain(b);
    expect(cluster.nodes).toContain(c);
  });

  it('TestAddClustersAvoidsOrdinaryNodeIDCollision', () => {
    const seed = 19;
    const candidate = new GoRand(seed).int63();
    const g = newGraph();
    const a = placed(candidate, 5, 5, 0, 100);
    const b = placed(2, 5, 5, 80, 80);
    const c = placed(3, 5, 5, 80, 120);
    for (const n of [a, b, c]) addNewNodeToContainer(g, undefined, n);
    connect(g, a, b);
    connect(g, a, c);
    addClusters(ctx(), g, 1, new GoRand(seed));
    expect(g.clusters.size).toBe(1);
    for (const vessel of g.clusters.keys()) expect(vessel.id).not.toBe(entityId(candidate));
  });

  it('TestAddClustersHierarchy: nodes of a hierarchy do not cluster', () => {
    const g = newGraph();
    const nodes = fork(g);
    g.containers = new Map([[undefined, nodes]]);
    const hierarchy = newHierarchy();
    g.nodes.forEach((node, i) => {
      node.hierarchy = hierarchy;
      hierarchy.levels.set(node, i);
    });
    addClusters(ctx(), g, 1, new GoRand(1));
    expect(g.clusters.size).toBe(0);
  });

  it('TestClusterOverlap: a node close to the cluster does not stop it', () => {
    const g = newGraph();
    const nodes = fork(g);
    addNode(g, placed(4, 5, 5, 85, 125));
    g.containers = new Map([[undefined, nodes]]);
    addClusters(ctx(), g, 1, new GoRand(1));
    expect(g.clusters.size).toBe(1);
  });

  it('TestMultipleSharedAdjacent: different neighbours disqualify a cluster', () => {
    const g = newGraph();
    const [a, b, c] = fork(g) as [Node, Node, Node];
    const d = addNode(g, placed(4, 5, 5, 200, 200));
    connect(g, b, d);
    g.containers = new Map([[undefined, [a, b, c, d]]]);
    addClusters(ctx(), g, 1, new GoRand(1));
    expect(g.clusters.size).toBe(0);
  });

  it('TestConsistentMultipleSharedAdjacent: the same two neighbours make a cluster', () => {
    const g = newGraph();
    const [a, b, c] = fork(g) as [Node, Node, Node];
    const d = addNode(g, placed(4, 5, 5, 200, 200));
    connect(g, b, d);
    connect(g, c, d);
    g.containers = new Map([[undefined, [a, b, c, d]]]);
    addClusters(ctx(), g, 1, new GoRand(1));
    expect(g.clusters.size).toBe(1);
  });

  it('TestClustersDFSOrder', () => {
    const graph = newGraph();
    const [c1, c2, c3, c4, a, b, c, d, e, f, g] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((id) =>
      newNode(id, 100, 100)
    );
    for (const n of [a, b, c, d, e, f, g, c1, c2, c3, c4] as Node[]) graph.nodes.push(n);
    graph.containers = new Map<Node | undefined, Node[]>([
      [undefined, [c1, a] as Node[]],
      [c1, [c2, b] as Node[]],
      [c2, [c3, c] as Node[]],
      [c3, [c4, d] as Node[]],
      // This order is kept in the result.
      [c4, [e, g, f] as Node[]],
    ]);
    for (const [container, children] of graph.containers) {
      for (const child of children) child.container = container;
      if (container !== undefined) container.isContainer = true;
    }
    for (const vessel of [a, b, c, d, e, f, g] as Node[]) {
      vessel.isClusterVessel = true;
      graph.clusters.set(vessel, {
        vessel,
        nodes: [],
        arrangement: '',
        desiredArrangement: '',
        graph: undefined,
        edgeAbductions: [],
        padding: 0,
        fixedSize: false,
        container: undefined,
      });
    }
    expect(clusterRdfsOrder(graph).map((n) => n.id)).toEqual([9, 11, 10, 8, 7, 6, 5]);
  });
});

/** Go's `addClustersLateFailureGraph`, without the spare slice capacity Go gives it. */
function addClustersLateFailureGraph(): Graph {
  const g = newGraph();
  const positions = [
    [0, 100],
    [80, 80],
    [80, 120],
    [1_000, 100],
    [1_000, 100],
    [1_000, 100],
  ] as const;
  const nodes = positions.map(([x, y], index) => {
    const node = placed(index + 1, 5, 5, x, y);
    addNewNodeToContainer(g, undefined, node);
    return node;
  });
  const at = (i: number): Node => nodes[i] as Node;
  connect(g, at(0), at(1));
  connect(g, at(0), at(2));
  connect(g, at(3), at(4));
  connect(g, at(3), at(5));
  return g;
}

/** Go's `captureAddClustersAtomicState`, with `assertRestored` as the function it returns. */
function captureAtomicState(g: Graph): () => void {
  const nodes = g.nodes;
  const nodeList = [...nodes];
  const edges = g.edges;
  const edgeList = [...edges];
  const containersMap = g.containers;
  const containers = [...g.containers].map(([k, v]) => [k, v, [...v]] as const);
  const clustersMap = g.clusters;
  const clusters = [...g.clusters];
  const perNode = g.nodes.map((node) => ({
    node,
    cluster: node.cluster,
    vessel: node.isClusterVessel,
    edges: node.edges,
    edgeList: [...node.edges],
    graph: node.graph,
    container: node.container,
    box: [node.width, node.height],
    topLeft: node.topLeft,
    point: node.topLeft === undefined ? undefined : { ...node.topLeft },
  }));
  const ends = g.edges.map((edge) => [edge, edge.from, edge.to] as const);
  return () => {
    expect(g.nodes).toBe(nodes);
    expect(g.nodes).toEqual(nodeList);
    expect(g.edges).toBe(edges);
    expect(g.edges).toEqual(edgeList);
    expect(g.containers).toBe(containersMap);
    expect(g.containers.size).toBe(containers.length);
    for (const [container, list, contents] of containers) {
      expect(g.containers.get(container)).toBe(list);
      expect(list).toEqual(contents);
    }
    expect(g.clusters).toBe(clustersMap);
    expect([...g.clusters]).toEqual(clusters);
    for (const s of perNode) {
      expect(s.node.cluster).toBe(s.cluster);
      expect(s.node.isClusterVessel).toBe(s.vessel);
      expect(s.node.edges).toBe(s.edges);
      expect(s.node.edges).toEqual(s.edgeList);
      expect(s.node.graph).toBe(s.graph);
      expect(s.node.container).toBe(s.container);
      expect([s.node.width, s.node.height]).toEqual(s.box);
      expect(s.node.topLeft).toBe(s.topLeft);
      if (s.point !== undefined) expect({ ...(s.node.topLeft as Point) }).toEqual(s.point);
    }
    for (const [edge, from, to] of ends) {
      expect(edge.from).toBe(from);
      expect(edge.to).toBe(to);
    }
  };
}

/** Throws `PROBE` once a cluster is in `g.clusters`. */
function probeClusterMutation(g: Graph): () => boolean {
  let observed = false;
  const map = g.clusters;
  const set = map.set.bind(map);
  map.set = (key, value) => {
    set(key, value);
    observed = true;
    throw new Error(PROBE);
  };
  return () => {
    map.set = set;
    return observed;
  };
}

/** `AddClusters` on the late-failure graph with a transaction budget of `limit` units. */
function runWithBudget(limit: number): boolean {
  const g = addClustersLateFailureGraph();
  const guard = new WorkGuard('AddClustersTransactions', limit);
  try {
    addClusters(contextWithTransactionWorkGuard(ctx(), guard), g, 1, new GoRand(1));
    return true;
  } catch (error) {
    if (error instanceof WorkLimitError) return false;
    throw error;
  }
}

describe('clusters_atomicity_test.go', () => {
  it('TestAddClustersCancellationAfterMutationRestoresExactWholeStageState (and the panic test)', () => {
    const g = addClustersLateFailureGraph();
    const restored = captureAtomicState(g);
    const stop = probeClusterMutation(g);
    expect(() => addClusters(ctx(), g, 1, new GoRand(1))).toThrow(PROBE);
    expect(stop()).toBe(true);
    restored();
  });

  it('TestAddClustersAggregateWorkFailureAfterMutationRestoresExactState', () => {
    let minimum = 1;
    while (!runWithBudget(minimum)) {
      minimum *= 2;
      expect(minimum).toBeLessThanOrEqual(MAX_TRANSACTION_WORK_UNITS);
    }
    let low = minimum / 2;
    let high = minimum;
    while (low + 1 < high) {
      const mid = low + Math.floor((high - low) / 2);
      if (runWithBudget(mid)) high = mid;
      else low = mid;
    }
    const g = addClustersLateFailureGraph();
    const restored = captureAtomicState(g);
    const guard = new WorkGuard('AddClustersTransactions', high - 1);
    expect(() =>
      addClusters(contextWithTransactionWorkGuard(ctx(), guard), g, 1, new GoRand(1))
    ).toThrow(WorkLimitError);
    restored();
  });

  it('TestAddClustersPreservesExternalRandomConsumption', () => {
    const g = newGraph();
    const [a, b, c] = [placed(1, 5, 5, 0, 100), placed(2, 5, 5, 80, 80), placed(3, 5, 5, 80, 120)];
    for (const n of [a, b, c]) addNewNodeToContainer(g, undefined, n);
    connect(g, a, b);
    connect(g, a, c);
    const random = new GoRand(19);
    addClusters(ctx(), g, 1, random);
    const reference = new GoRand(19);
    reference.int63(); // one candidate vessel, as the stage draws
    expect(random.int63()).toBe(reference.int63());
  });

  it('TestAddClustersCanceledBeforeWorkPreservesExistingOwnership', () => {
    const graph = newGraph();
    const vessel = newNode(1, 10, 10);
    const cluster: Cluster = {
      vessel,
      nodes: [],
      arrangement: '',
      desiredArrangement: '',
      graph,
      edgeAbductions: [],
      padding: 0,
      fixedSize: false,
      container: undefined,
    };
    graph.clusters.set(vessel, cluster);
    const guard = new WorkGuard('AddClustersTransactions', 0);
    expect(() =>
      addClusters(contextWithTransactionWorkGuard(ctx(), guard), graph, 1, new GoRand(1))
    ).toThrow(WorkLimitError);
    expect(graph.clusters.get(vessel)).toBe(cluster);
  });
});

/** Go's `legacyClusterSignature`: the signature from a scan of every edge of the graph. */
function legacyClusterSignature(g: Graph, node: Node): ClusterEdgeSignature {
  const signature: ClusterEdgeSignature = {
    from: 0,
    to: 0,
    bidirectional: 0,
    undirected: 0,
    directed: 0,
    fromArrowheads: new Set(),
    toArrowheads: new Set(),
  };
  for (const edge of g.edges) {
    if (edge.from === node || edge.to === node) {
      if (isBidirectional(edge)) signature.bidirectional++;
      else if (isUndirected(edge)) signature.undirected++;
      else if (isDirected(edge)) signature.directed++;
      if (edge.from === node) {
        signature.fromArrowheads.add(edge.sourceArrowhead);
        signature.toArrowheads.add(edge.targetArrowhead);
      } else {
        signature.fromArrowheads.add(edge.targetArrowhead);
        signature.toArrowheads.add(edge.sourceArrowhead);
      }
    }
    if (edge.from === node) signature.from++;
    if (edge.to === node) signature.to++;
  }
  return signature;
}

/** Go's `legacySequenceNodeForEdge`. */
function legacySequenceNodeForEdge(sequence: Sequence, edge: Edge): Node | undefined {
  for (const abduction of sequence.edgeAbductions) {
    if (abduction.edge !== edge) continue;
    if (abduction.currentFrom === sequence.vessel) return abduction.originallyFrom;
    if (abduction.currentTo === sequence.vessel) return abduction.originallyTo;
  }
  return undefined;
}

/** Go's `legacyUniqueNeighbors`. */
function legacyUniqueNeighbors(node: Node): (Node | undefined)[] {
  const neighbors: (Node | undefined)[] = [];
  const seen = new Set<Node | undefined>();
  for (const edge of node.edges) {
    let other: Node | undefined = node === edge.from ? edge.to : edge.from;
    const sequence = node.graph?.sequences.get(other);
    if (sequence !== undefined) other = legacySequenceNodeForEdge(sequence, edge);
    if (seen.has(other)) continue;
    neighbors.push(other);
    seen.add(other);
  }
  return neighbors;
}

const arrowTypes = (s: ClusterEdgeSignature): number =>
  Number(s.directed > 0) + Number(s.bidirectional > 0) + Number(s.undirected > 0);

/** Go's `legacyClusterSignatureMatches`. */
function legacyMatches(first: ClusterEdgeSignature, second: ClusterEdgeSignature): boolean {
  if (
    first.bidirectional !== second.bidirectional ||
    first.undirected !== second.undirected ||
    arrowTypes(first) > 1 ||
    arrowTypes(second) > 1 ||
    first.from !== second.from ||
    first.to !== second.to
  ) {
    return false;
  }
  return (
    [...first.fromArrowheads].every((x) => second.fromArrowheads.has(x)) &&
    [...first.toArrowheads].every((x) => second.toArrowheads.has(x)) &&
    [...second.fromArrowheads].every((x) => first.fromArrowheads.has(x)) &&
    [...second.toArrowheads].every((x) => first.toArrowheads.has(x))
  );
}

const parityGuard = (): WorkGuard => new WorkGuard('cluster parity', MAX_TRANSACTION_WORK_UNITS);

describe('cluster_discovery_parity_test.go', () => {
  it('TestClusterDiscoveryIndexMatchesLegacyEdgeScan', () => {
    const arrowheads: Arrowhead[] = ['', NO_ARROWHEAD, TRIANGLE_ARROWHEAD, 'diamond'];
    for (let seed = 0; seed < 100; seed++) {
      const random = new GoRand(seed);
      const g = newGraph();
      for (let index = 0; index < 12; index++) {
        const node = placed(index + 1, 10 + index, 20 + index, index * 50, (index % 3) * 50);
        addNewNodeToContainer(g, undefined, node);
      }
      for (let index = 0; index < 40; index++) {
        const from = g.nodes[random.intn(g.nodes.length)] as Node;
        const to = g.nodes[random.intn(g.nodes.length)] as Node;
        const edge = connect(g, from, to);
        edge.sourceArrowhead = arrowheads[random.intn(arrowheads.length)] as Arrowhead;
        edge.targetArrowhead = arrowheads[random.intn(arrowheads.length)] as Arrowhead;
        // The legacy neighbour walk uses node adjacency while its direction signature scans
        // the graph's edges: exercise that asymmetric state.
        if (from !== to && random.intn(4) === 0) removeEdgeFromNode(to, edge);
        if (random.intn(9) === 0) edge.fromTableColumnIndex = index;
      }
      const { infos } = buildClusterDiscoveryIndex(g, [], parityGuard());
      const children = g.containers.get(undefined) ?? [];
      for (const node of children) {
        const info = infos.get(node);
        expect(info?.neighbors, `seed ${seed} node ${node.id}`).toEqual(
          legacyUniqueNeighbors(node)
        );
        const legacy = legacyClusterSignature(g, node);
        expect(info?.edgeSignature, `seed ${seed} node ${node.id}`).toEqual(legacy);
        const legacyTableColumn = node.edges.some(
          (edge) => edge.fromTableColumnIndex !== undefined || edge.toTableColumnIndex !== undefined
        );
        expect(info?.toTableColumn).toBe(legacyTableColumn);
      }
      for (const first of children) {
        for (const second of children) {
          const want = legacyMatches(
            legacyClusterSignature(g, first),
            legacyClusterSignature(g, second)
          );
          const a = infos.get(first)?.edgeSignature as ClusterEdgeSignature;
          const b = infos.get(second)?.edgeSignature as ClusterEdgeSignature;
          expect(signaturesMatch(a, b), `seed ${seed} ${first.id}/${second.id}`).toBe(want);
        }
      }
    }
  });

  it('TestClusterDiscoveryIndexPreservesSequenceNeighborRecovery', () => {
    const g = newGraph();
    const [first, second, step, vessel] = [1, 2, 3, 4].map((id, index) => {
      const node = placed(id, 10, 10, index * 50, 0);
      node.graph = g;
      return node;
    }) as [Node, Node, Node, Node];
    addNewNodeToContainer(g, undefined, first);
    addNewNodeToContainer(g, undefined, second);
    const edge = connect(g, first, vessel);
    addEdgeToNode(second, edge); // malformed adjacency still follows the legacy endpoint rule
    const sequence: Sequence = {
      vessel,
      nodes: [step],
      graph: g,
      container: undefined,
      edgeAbductions: [
        {
          edge,
          originallyFrom: undefined,
          originallyTo: undefined,
          currentFrom: first,
          currentTo: vessel,
        },
        {
          edge,
          originallyFrom: undefined,
          originallyTo: step,
          currentFrom: first,
          currentTo: vessel,
        },
      ],
    };
    g.sequences.set(vessel, sequence);
    const index = buildClusterDiscoveryIndex(g, [], parityGuard());
    for (const node of [first, second]) {
      expect(index.infos.get(node)?.neighbors).toEqual(legacyUniqueNeighbors(node));
    }
  });

  it('TestClusterDiscoveryIndexRefreshesNeighborsAfterAcceptedCluster', () => {
    const g = newGraph();
    const [first, second, external, other, malformedObserver] = [1, 2, 3, 4, 5].map((id, i) => {
      const node = placed(id, 10, 10, i * 50, 0);
      addNewNodeToContainer(g, undefined, node);
      return node;
    }) as [Node, Node, Node, Node, Node];
    const firstEdge = connect(g, first, external);
    addEdgeToNode(malformedObserver, firstEdge);
    connect(g, external, other);
    connect(g, second, external);
    const guard = parityGuard();
    const index = buildClusterDiscoveryIndex(g, [], guard);
    expect(index.infos.get(external)?.neighbors).toEqual([first, other, second]);
    expect(index.infos.get(malformedObserver)?.neighbors).toEqual([first]);

    const cluster: Cluster = {
      vessel: newNode(0, 0, 0),
      nodes: [first, second],
      graph: g,
      arrangement: ROW,
      desiredArrangement: ROW,
      edgeAbductions: [],
      padding: 0,
      fixedSize: false,
      container: undefined,
    };
    cluster.vessel = createVessel(cluster, 100);
    addCluster(g, cluster);
    const edges = clusterIncidentEdges(cluster, index.infos, index.edgeOrder, guard);
    abductClusterEdges(cluster, edges, guard);
    index.refreshAfterClusterAbduction(g, cluster, edges, guard);

    const want = legacyUniqueNeighbors(external);
    expect(index.infos.get(external)?.neighbors).toEqual(want);
    expect(want).toEqual([cluster.vessel, other]);
    const malformedWant = legacyUniqueNeighbors(malformedObserver);
    expect(index.infos.get(malformedObserver)?.neighbors).toEqual(malformedWant);
    expect(malformedWant).toEqual([cluster.vessel]);
  });

  it.each([false, true])(
    'TestClusterDiscoveryIndexPreservesLeakyContainerClassification (leaky %s)',
    (leaky) => {
      const g = newGraph();
      const container = placed(1, 100, 100, 0, 0);
      const child = placed(2, 10, 10, 10, 10);
      const external = placed(3, 10, 10, 200, 0);
      addNewNodeToContainer(g, undefined, container);
      addNewNodeToContainer(g, container, child);
      if (leaky) {
        addNewNodeToContainer(g, undefined, external);
        connect(g, child, external);
      } else {
        connect(g, container, child);
      }
      const guard = parityGuard();
      const order = containerRdfsOrder(g, undefined, guard);
      const index = buildClusterDiscoveryIndex(g, order, guard);
      const legacyNoClustering =
        isTreeSentinel(g, container) ||
        container.isClusterVessel ||
        isSequenceVessel(g, container) ||
        isTable(container) ||
        container.hierarchy !== undefined ||
        container.fixedTopLeft !== undefined ||
        hasLeakyEdge(container) ||
        container.edges.some(isLoop);
      expect(index.infos.get(container)?.noClustering).toBe(legacyNoClustering);
      expect(legacyNoClustering).toBe(leaky);
    }
  );
});
