// Ported from d2 d2layouts/d2talalayout/internal/trees/atomicity_test.go (d2 411e9ce52): a
// failed `PreprocessTrees` or `PlaceTrees` leaves the graph exactly as it was.
//
// Go's probes fail the run from inside its context (`Err()` polled by the guards). The port has
// no context, so a probe here watches the graph (a setter on `nodes` or `trees`, a proxy on the
// node list) and throws from it, or lets the work limit end the run. Not ported: the probes that
// only differ in what cancels the run (`…CancellationInsideLayoutKernel…`,
// `…CancellationInsideLabelKernel…`, `…PanicInsideLayoutKernel…`), and the check after a
// reconnection, whose probe polls the context between two guard steps.
import { describe, expect, it } from 'vitest';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newGraph } from '../layoutgraph/graph.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { newGraphStateSnapshot, updateGraphState } from '../layoutgraph/transaction-state.ts';
import { MAX_TRANSACTION_WORK_UNITS, WorkGuard, WorkLimitError } from '../limits/work.ts';
import {
  placeTrees,
  placeTreesWithWorkLimit,
  preprocessTreesWithWorkLimit,
  treesPlace,
  treesPreprocess,
} from './layout.ts';
import {
  addTreePreprocessEdge,
  addTreePreprocessNode,
  captureTreeState,
  restoreProblems,
  manyBranchingPlacementTreesGraph,
  treePreprocessReconnectGraph,
} from './testing/tree-graphs.ts';

const PROBE = 'deterministic tree preprocessing probe';

/** Go's `measureTreeSnapshotWork`: the units the topology snapshot of both stages charges. */
function snapshotWork(g: Graph): number {
  const guard = new WorkGuard('TreeSnapshotMeasurement', MAX_TRANSACTION_WORK_UNITS);
  updateGraphState(
    newGraphStateSnapshot({ captureTopology: true, captureEdgeRoutes: true }),
    g,
    guard
  );
  return guard.used;
}

/**
 * Watches `g.nodes` for an assignment that leaves fewer nodes (a fringe removal), and throws
 * `PROBE` from it when `fail` is set.
 */
function watchFringeRemoval(g: Graph, fail: boolean): { observed: () => boolean } {
  let nodes = g.nodes;
  const count = nodes.length;
  let seen = false;
  Object.defineProperty(g, 'nodes', {
    configurable: true,
    get: () => nodes,
    set: (value: Node[]) => {
      nodes = value;
      if (value.length < count) {
        seen = true;
        if (fail) throw new Error(PROBE);
      }
    },
  });
  return { observed: () => seen };
}

/** Counts the nodes added to `g.nodes` after the probe was set. */
function watchNodeAdditions(g: Graph): { observed: () => boolean } {
  const initial = g.nodes.length;
  let seen = false;
  g.nodes = new Proxy(g.nodes, {
    set(target, key, value) {
      if (typeof key === 'string' && /^\d+$/.test(key) && Number(key) >= initial) seen = true;
      return Reflect.set(target, key, value);
    },
  });
  return { observed: () => seen };
}

describe('treesPreprocess is atomic', () => {
  it('restores the exact topology after an error following fringe removal (TestPreprocessTreesCancellationAfterFringeRemovalRestoresExactTopology, …PanicAfterMutation…)', () => {
    const { g } = treePreprocessReconnectGraph(8);
    const state = captureTreeState(g);
    const probe = watchFringeRemoval(g, true);
    expect(() => {
      treesPreprocess(g);
    }).toThrow(PROBE);
    expect(probe.observed()).toBe(true);
    // The probe stays on the graph; the nodes it holds are the restored ones.
    expect(restoreProblems(state, g)).toEqual([]);
  });

  it('restores the exact topology after an error following the tree map mutation (TestPreprocessTreesCancellationAfterTreeMapMutationRestoresExactTopology)', () => {
    const { g } = treePreprocessReconnectGraph(8);
    const state = captureTreeState(g);
    let trees = g.trees;
    let observed = false;
    Object.defineProperty(g, 'trees', {
      configurable: true,
      get: () => trees,
      set: (value: typeof g.trees) => {
        trees = value;
        if (value.size > 0) {
          observed = true;
          throw new Error(PROBE);
        }
      },
    });
    expect(() => {
      treesPreprocess(g);
    }).toThrow(PROBE);
    expect(observed).toBe(true);
    expect(restoreProblems(state, g)).toEqual([]);
  });

  it('restores the exact topology when the work limit ends it after a mutation (TestPreprocessTreesInjectedWorkLimitAfterMutationIsAtomic)', () => {
    const { g } = treePreprocessReconnectGraph(80);
    const limit = snapshotWork(g) + 900;
    const state = captureTreeState(g);
    const probe = watchFringeRemoval(g, false);
    expect(() => {
      preprocessTreesWithWorkLimit(g, limit);
    }).toThrow(WorkLimitError);
    expect(probe.observed()).toBe(true);
    expect(restoreProblems(state, g)).toEqual([]);
  });
});

