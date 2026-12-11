// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/brandes_kopf_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/brandes_kopf_test.go (d2 411e9ce52):
// the vertical alignment and block placement tests. The tests of alignment nodes, conflicts and
// compaction are in brandes-kopf-nodes.spec.ts.
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { alignmentGap, placeBlock, verticalAlignment } from './brandes-kopf-compaction.ts';
import type { AlignmentNode } from './brandes-kopf-nodes.ts';
import { alignmentGraphNode } from './brandes-kopf-nodes.ts';
import { SIBLING_SPACING } from './placement-node.ts';
import {
  buildHierarchicalGraph,
  mustCreateAlignmentNodes,
  mustMarkConflicts,
} from './testing/brandes-kopf-graphs.ts';

type Seven = [
  AlignmentNode,
  AlignmentNode,
  AlignmentNode,
  AlignmentNode,
  AlignmentNode,
  AlignmentNode,
  AlignmentNode,
];

/** The sweep's nodes, aligned, and the seven of them by name in the order `order` gives. */
function aligned(
  vertical: Orientation,
  horizontal: Orientation,
  order: string
): { nodes: AlignmentNode[]; n: Record<string, AlignmentNode> } {
  const byLevel = buildHierarchicalGraph();
  const nodes = mustCreateAlignmentNodes(byLevel, vertical, horizontal);
  const n: Record<string, AlignmentNode> = {};
  [...order].forEach((name, i) => {
    n[name] = nodes[i] as AlignmentNode;
  });
  verticalAlignment(nodes, mustMarkConflicts(byLevel), horizontal);
  return { nodes, n };
}

/** `roots` and `alignedWith`, by name, for the nodes a to g. */
function expectBlocks(n: Record<string, AlignmentNode>, roots: string, alignedWith: string): void {
  [...'abcdefg'].forEach((name, i) => {
    expect(n[name]!.root).toBe(n[roots[i]!]);
    expect(n[name]!.alignedWith).toBe(n[alignedWith[i]!]);
  });
}

function nodesOf(n: Record<string, AlignmentNode>): Seven {
  return [...'abcdefg'].map((name) => n[name]!) as Seven;
}

describe('brandes_kopf_test.go', () => {
  it('TestVerticalAlignmentTopLeft', () => {
    const { nodes, n } = aligned(Orientation.Top, Orientation.Left, 'abcdefg');
    expectBlocks(n, 'abcacag', 'dbefcag');
    // `a` is the root of `f`, which has width 75
    expect(n.a!.blockSize).toBe(75.0);
    // every node of a block is no wider than the block
    for (const r of nodes) {
      if (r.root !== r) continue;
      let v = r;
      for (;;) {
        expect(alignmentGraphNode(v).width).toBeLessThanOrEqual(r.blockSize);
        v = v.alignedWith;
        if (r === v.alignedWith) break;
      }
    }
  });

  it('TestVerticalAlignmentTopRight', () => {
    const { n } = aligned(Orientation.Top, Orientation.Right, 'cbaedgf');
    expectBlocks(n, 'abcbcfb', 'adegcfb');
  });

  it('TestVerticalAlignmentBottomLeft', () => {
    const { n } = aligned(Orientation.Bottom, Orientation.Left, 'fgdeabc');
    expectBlocks(n, 'fbefefg', 'fbeacdg');
  });

  it('TestVerticalAlignmentBottomRight', () => {
    const { n } = aligned(Orientation.Bottom, Orientation.Right, 'gfedcba');
    expectBlocks(n, 'agegefg', 'agebcfd');
  });

  it('TestPlaceBlockTopLeft', () => {
    const { n } = aligned(Orientation.Top, Orientation.Left, 'abcdefg');
    const [a, b, c, d, e, f, g] = nodesOf(n);
    placeBlock(c, Orientation.Left, new WorkGuard('test', MAX_ENGINE_WORK_UNITS));
    expect(a.x).toBe(0.0);
    expect(b.x).toBe(a.x + a.blockSize + SIBLING_SPACING);
    expect(c.x).toBe(b.x + b.blockSize + SIBLING_SPACING);
    for (const node of [d, e, f, g]) expect(node.x).toBe(-Infinity);
    const sinks = [a, a, a, d, e, f, g];
    [a, b, c, d, e, f, g].forEach((node, i) => expect(node.sink).toBe(sinks[i]));
    for (const node of [a, b, c, d, e, f, g]) expect(node.shift).toBe(Infinity);
  });

  it('TestPlaceBlockBottomRight', () => {
    const { n } = aligned(Orientation.Bottom, Orientation.Right, 'gfedcba');
    const [a, b, c, d, e, f, g] = nodesOf(n);
    placeBlock(f, Orientation.Right, new WorkGuard('test', MAX_ENGINE_WORK_UNITS));
    expect(e.x).toBe(0.0);
    expect(g.x).toBe(e.x - e.blockSize - alignmentGap(e, g, Orientation.Right));
    expect(f.x).toBe(g.x - f.blockSize - alignmentGap(g, f, Orientation.Right));
    for (const node of [a, b, c, d]) expect(node.x).toBe(Infinity);
    expect(f.sink).toBe(e);
    expect(g.sink).toBe(e);
    expect(b.sink).toBe(b);
    expect(c.sink).toBe(c);
    expect(d.sink).toBe(d);
    expect(e.sink).toBe(e);
    expect(a.sink).toBe(a);
    for (const node of [a, b, c, d, e, f, g]) expect(node.shift).toBe(-Infinity);
  });
});
