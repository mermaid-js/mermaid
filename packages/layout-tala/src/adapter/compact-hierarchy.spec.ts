// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/compact_hierarchy.go),
// Copyright 2022 Terrastruct Inc.

// `hasCompactableRanks` of d2 d2layouts/d2talalayout/compact_hierarchy.go (d2 411e9ce52) has no
// unit test in Go: `considerCompactHierarchy` is tested there through D2 text only
// (hierarchy_geometry_test.go and others, which need `d2compiler`). These are direct cases of
// its three answers.
import { describe, expect, it } from 'vitest';
import { newHierarchyWithLevels } from '../hierarchy/testing/discovery-graphs.ts';
import { addNodeUnchecked, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { hasCompactableRanks } from './compact-hierarchy.ts';

/** One hierarchy over nodes on the given levels, in id order. */
function ranked(levels: readonly number[]): { g: Graph; nodes: Node[] } {
  const g = newGraph();
  const nodes = levels.map((_, i) => newNode(i + 1, 100, 60));
  const hierarchy = newHierarchyWithLevels(new Map(nodes.map((n, i) => [n, levels[i] as number])));
  hierarchy.levelCount = Math.max(...levels) + 1;
  for (const n of nodes) {
    n.hierarchy = hierarchy;
    addNodeUnchecked(g, n);
  }
  return { g, nodes };
}

/** A chain of single-node ranks, each joined to the next by one edge. */
function chain(labeled: boolean): Graph {
  const { g, nodes } = ranked([0, 1, 2]);
  for (let i = 1; i < nodes.length; i++) {
    const e = connect(g, nodes[i - 1] as Node, nodes[i] as Node);
    if (labeled)
      e.label = { text: 'step', position: 0, width: 30, height: 12, positionFixed: false };
  }
  return g;
}

describe('hasCompactableRanks', () => {
  it('is true for a rank with two members', () => {
    expect(hasCompactableRanks(ranked([0, 0]).g)).toBe(true);
  });

  it('is true for single-node ranks joined by one unlabelled edge each', () => {
    expect(hasCompactableRanks(chain(false))).toBe(true);
  });

  it('is false when every such edge has a label', () => {
    expect(hasCompactableRanks(chain(true))).toBe(false);
  });
});
