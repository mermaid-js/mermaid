// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_quiet_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_quiet_test.go (d2 411e9ce52):
// TestQuietSkipsMatchFullSearch, TestIdleLevelsMatchFullPasses and
// TestKnownNoOpCompactionsMatchFullSchedule, with the helpers `randomPlaceGraph` and
// `placedGeometry` of optimizer_search3_test.go.
//
// Go's switches are the run context's fields here: `scoreMemoStats` (Go's `scoreMemoContextKey`),
// `skipIdlePasses` and `skipKnownNoOpCompactions` (Go's package variables).
//
// Go's `prepareForPlacement` runs the stages before node placement: `Prescale`,
// `grouping.AddSequences`, `Prepare`, `trees.Preprocess`, `hierarchy.Assign` and `Place`,
// `hierarchy.RemoveIsolatedMemberships`, `grouping.AddClusters` and `proximity.AddHubs`. The
// sequence, tree, hierarchy, cluster and hub preprocessing are not ported yet (their engine stages
// are empty), so the spec runs `Prescale` and `Prepare` only. The graphs then have no sequences,
// trees, hierarchies, clusters or hubs, and Go's tallies (4544 skipped swap searches and
// transposes, 31 isolated nodes, 123 skipped compactions) do not apply: the spec asserts that
// both runs agree and that each kind of skip happens, as Go does.
// Not ported: Go's `skipSlowUnderRace` (the port has no race detector).
// cspell:ignore Prescale

import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/index.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { allDescendantNodes } from '../layoutgraph/graph-placement.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isDescendantOf } from '../layoutgraph/node-geometry.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import type { RunContext, ScoreMemoStats } from '../layoutgraph/run-context.ts';
import { placementPlace, placementPrepare, placementPrescale } from './stages.ts';

/**
 * Go's `randomPlaceGraph`: top-level nodes, some containers, maybe a hub, random edges. Go's loop
 * conditions draw again on every iteration, and so do these.
 */
function randomPlaceGraph(random: GoRand): Graph {
  const g = newGraph();
  let id = 1;
  const all: Node[] = [];
  const add = (container: Node | undefined, width: number, height: number): Node => {
    const node = newNode(id, width, height);
    id++;
    addNewNodeToContainer(g, container, node);
    all.push(node);
    return node;
  };
  const top = 3 + random.intn(9);
  for (let i = 0; i < top; i++) {
    const node = add(undefined, 20 + 10 * random.intn(12), 20 + 10 * random.intn(8));
    if (random.intn(5) === 0) {
      for (let k = 0; k < 1 + random.intn(4); k++) {
        add(node, 20 + 10 * random.intn(6), 20 + 10 * random.intn(5));
      }
    }
  }
  if (random.intn(2) === 0) {
    const hub = add(undefined, 60, 40);
    for (let k = 0; k < 4 + random.intn(5); k++) connect(g, hub, add(undefined, 30, 30));
  }
  for (let k = 0; k < all.length + random.intn(all.length); k++) {
    const a = all[random.intn(all.length)] as Node;
    const b = all[random.intn(all.length)] as Node;
    if (a === b || isDescendantOf(a, b) || isDescendantOf(b, a)) continue;
    const edge = connect(g, a, b);
    if (random.intn(2) === 0) edge.targetArrowhead = TRIANGLE_ARROWHEAD;
    if (random.intn(4) === 0) {
      edge.label = {
        text: 'l',
        position: 0,
        width: 10 + random.intn(30),
        height: 10,
        positionFixed: false,
      };
    }
  }
  return g;
}

const bitsView = new DataView(new ArrayBuffer(8));

function bits(value: number): string {
  bitsView.setFloat64(0, value);
  return bitsView.getBigUint64(0).toString(16);
}

/** Go's `placedGeometry`: every node's geometry (graph nodes and descendants) as exact bits. */
function placedGeometry(g: Graph): string {
  const parts: string[] = [];
  for (const node of g.nodes) {
    for (const n of [node, ...allDescendantNodes(g, node, true)]) {
      const size = `${bits(n.width)} ${bits(n.height)}`;
      const tl = n.topLeft;
      parts.push(
        tl === undefined
          ? `${String(n.id)}:nil ${size};`
          : `${String(n.id)}:${bits(tl.x)},${bits(tl.y)} ${size};`
      );
    }
  }
  return parts.join('');
}