/** Go's `measurePlaceTreesWork`: the units `placeTrees` charges on a fresh graph. */
function measurePlaceTreesWork(treeCount: number): number {
  const { g } = manyBranchingPlacementTreesGraph(treeCount);
  const guard = new WorkGuard('PlaceTreesMeasurement', MAX_TRANSACTION_WORK_UNITS);
  updateGraphState(
    newGraphStateSnapshot({ captureTopology: true, captureEdgeRoutes: true }),
    g,
    guard
  );
  placeTrees(newRunContext('PlaceTreesTest'), g, undefined, guard);
  expect(guard.used).toBeGreaterThan(0);
  return guard.used;
}

describe('treesPlace is atomic', () => {
  const ctx = (): ReturnType<typeof newRunContext> => newRunContext('PlaceTreesTest');

  it('rolls back an earlier placement when the aggregate limit ends the run (TestPlaceTreesAggregateWorkLimitRollsBackEarlierPlacement)', () => {
    const { g } = manyBranchingPlacementTreesGraph(12);
    const state = captureTreeState(g);
    const reconnected = watchNodeAdditions(g);
    // The guarded discovery and first complete placement use fewer than 5000 units. The guard is
    // shared, so a later placement crosses the limit after the first tree is reconnected.
    expect(() => {
      placeTreesWithWorkLimit(ctx(), g, undefined, 5000);
    }).toThrow(WorkLimitError);
    expect(reconnected.observed()).toBe(true);
    expect(restoreProblems(state, g)).toEqual([]);
  });

  it('accepts its exact measured work (TestPlaceTreesExactWorkLimitSucceeds)', () => {
    const required = measurePlaceTreesWork(4);
    const { g } = manyBranchingPlacementTreesGraph(4);
    expect(() => {
      placeTreesWithWorkLimit(ctx(), g, undefined, required);
    }).not.toThrow();
  });

  it('fails atomically one unit over (TestPlaceTreesOneUnitOverLimitFailsAtomically)', () => {
    const required = measurePlaceTreesWork(4);
    const { g } = manyBranchingPlacementTreesGraph(4);
    const state = captureTreeState(g);
    expect(() => {
      placeTreesWithWorkLimit(ctx(), g, undefined, required - 1);
    }).toThrow(WorkLimitError);
    expect(restoreProblems(state, g)).toEqual([]);
  });

  it('fails atomically on representative hostile work (TestPlaceTreesRepresentativeHostileLimitFailureIsAtomic)', () => {
    const { g } = manyBranchingPlacementTreesGraph(32);
    const state = captureTreeState(g);
    const reconnected = watchNodeAdditions(g);
    expect(() => {
      placeTreesWithWorkLimit(ctx(), g, undefined, 1_000_000);
    }).toThrow(WorkLimitError);
    expect(reconnected.observed()).toBe(true);
    expect(restoreProblems(state, g)).toEqual([]);
  });

  it('puts the graph back after an error following a partial reconnection (TestPlaceTreesErrorAfterPartialReconnectRestoresExactTopology)', () => {
    const { g } = manyBranchingPlacementTreesGraph(12);
    let laterRoot;
    for (const roots of g.trees.values()) {
      if (roots.length > 1) {
        laterRoot = roots[roots.length - 1];
        break;
      }
    }
    expect(laterRoot?.children.length).toBeGreaterThanOrEqual(2);
    (laterRoot?.children.at(-1) as { sentinelEdge: unknown }).sentinelEdge = undefined;
    const state = captureTreeState(g);
    const reconnected = watchNodeAdditions(g);
    expect(() => {
      treesPlace(ctx(), g, undefined);
    }).toThrow(/no complete sentinel edge/);
    expect(reconnected.observed()).toBe(true);
    expect(restoreProblems(state, g)).toEqual([]);
  });

  it('accepts representative stress under its budget (TestPlaceTreesCalibratedBudgetAcceptsRepresentativeStress)', () => {
    for (const treeCount of [48, 64]) {
      const { g } = manyBranchingPlacementTreesGraph(treeCount);
      expect(() => {
        treesPlace(ctx(), g, undefined);
      }).not.toThrow();
    }
    // deep-240: a line of 240 nodes ending in a branch.
    const g = newGraph();
    const core = [1, 2, 3].map((id) => addTreePreprocessNode(g, id)) as [Node, Node, Node];
    addTreePreprocessEdge(g, core[0], core[1]);
    addTreePreprocessEdge(g, core[1], core[2]);
    addTreePreprocessEdge(g, core[2], core[0]);
    let previous = core[0];
    for (let i = 0; i < 240; i++) {
      const node = addTreePreprocessNode(g, 10_000 + i);
      addTreePreprocessEdge(g, previous, node);
      previous = node;
    }
    for (let i = 0; i < 2; i++)
      addTreePreprocessEdge(g, previous, addTreePreprocessNode(g, 20_000 + i));
    treesPreprocess(g);
    expect(() => {
      treesPlace(ctx(), g, undefined);
    }).not.toThrow();
  });
});
