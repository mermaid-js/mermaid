// Mermaid's own code, under the MIT License: see the NOTICE file.

// D790 (#1515): a render lays out with TALA only a diagram of at most 200 nodes and groups and
// 200 edges. Past that the engine does not start: `layered` draws, with `TALA_INPUT`.
import { describe, expect, it } from 'vitest';
import type { LayoutGraph } from '@mermaid-js/core/layout';
import { TalaInputError } from './in.ts';
import { checkRenderSize, MAX_RENDER_EDGES, MAX_RENDER_NODES } from './size-cap.ts';

/** A graph of `nodes` nodes in `groups` groups, joined in a chain by `edges` edges. */
function graphOf(nodes: number, groups: number, edges: number): LayoutGraph {
  return {
    direction: 'TB',
    nodes: Array.from({ length: nodes }, (_, i) => ({ id: `n${i}`, width: 40, height: 20 })),
    groups: Array.from({ length: groups }, (_, i) => ({ id: `g${i}` })),
    edges: Array.from({ length: edges }, (_, i) => ({
      id: `e${i}`,
      source: `n${i % nodes}`,
      target: `n${(i + 1) % nodes}`,
    })),
  } as unknown as LayoutGraph;
}

describe('the size a render lays out with TALA (D790)', () => {
  it('is 200 nodes and groups, and 200 edges', () => {
    expect([MAX_RENDER_NODES, MAX_RENDER_EDGES]).toEqual([200, 200]);
  });

  it('takes a diagram at the cap', () => {
    expect(() => checkRenderSize(graphOf(190, 10, 200))).not.toThrow();
  });

  it('counts groups with the nodes', () => {
    expect(() => checkRenderSize(graphOf(190, 11, 10))).toThrow(TalaInputError);
    expect(() => checkRenderSize(graphOf(190, 11, 10))).toThrow(
      '201 nodes and groups are more than the 200 that layout "tala" takes'
    );
  });

  it('refuses one edge more', () => {
    expect(() => checkRenderSize(graphOf(100, 0, 201))).toThrow(
      '201 edges are more than the 200 that layout "tala" takes'
    );
  });

  it('is lifted by a cap of its own', () => {
    expect(() => checkRenderSize(graphOf(300, 0, 300), { nodes: 300, edges: 300 })).not.toThrow();
  });
});