function newStats(fields: Partial<ScoreMemoStats> = {}): ScoreMemoStats {
  return {
    off: false,
    verify: false,
    lookups: 0,
    hits: 0,
    lowerBounded: 0,
    quietSwaps: 0,
    quietTransposes: 0,
    compactionSkips: 0,
    mismatches: 0,
    firstMismatch: '',
    ...fields,
  };
}

interface PlaceRun {
  err: string;
  geometry: string;
  graph: Graph;
}

/** Places Go's random graph of `seed` under `options`; Go's `prepareForPlacement`, then `Place`. */
function placeRandom(seed: number, options: Partial<RunContext>): PlaceRun {
  const g = randomPlaceGraph(new GoRand(seed));
  const ctx: RunContext = { ...newRunContext('quiet spec'), ...options };
  placementPrescale(g);
  placementPrepare(g);
  try {
    placementPlace(ctx, g, seed);
  } catch (error) {
    return { err: (error as Error).message, geometry: placedGeometry(g), graph: g };
  }
  return { err: '<nil>', geometry: placedGeometry(g), graph: g };
}

function expectSameRun(got: PlaceRun, want: PlaceRun, label: string): void {
  expect(got.err, label).toBe(want.err);
  expect(got.geometry, label).toBe(want.geometry);
}

describe('quiet skips', () => {
  it('skip only swap searches and transposes that find nothing (TestQuietSkipsMatchFullSearch)', () => {
    const skipping = newStats();
    const verified = newStats({ verify: true });
    let placed = 0;
    for (let trial = 0; trial < 20; trial++) {
      const seed = 900 + trial;
      const want = placeRandom(seed, { scoreMemoStats: newStats({ off: true }) });
      for (const stats of [skipping, verified]) {
        expectSameRun(placeRandom(seed, { scoreMemoStats: stats }), want, `trial ${trial}`);
      }
      if (want.err === '<nil>') placed++;
    }
    expect(verified.mismatches, verified.firstMismatch).toBe(0);
    expect(placed).toBeGreaterThan(0);
    expect(skipping.quietSwaps).toBeGreaterThan(0);
    expect(skipping.quietTransposes).toBeGreaterThan(0);
    expect(verified.quietSwaps).toBe(skipping.quietSwaps);
    expect(verified.quietTransposes).toBe(skipping.quietTransposes);
  }, 120_000);

  it('skip the passes of idle levels without a change (TestIdleLevelsMatchFullPasses)', () => {
    let placed = 0;
    let isolated = 0;
    for (let trial = 0; trial < 30; trial++) {
      const seed = 1300 + trial;
      const want = placeRandom(seed, { skipIdlePasses: false });
      const got = placeRandom(seed, { skipIdlePasses: true });
      for (const n of randomPlaceGraph(new GoRand(seed)).nodes) {
        if (n.edges.length === 0 && n.nears.size === 0) isolated++;
      }
      expectSameRun(got, want, `trial ${trial}`);
      if (want.err === '<nil>') placed++;
    }
    expect(placed).toBeGreaterThan(0);
    expect(isolated).toBeGreaterThan(0);
  }, 120_000);

  it('skip only compactions that change nothing (TestKnownNoOpCompactionsMatchFullSchedule)', () => {
    const skipping = newStats();
    const verified = newStats({ verify: true });
    for (let trial = 0; trial < 20; trial++) {
      const seed = 1700 + trial;
      const want = placeRandom(seed, {
        skipKnownNoOpCompactions: false,
        scoreMemoStats: newStats(),
      });
      for (const stats of [skipping, verified]) {
        const got = placeRandom(seed, { skipKnownNoOpCompactions: true, scoreMemoStats: stats });
        expectSameRun(got, want, `trial ${trial}`);
      }
    }
    expect(verified.mismatches, verified.firstMismatch).toBe(0);
    expect(skipping.compactionSkips).toBeGreaterThan(0);
    expect(verified.compactionSkips).toBe(skipping.compactionSkips);
  }, 120_000);
});
