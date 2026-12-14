import type { LayoutGraph } from '@mermaid-js/core/layout';
import { describe, expect, it } from 'vitest';
import { shardTalaGraphs } from './tala-instructions.ts';

function fakeGraph(nodeCount: number): LayoutGraph {
  return {
    direction: 'TB',
    nodes: Array.from({ length: nodeCount }, (_, i) => ({
      id: `n${i}`,
      width: 10,
      height: 10,
    })),
    edges: [],
    groups: [],
    spacing: { node: 50, rank: 50, edge: 10 },
  };
}

describe('shardTalaGraphs', () => {
  it('separates the largest graph and balances the remaining graphs across shards without loss', () => {
    const graphs = [10, 50, 350, 30, 20, 15, 5].map(fakeGraph);
    const { largestIndex, restShards, warmGraph } = shardTalaGraphs(graphs, 3);
    expect(largestIndex).toBe(2);
    // Median-sized graph in descending order [350, 50, 30, 20, 15, 10, 5] avoids 8× heavy warm-up.
    expect(warmGraph.nodes).toHaveLength(20);
    expect(restShards).toHaveLength(3);
    const sizes = restShards.map((s) => s.reduce((sum, g) => sum + g.nodes.length, 0));
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(10 + 50 + 30 + 20 + 15 + 5);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(20);
  });

  it('omits empty shards when the corpus has fewer graphs than shards', () => {
    const graphs = [10, 40].map(fakeGraph);
    const { largestIndex, restShards, warmGraph } = shardTalaGraphs(graphs, 3);
    expect(largestIndex).toBe(1);
    expect(warmGraph.nodes).toHaveLength(10);
    expect(restShards).toHaveLength(1);
    expect(restShards[0]).toHaveLength(1);
  });

  it('falls back to the largest graph for warm-up on a single-graph corpus', () => {
    const graphs = [25].map(fakeGraph);
    const { largestIndex, restShards, warmGraph } = shardTalaGraphs(graphs, 3);
    expect(largestIndex).toBe(0);
    expect(warmGraph.nodes).toHaveLength(25);
    expect(restShards).toHaveLength(0);
  });

  it('balances remaining graphs by explicit weights when provided while still separating largest by graph size', () => {
    // Graph 0 has largest size (100), graph 1 has small size (10) but huge weight (500).
    const graphs = [100, 10, 50, 20, 15].map(fakeGraph);
    const weights = [1000, 500, 50, 250, 200];
    const { largestIndex, restShards } = shardTalaGraphs(graphs, 2, weights);
    expect(largestIndex).toBe(0);
    expect(restShards).toHaveLength(2);
    const weightOf = (g: LayoutGraph) => weights[graphs.indexOf(g)]!;
    const shardWeights = restShards.map((s) => s.reduce((sum, g) => sum + weightOf(g), 0));
    // Perfect split of [500, 250, 200, 50] into 2 shards is [500] and [250, 200, 50] = 500 each.
    expect(shardWeights).toEqual([500, 500]);
  });
});
