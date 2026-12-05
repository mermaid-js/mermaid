// Mermaid's own code, under the MIT License: see the NOTICE file.

import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { addNewNodeToContainer, newGraph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_OPTIMIZATION_WORK_UNITS, OptimizationWorkGuard } from '../limits/optimization.ts';
import { OptimizerSpatialIndex, optimizerIndexFiniteBox } from './optimizer-spatial-index.ts';

describe('optimizerIndexFiniteBox', () => {
  it('rejects undefined, unplaced, negative, and non-finite boxes', () => {
    expect(optimizerIndexFiniteBox(undefined)).toBe(false);
    expect(optimizerIndexFiniteBox(newNode(1, 10, 10))).toBe(false);

    const negW = newNode(2, -1, 10);
    negW.topLeft = newPoint(0, 0);
    expect(optimizerIndexFiniteBox(negW)).toBe(false);

    const nanX = newNode(3, 10, 10);
    nanX.topLeft = newPoint(Number.NaN, 0);
    expect(optimizerIndexFiniteBox(nanX)).toBe(false);

    const overflow = newNode(4, 1e308, 10);
    overflow.topLeft = newPoint(1e308, 0);
    expect(optimizerIndexFiniteBox(overflow)).toBe(false);

    const valid = newNode(5, 20, 30);
    valid.topLeft = newPoint(10, 20);
    expect(optimizerIndexFiniteBox(valid)).toBe(true);
  });
});

describe('OptimizerSpatialIndex', () => {
  it('uses the interval tree and occupancy map for graphs of 96 or more nodes', () => {
    const g = newGraph();
    for (let i = 0; i < 100; i++) {
      const node = newNode(i + 1, 20, 20);
      node.topLeft = newPoint((i % 10) * 100, Math.floor(i / 10) * 100);
      addNewNodeToContainer(g, undefined, node);
    }
    const guard = new OptimizationWorkGuard('SpatialIndex', MAX_OPTIMIZATION_WORK_UNITS);
    const index = new OptimizerSpatialIndex();
    index.rebuild(g, guard);

    expect(index.spatialUsable).toBe(true);
    expect(index.occupancyUsable).toBe(true);
    expect(index.isOccupied(g, newPoint(0, 0), guard)).toBe(g.nodes[0]);
    expect(index.isOccupied(g, newPoint(55, 55), guard)).toBeUndefined();

    const hits = index.query(0, 0, 120, 120, guard);
    expect(hits).toEqual([0, 1, 10, 11]);

    const probe = g.nodes[0] as Node;
    const overlapTarget = g.nodes[1] as Node;
    expect(index.doesOverlap(probe, newPoint(100, 0), undefined, guard)).toBe(true);
    expect(index.doesOverlap(probe, newPoint(100, 0), [overlapTarget], guard)).toBe(false);
    expect(index.doesOverlap(probe, newPoint(5000, 5000), undefined, guard)).toBe(false);
    expect(() => index.doesOverlap(probe, undefined, undefined, guard)).toThrow(
      'overlap check requires a node, graph, and point'
    );

    // Non-finite dimensions fall back to the linear scan.
    const giant = g.nodes[50] as Node;
    giant.width = Number.POSITIVE_INFINITY;
    index.rebuild(g, guard);
    expect(index.spatialUsable).toBe(false);
    expect(index.doesOverlap(probe, newPoint(5000, 5000), undefined, guard)).toBe(false);
  });
});
