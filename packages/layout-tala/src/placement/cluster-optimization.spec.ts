// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/cluster_optimization.go),
// Copyright 2022 Terrastruct Inc.

// Checks `optimizeClusterWithRollback` (cluster-optimization.ts, from d2
// d2layouts/d2talalayout/internal/placement/cluster_optimization.go, d2 411e9ce52) against the Go
// oracle. Go tests it only through the OptimizeClusters stage (#1472), so the oracle
// (tools/tala-oracle, `_inject/placement_oracle.go`) builds the graph of
// `TestFlipClustersGapReduce` and four variants, runs Go's `optimizeClusterWithRollback` on each
// with a context that cannot be cancelled, and records what it left in
// `packages/conformance/src/tala/generated/placement/cluster-flips.json`. This spec builds the same
// graphs the same way, runs the port and compares every node, the arrangement, the result and the
// units charged to the transaction guard. The cases cover a flip with the alignment after it, a
// flip alone, a flip that a neighbour blocks, an alignment without a flip, and a cluster that is
// already arranged as its neighbours want.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Cluster, ClusterArrangement } from '../layoutgraph/cluster.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { addCluster } from '../grouping/clusters.ts';
import { optimizeClusterWithRollback } from './cluster-optimization.ts';
import { abductClusterEdgesForFixture } from './container-orientation-spec-helpers.ts';

interface GoBox {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface GoClusterFlip {
  name: string;
  nodes: GoBox[];
  edges: [number, number][];
  clusterNodes: number[];
  vessel: GoBox;
  arrangement: ClusterArrangement;
  desiredArrangement: ClusterArrangement;
  onlyFlip: boolean;
  changed: boolean;
  error: string;
  arrangementAfter: ClusterArrangement;
  after: GoBox[];
  work: number;
}

const GOLDEN = join(
  import.meta.dirname,
  '../../../conformance/src/tala/generated/placement/cluster-flips.json'
);
const cases = (JSON.parse(readFileSync(GOLDEN, 'utf8')) as { cases: GoClusterFlip[] }).cases;

function placedNode(box: GoBox): Node {
  const node = newNode(box.id, box.width, box.height);
  node.topLeft = newPoint(box.x, box.y);
  return node;
}

/** Go's `oracleClusterFlip` up to the run: the graph, its edges, the cluster and its abductions. */
function build(c: GoClusterFlip): { cluster: Cluster; all: Node[] } {
  const graph = newGraph();
  const byId = new Map<number, Node>();
  for (const box of c.nodes) {
    const node = placedNode(box);
    addNewNodeToContainer(graph, undefined, node);
    byId.set(box.id, node);
  }
  computeCellSize(graph);
  for (const [from, to] of c.edges) connect(graph, byId.get(from) as Node, byId.get(to) as Node);
  const vessel = placedNode(c.vessel);
  const cluster: Cluster = {
    nodes: c.clusterNodes.map((id) => byId.get(id) as Node),
    vessel,
    graph,
    container: undefined,
    arrangement: c.arrangement,
    desiredArrangement: c.desiredArrangement,
    padding: 0,
    edgeAbductions: [],
    fixedSize: false,
  };
  vessel.isClusterVessel = true;
  addCluster(graph, cluster);
  abductClusterEdgesForFixture(cluster);
  const all = [...byId.values(), vessel].sort((a, b) => Number(a.id) - Number(b.id));
  return { cluster, all };
}

describe('optimizeClusterWithRollback, against the Go oracle', () => {
  it('has the oracle cases', () => {
    expect(cases.map((c) => c.name)).toEqual([
      'flip-gap-reduce',
      'flip-only',
      'flip-blocked',
      'flip-sideways',
      'no-flip',
    ]);
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const { cluster, all } = build(c);
    const ctx = newRunContext('OracleClusterFlip');
    const result = optimizeClusterWithRollback(ctx, cluster, c.onlyFlip, undefined);
    expect(result.changed).toBe(c.changed);
    expect(result.rejection === undefined ? '' : String(result.rejection)).toBe(c.error);
    expect(cluster.arrangement).toBe(c.arrangementAfter);
    expect(
      all.map((n) => ({
        id: Number(n.id),
        x: n.topLeft?.x,
        y: n.topLeft?.y,
        width: n.width,
        height: n.height,
      }))
    ).toStrictEqual(c.after);
    expect(ctx.transactionWork.used).toBe(c.work);
  });
});
