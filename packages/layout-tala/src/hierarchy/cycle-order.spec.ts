// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/cycle_order_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/cycle_order_test.go (d2 411e9ce52).

import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/index.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { compareEntityIds, entityId } from '../layoutgraph/id.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { findCycleEdgesGuarded } from './discovery-cycles.ts';

function build(seed: number): Graph {
  const rng = new GoRand(seed);
  const g = newGraph();
  const n = 8 + rng.intn(24);
  const nodes: Node[] = [];
  for (let i = 0; i < n; i++) nodes.push(addNode(g, newNode(entityId(i + 1), 10, 10)));
  for (let e = 0; e < n + rng.intn(2 * n); e++) {
    const from = nodes[rng.intn(n)] as Node;
    const to = nodes[rng.intn(n)] as Node;
    if (from === to) continue;
    connect(g, from, to).targetArrowhead = TRIANGLE_ARROWHEAD;
  }
  return g;
}

function edgeKeys(edges: ReadonlySet<Edge>): string[] {
  const keys = [...edges].map((edge) => [edge.from.id, edge.to.id] as const);
  keys.sort((a, b) => compareEntityIds(a[0], b[0]) || compareEntityIds(a[1], b[1]));
  return keys.map(([from, to]) => `${from}->${to}`);
}

describe('cycle edges', () => {
  // Go's sink and source passes visited nodes in map order, so the units charged varied from
  // run to run; the edges found never did. Here the passes walk the id-sorted order.
  it('TestFindCycleEdgesUnitsDoNotDependOnMapOrder', () => {
    for (let seed = 0; seed < 60; seed++) {
      let wantUnits = 0;
      let wantEdges: string[] = [];
      for (let run = 0; run < 8; run++) {
        const guard = new WorkGuard('FindCycleEdges', MAX_ENGINE_WORK_UNITS);
        const keys = edgeKeys(findCycleEdgesGuarded(build(seed), guard));
        if (run === 0) {
          wantUnits = guard.used;
          wantEdges = keys;
          continue;
        }
        expect(guard.used, `seed ${seed} run ${run}`).toBe(wantUnits);
        expect(keys, `seed ${seed} run ${run}`).toEqual(wantEdges);
      }
    }
  });
});
