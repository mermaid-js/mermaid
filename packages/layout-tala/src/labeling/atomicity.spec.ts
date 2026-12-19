// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labeling/atomicity_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labeling/atomicity_test.go (d2 411e9ce52). The
// smallest limits that pass (2029 and 346) were measured in Go on the same graph.
//
// Not ported: the cancellation and nil-context tests (the port has no context, D776), and
// `TestLabelPlacementRunsFullTopologyPreflightBeforeScratchAllocation`, which tests the
// topology preflight that #1479 ports. Go's panic test becomes a throw from inside the search.
import { describe, expect, it } from 'vitest';
import { positionFromString, UNSET } from '../label/position.ts';
import type { Position } from '../label/position.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Label } from '../layoutgraph/label.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { validatePositionedGraphSelection } from '../layoutgraph/positioned-validation.ts';
import { WorkLimitError } from '../limits/work.ts';
import {
  isLabelPlacementDescendantOf,
  LabelPlacementWorkGuard,
  MAX_LABEL_PLACEMENT_ANCESTRY_DEPTH,
  MAX_LABEL_PLACEMENT_WORK,
} from './guard.ts';
import { place, placeNewEdges } from './placement.ts';

const lbl = (text: string, width: number, height: number): Label => ({
  text,
  position: UNSET,
  width,
  height,
  positionFixed: false,
});

/** Go's `newLabelPlacementAtomicityGraph`. */
function atomicityGraph(): { g: Graph; edges: Edge[] } {
  const g = newGraph();
  const nodes: Node[] = [];
  for (let index = 0; index < 32; index++) {
    const node = newNode(index + 1, 40, 40);
    node.topLeft = { x: (index % 8) * 300, y: Math.trunc(index / 8) * 300 };
    addNewNodeToContainer(g, undefined, node);
    nodes.push(node);
  }
  const first = nodes[0] as Node;
  first.icon = { position: UNSET, positionFixed: false };
  first.label = lbl('node label', 50, 20);
  const a = connect(g, first, nodes[1] as Node);
  a.id = 1;
  a.points = [
    { x: 40, y: 20 },
    { x: 300, y: 20 },
  ];
  a.label = lbl('first', 40, 20);
  const b = connect(g, nodes[8] as Node, nodes[9] as Node);
  b.id = 2;
  b.points = [
    { x: 40, y: 320 },
    { x: 300, y: 320 },
  ];
  b.label = lbl('second', 40, 20);
  return { g, edges: [a, b] };
}

interface State {
  icon: Position;
  node: Position;
  labels: (Label | undefined)[];
  positions: Position[];
  percentages: number[];
}

function capture(g: Graph, edges: Edge[]): State {
  const node = g.nodes[0] as Node;
  return {
    icon: node.icon?.position ?? UNSET,
    node: node.label?.position ?? UNSET,
    labels: edges.map((e) => e.label),
    positions: edges.map((e) => e.label?.position ?? UNSET),
    percentages: edges.map((e) => e.labelPercentage),
  };
}

