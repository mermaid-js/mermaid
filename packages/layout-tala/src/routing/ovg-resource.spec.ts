// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_resource_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_resource_test.go,
// ovg_resource_stage_test.go and ovg_stage_room_test.go (d2 411e9ce52). The port has no
// context, so Go's cancellation tests have no counterpart, and it charges a stage aggregate
// unit by unit where Go batches; the aggregate tests check that the charges are the same. The
// tests that route edges (`TestOVGBuildLimitsPreserveSuccessfulOutputOrder`,
// `TestRouteEdgesResourceFailurePreservesSelectedRoute`) route a whole graph, which is #1476's.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Hierarchy } from '../layoutgraph/hierarchy.ts';
import { FloatSet, newBuildOVG } from './ovg.ts';
import { buildOVGFromGraphWithGuard } from './ovg-build.ts';
import { connectNodes } from './ovg-connect.ts';
import { newOVGForHierarchy } from './ovg-hierarchy.ts';
import { newOVGNode } from './ovg-node.ts';
import { addIntersections } from './ovg-points.ts';
import {
  checkedOVGEdgeCapacity,
  defaultOVGBuildLimits,
  OVGBuildGuard,
  OVGResourceLimitError,
} from './ovg-resource.ts';
import type { OVGBuildLimits } from './ovg-resource.ts';
import { hierarchyWithLevels, placedNode, TestBudget } from './spec-helpers.ts';
import { buildTunnels } from './tunnel.ts';

const small = (changes: Partial<OVGBuildLimits>): OVGBuildLimits => ({
  intersectionCandidates: 100,
  nodes: 100,
  edges: 100,
  work: 10_000,
  ...changes,
});

function floats(...values: number[]): FloatSet {
  const set = new FloatSet();
  for (const v of values) set.add(v);
  return set;
}

function expectResourceError(run: () => unknown, resource: string): void {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(OVGResourceLimitError);
  expect((caught as Error).message).toContain(resource);
}

/** Go's `newOVGCancellationGraph`: two 40x40 nodes and an edge. */
function twoNodes(targetX: number, targetY: number): Graph {
  const graph = newGraph();
  const source = placedNode(graph, 1, [40, 40], [0, 0]);
  const target = placedNode(graph, 2, [40, 40], [targetX, targetY]);
  connect(graph, source, target);
  return graph;
}

function hierarchyGraph(): { graph: Graph; hierarchy: Hierarchy } {
  const graph = newGraph();
  const top = placedNode(graph, 1, [80, 60], [0, 0]);
  const bottom = placedNode(graph, 2, [80, 60], [0, 160]);
  connect(graph, top, bottom);
  graph.directions.set(undefined, Orientation.Bottom);
  const hierarchy = hierarchyWithLevels([
    [top, 0],
    [bottom, 1],
  ]);
  top.hierarchy = hierarchy;
  bottom.hierarchy = hierarchy;
  return { graph, hierarchy };
}