describe('label placement atomicity', () => {
  /**
   * Go's `ctx.observed`: records whether any label state that placement owns changed from
   * where it started, before the run threw. Without it a limit spent before the first write
   * would pass too.
   */
  function watchWrites(g: Graph, edges: Edge[]): { changed: () => boolean } {
    let changed = false;
    const watch = <T extends object>(record: T, key: keyof T & string): void => {
      let value = record[key];
      const initial = value;
      Object.defineProperty(record, key, {
        get: () => value,
        set: (next: T[typeof key]) => {
          if (next !== initial) changed = true;
          value = next;
        },
      });
    };
    const node = g.nodes[0] as Node;
    watch(node.label as Label, 'position');
    if (node.icon !== undefined) watch(node.icon, 'position');
    for (const edge of edges) {
      watch(edge.label as Label, 'position');
      watch(edge, 'labelPercentage');
    }
    return { changed: () => changed };
  }

  it.each([
    ['PlaceLabels', (g: Graph, _e: Edge[], limit: number) => place(g, limit), 160],
    ['PlaceNewEdgeLabels', (g: Graph, e: Edge[], limit: number) => placeNewEdges(g, e, limit), 320],
  ] as const)(
    '%s fails at its work limit after the state changed, and restores it',
    (name, run, limit) => {
      const { g, edges } = atomicityGraph();
      const want = capture(g, edges);
      const writes = watchWrites(g, edges);
      expect(() => run(g, edges, limit)).toThrow(new WorkLimitError(name, limit));
      expect(writes.changed(), 'the limit came after placement wrote a label').toBe(true);
      expect(capture(g, edges)).toEqual(want);
    }
  );

  it.each([
    ['PlaceLabels', (g: Graph, _e: Edge[], limit: number) => place(g, limit), 2029],
    ['PlaceNewEdgeLabels', (g: Graph, e: Edge[], limit: number) => placeNewEdges(g, e, limit), 346],
  ] as const)(
    '%s needs exactly the work Go needs: %i units pass and one fewer fails',
    (name, run, smallestPassing) => {
      const short = atomicityGraph();
      const want = capture(short.g, short.edges);
      expect(() => run(short.g, short.edges, smallestPassing - 1)).toThrow(
        new WorkLimitError(name, smallestPassing - 1)
      );
      expect(capture(short.g, short.edges)).toEqual(want);
      const enough = atomicityGraph();
      expect(() => run(enough.g, enough.edges, smallestPassing)).not.toThrow();
      expect(capture(enough.g, enough.edges)).not.toEqual(want);
    }
  );

  it.each([
    ['PlaceLabels', (g: Graph) => place(g)],
    ['PlaceNewEdgeLabels', (g: Graph, edges: Edge[]) => placeNewEdges(g, edges)],
  ] as const)('%s restores the label state when the search throws', (_name, run) => {
    const { g, edges } = atomicityGraph();
    const want = capture(g, edges);
    const second = edges[1] as Edge;
    const label = second.label as Label;
    let width = label.width;
    let observed = false;
    // Throws once the first edge's label has moved, as Go's panicking context does.
    Object.defineProperty(label, 'width', {
      get: () => {
        if ((edges[0] as Edge).label?.position !== UNSET) {
          observed = true;
          throw new Error('label placement test panic');
        }
        return width;
      },
      set: (value: number) => {
        width = value;
      },
    });
    expect(() => run(g, edges)).toThrow('label placement test panic');
    expect(observed).toBe(true);
    expect(capture(g, edges)).toEqual(want);
  });

  it('rejects work that would pass the limit without overflowing', () => {
    const guard = new LabelPlacementWorkGuard('overflow test', Number.MAX_SAFE_INTEGER);
    guard.used = Number.MAX_SAFE_INTEGER - 1;
    expect(() => guard.add(2)).toThrow(/work exceeds limit/);
  });

  it('rejects an edge that appears twice in one list, and accepts it once in each', () => {
    const { g, edges } = atomicityGraph();
    const first = edges[0] as Edge;
    g.edges.push(first);
    expect(() => place(g)).toThrow(/repeats edge/);
    g.edges.pop();
    expect(() => placeNewEdges(g, [first, first])).toThrow(/repeats edge/);
    // The same edge in the graph and once in the request is the usual route-only call.
    expect(() => validatePositionedGraphSelection('test', g, [first])).not.toThrow();
  });

  it('allows an ancestry exactly as deep as the limit', () => {
    const nodes: Node[] = [];
    for (let i = 0; i < MAX_LABEL_PLACEMENT_ANCESTRY_DEPTH; i++) {
      nodes.push(newNode(i + 1, 1, 1));
      if (i > 0) (nodes[i - 1] as Node).container = nodes[i];
    }
    const guard = new LabelPlacementWorkGuard('test', MAX_LABEL_PLACEMENT_WORK);
    expect(isLabelPlacementDescendantOf(nodes[0], newNode(10_000, 1, 1), guard)).toBe(false);
  });
});

describe('Initialize', () => {
  it('fixes authored positions and gives unset node labels their first preference', async () => {
    const { initialize } = await import('./model.ts');
    const g = newGraph();
    const authored = newNode(1, 40, 40);
    authored.label = { ...lbl('a', 10, 10), position: positionFromString('OUTSIDE_TOP_LEFT') };
    authored.icon = { position: positionFromString('INSIDE_TOP_LEFT'), positionFixed: false };
    const free = newNode(2, 40, 40);
    free.label = lbl('b', 10, 10);
    free.icon = { position: UNSET, positionFixed: false };
    addNewNodeToContainer(g, undefined, authored);
    addNewNodeToContainer(g, undefined, free);
    initialize(g);
    expect(authored.label.positionFixed).toBe(true);
    expect(authored.icon.positionFixed).toBe(true);
    expect(free.label.positionFixed).toBe(false);
    expect(free.label.position).toBe(positionFromString('INSIDE_MIDDLE_CENTER'));
    expect(free.icon.positionFixed).toBe(false);
  });
});