describe('OVG build limits', () => {
  it('keeps the default caps, and the whole work budget usable', () => {
    const limits = defaultOVGBuildLimits();
    expect(limits).toEqual({
      intersectionCandidates: 1_000_000,
      nodes: 200_000,
      edges: 500_000,
      work: 250_000_000,
    });
    const guard = new OVGBuildGuard(limits);
    guard.reserveWork(limits.work);
    expectResourceError(() => guard.step(), 'work units');
  });

  it('rejects the candidates before any work on them', () => {
    const guard = new OVGBuildGuard(small({ intersectionCandidates: 3 }));
    const ovg = newBuildOVG([], guard);
    expectResourceError(
      () => addIntersections(ovg, newGraph(), floats(0, 1), floats(0, 1), guard),
      'intersection candidate count'
    );
    expect(ovg.nodes).toHaveLength(0);
    expect(guard.work).toBe(0);
  });

  it('rejects the work of the candidates before making any', () => {
    const guard = new OVGBuildGuard(small({ work: 3 }));
    const ovg = newBuildOVG([], guard);
    expectResourceError(
      () => addIntersections(ovg, newGraph(), floats(0, 1), floats(0, 1), guard),
      'work units'
    );
    expect(ovg.nodes).toHaveLength(0);
  });

  it('bounds the nodes made', () => {
    const guard = new OVGBuildGuard(small({ nodes: 1 }));
    const ovg = newBuildOVG([], guard);
    expectResourceError(
      () => addIntersections(ovg, newGraph(), floats(0, 1), floats(0), guard),
      'node count'
    );
    expect(ovg.nodes).toHaveLength(1);
  });

  it('bounds the edges made', () => {
    const guard = new OVGBuildGuard(small({ edges: 1 }));
    const ovg = newBuildOVG([], guard);
    for (const x of [0, 10, 20]) guard.addNode(ovg, newOVGNode(newPoint(x, 0)));
    expectResourceError(() => connectNodes(ovg, newGraph(), guard), 'edge count');
    expect(ovg.edges).toHaveLength(1);
  });

  it('stops a hierarchy after real construction', () => {
    const { graph, hierarchy } = hierarchyGraph();
    const baseline = new OVGBuildGuard(defaultOVGBuildLimits());
    newOVGForHierarchy(graph, hierarchy, baseline);
    expect(baseline.nodes).toBeGreaterThan(0);
    expect(baseline.work).toBeGreaterThanOrEqual(4);
    const limited = new OVGBuildGuard({
      ...defaultOVGBuildLimits(),
      work: Math.floor(baseline.work / 2),
    });
    expectResourceError(() => newOVGForHierarchy(graph, hierarchy, limited), 'work units');
    expect(limited.nodes).toBeGreaterThan(0);
    // The mirror and transpose are undone on the way out.
    expect(graph.nodes.map((n) => n.topLeft)).toEqual([newPoint(0, 0), newPoint(0, 160)]);
  });

  it('stops tunnels after their derived nodes', () => {
    const graph = twoNodes(300, 0);
    connect(graph, graph.nodes[0]!, graph.nodes[1]!);
    connect(graph, graph.nodes[0]!, graph.nodes[1]!);
    const baseline = new OVGBuildGuard(defaultOVGBuildLimits());
    expect(buildTunnels(graph, baseline).length).toBeGreaterThan(0);
    expect(baseline.nodes).toBeGreaterThan(0);
    const limited = new OVGBuildGuard({ ...defaultOVGBuildLimits(), work: baseline.work - 1 });
    expectResourceError(() => buildTunnels(graph, limited), 'work units');
    expect(limited.nodes).toBeGreaterThan(0);
  });

  it('stops the full build in the middle', () => {
    const graph = twoNodes(200, 100);
    const baseline = new OVGBuildGuard(defaultOVGBuildLimits());
    buildOVGFromGraphWithGuard(graph, [], baseline);
    expect(baseline.nodes).toBeGreaterThan(0);
    expect(baseline.candidates).toBeGreaterThan(0);
    const limited = new OVGBuildGuard({
      ...defaultOVGBuildLimits(),
      work: Math.floor(baseline.work / 3),
    });
    expectResourceError(() => buildOVGFromGraphWithGuard(graph, [], limited), 'work units');
    expect(limited.nodes).toBeGreaterThan(0);
    expect(limited.candidates).toBeGreaterThan(0);
  });

  it('bounds the sweep edge capacity without overflow', () => {
    expect(checkedOVGEdgeCapacity(0, 6, 2, 3, 100, 2 ** 31 - 1)).toBe(7);
    expectResourceError(
      () => checkedOVGEdgeCapacity(0, 2_000_000_000, 1, 1, Number.MAX_SAFE_INTEGER, 2 ** 31 - 1),
      'allocation capacity'
    );
    expectResourceError(
      () => checkedOVGEdgeCapacity(0, Number.MAX_SAFE_INTEGER, 1, 1, Infinity, Infinity),
      'edge capacity'
    );
  });
});

describe('OVG build guard on a stage aggregate', () => {
  it('charges the aggregate what it charges itself', () => {
    const aggregate = new TestBudget(1_000_000_000);
    const guard = new OVGBuildGuard(defaultOVGBuildLimits(), aggregate);
    buildOVGFromGraphWithGuard(twoNodes(200, 100), [], guard);
    expect(guard.work).toBeGreaterThan(0);
    expect(aggregate.used).toBe(guard.work);
  });

  // Go's TestOVGBuildGuardBatchesAgainstCurrentStageRoom: the stage is charged directly
  // between batches of steps, as RouteGraph does between the builds of its subgraphs, and
  // single steps and stepN exhaust it at the same unit, with the same error and counts, as one
  // reserveWork(1) per unit.
  type Mode = 'literal' | 'step' | 'stepN';
  const limit = 10_000;
  function run(mode: Mode, between: readonly number[], steps: number) {
    const stage = new TestBudget(limit);
    const guard = new OVGBuildGuard(defaultOVGBuildLimits(), stage);
    const outcome = (error: string) => ({ error, stageUsed: stage.used, work: guard.work });
    try {
      for (const charge of between) {
        stage.add(charge);
        for (let done = 0; done < steps; ) {
          const n = mode === 'stepN' ? Math.min(7, steps - done) : 1;
          if (mode === 'literal') guard.reserveWork(1);
          else if (mode === 'step') guard.step();
          else guard.stepN(n);
          done += n;
        }
      }
    } catch (error) {
      return outcome(String(error));
    }
    return outcome('');
  }

  it.each([
    { between: [9_990], steps: 100, fails: true },
    { between: [100, 9_000, 601], steps: 100, fails: true },
    { between: [100, 9_000, 600], steps: 100, fails: false },
    { between: [5_000, 4_000, 700], steps: 150, fails: true },
    { between: [0, 9_995], steps: 3, fails: true },
    { between: [0, 9_994], steps: 3, fails: false },
    { between: [3_000, 3_000, 1_001], steps: 1_000, fails: true },
    { between: [1, 1, 1], steps: 1_200, fails: false },
  ])('batches against the room left now: $between, $steps steps', ({ between, steps, fails }) => {
    const want = run('literal', between, steps);
    expect(want.error !== '').toBe(fails);
    expect(run('step', between, steps)).toEqual(want);
    expect(run('stepN', between, steps)).toEqual(want);
  });

  it('leaves the stepped counts when a batch passes the stage limit', () => {
    const stage = new TestBudget(5);
    const guard = new OVGBuildGuard(defaultOVGBuildLimits(), stage);
    expect(() => guard.stepN(10)).toThrow('work exceeds limit 5');
    // As ten steps: five fit, the sixth is counted here and refused by the stage.
    expect(guard.work).toBe(6);
    expect(stage.used).toBe(5);
  });
});
