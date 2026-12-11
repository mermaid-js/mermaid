// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/grouping), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/grouping (d2 411e9ce52): sequences_test.go,
// sequences_regression_test.go, sequences_correctness_test.go and resource_test.go.
//
// Go's cancellation tests fail the run from inside its context. The port has no context, so a
// probe watches the graph (a setter on `sequences`) and throws from it, or the work limit ends
// the run; the restore they check is the same. Go checks slice aliases (the backing array of
// each slice); here the arrays themselves are compared by identity and by content. Where Go
// serializes the graph with graphjson to check that no two vessels share an id, the spec checks
// the ids.
// `TestAddSequencesSnapshotCancellationPrecedesMutation` counts `ctx.Err()` polls to cancel
// inside the snapshot capture: here the work limit stops the capture.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import { GoRand } from '../go-rand/index.ts';
import { positionFromString } from '../label/position.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import {
  addNewNodeToContainer,
  addNodeToContainer,
  addNodeUnchecked,
  connect,
  newGraph,
} from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { entityId } from '../layoutgraph/id.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import { connectionTo, removeNode } from '../layoutgraph/node-sequences.ts';
import { newNode, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { syncSequences } from '../layoutgraph/sequence-geometry.ts';
import type { Sequence } from '../layoutgraph/sequence.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard, WorkLimitError } from '../limits/work.ts';
import { STEP_WEDGE_WIDTH } from '../shape/step.ts';
import { cleanup } from './lifecycle.ts';
import { sequenceDefiningEdges } from './sequence-edges.ts';
import { abductSequenceEdges, addSequences, buildSequence } from './sequences.ts';
import { compatibleStepGeometry } from './step-geometry.ts';
import { activeSequenceNodes, identifySequences } from './step-paths.ts';

const PROBE = 'sequence probe';

/** Go's `mustIdentifySequences`. */
function mustIdentifySequences(graph: Graph, nodes: Node[]): Node[][] {
  const guard = new WorkGuard('IdentifySequences', MAX_ENGINE_WORK_UNITS);
  return identifySequences(activeSequenceNodes(graph, guard), nodes, guard, compatibleStepGeometry);
}

function step(id: number, width: number, height: number): Node {
  const node = newNode(id, width, height);
  setShape(node, 'Step');
  return node;
}

/** Go's `newStepSequenceGraph`. */
function newStepSequenceGraph(): { graph: Graph; first: Node; second: Node } {
  const graph = newGraph();
  const first = step(1, 20, 10);
  const second = step(2, 40, 30);
  addNewNodeToContainer(graph, undefined, first);
  addNewNodeToContainer(graph, undefined, second);
  connect(graph, first, second);
  return { graph, first, second };
}

function rememberedSequence(graph: Graph, vessel: Node, nodes: Node[]): Sequence {
  return { vessel, nodes, graph, edgeAbductions: [], container: undefined };
}

/**
 * Runs `run` with every guard named `location` failing once it has charged `units` units, as
 * Go's cancellation does at that point.
 */
function failingGuard<T>(location: string, units: number, run: () => T): T {
  const original = WorkGuard.prototype.step;
  WorkGuard.prototype.step = function (this: WorkGuard) {
    if (this.location === location && this.used >= units) throw new WorkLimitError(location, units);
    original.call(this);
  };
  try {
    return run();
  } finally {
    WorkGuard.prototype.step = original;
  }
}

const vessels = (g: Graph): Node[] => [...g.sequences.keys()];

/**
 * Throws `PROBE` once the stage has changed `g.sequences` so that `when` holds: right after it
 * gives the graph a new map, or right after it installs a sequence in one.
 */
function probeSequences(g: Graph, when: (map: Graph['sequences']) => boolean): () => boolean {
  let sequences = g.sequences;
  let fired = false;
  const check = (map: Graph['sequences']): void => {
    if (!fired && when(map)) {
      fired = true;
      throw new Error(PROBE);
    }
  };
  const watch = (map: Graph['sequences']): Graph['sequences'] => {
    const set = map.set.bind(map);
    map.set = (key, value) => {
      set(key, value);
      check(map);
      return map;
    };
    return map;
  };
  Object.defineProperty(g, 'sequences', {
    configurable: true,
    get: () => sequences,
    set: (value: Graph['sequences']) => {
      sequences = watch(value);
      check(value);
    },
  });
  return () => fired;
}

describe('sequences_test.go', () => {
  it('TestSequenceCanBeRebuiltAfterCleanup', () => {
    const { graph, first, second } = newStepSequenceGraph();
    addSequences(graph, new GoRand(1));
    const firstVesselId = (vessels(graph)[0] as Node).id;
    cleanup(graph);
    expect(connectionTo(first, second)).toBeUndefined();
    addSequences(graph, new GoRand(1));
    expect(graph.sequences.size).toBe(1);
    expect((vessels(graph)[0] as Node).id).toBe(firstVesselId);
  });

  it('TestIdentifySequencesSkipsRememberedInactiveSteps', () => {
    const { graph, first, second } = newStepSequenceGraph();
    const remembered = rememberedSequence(graph, newNode(3, 0, 0), [first, second]);
    first.sequence = remembered;
    second.sequence = remembered;
    expect(mustIdentifySequences(graph, [first, second])).toHaveLength(0);
  });

  it('TestRememberedStepsKeepNewTransition', () => {
    const { graph, first, second } = newStepSequenceGraph();
    const random = new GoRand(2);
    addSequences(graph, random);
    cleanup(graph);
    const added = connect(graph, first, second);
    added.keepExplicit = true;
    addSequences(graph, random);
    expect(graph.sequences.size).toBe(0);
    expect(graph.edges).toEqual([added]);
  });

  it('TestAbductSequenceEdgesRetainsGraphOrder', () => {
    const graph = newGraph();
    const make = (id: number): Node => {
      const n = newNode(id, 100, 60);
      addNewNodeToContainer(graph, undefined, n);
      return n;
    };
    const [first, middle, last, left, right, vessel] = [1, 2, 3, 4, 5, 6].map(make);
    const sequence: Sequence = {
      graph,
      nodes: [first as Node, middle as Node, last as Node],
      vessel: vessel as Node,
      edgeAbductions: [],
      container: undefined,
    };
    const unrelated = connect(graph, left as Node, right as Node);
    abductSequenceEdges(sequence);
    expect(sequence.edgeAbductions).toHaveLength(0);
    const out = connect(graph, last as Node, right as Node);
    const into = connect(graph, left as Node, first as Node);
    const internal = connect(graph, first as Node, last as Node);
    abductSequenceEdges(sequence);
    const a = sequence.edgeAbductions;
    expect(a).toHaveLength(2);
    expect(a[0]?.edge).toBe(out);
    expect(a[0]?.originallyFrom).toBe(last);
    expect(a[1]?.edge).toBe(into);
    expect(a[1]?.originallyTo).toBe(first);
    expect([out.from, into.to, unrelated.from, unrelated.to]).toEqual([
      vessel,
      vessel,
      left,
      right,
    ]);
    expect([internal.from, internal.to]).toEqual([first, last]);
  });
});

describe('sequences_regression_test.go', () => {
  const threeNodes = (): { g: Graph; nodes: Node[] } => {
    const g = newGraph();
    const nodes = [1, 2, 3].map((id) => newNode(id, 30, 30));
    for (const n of nodes) addNode(g, n);
    connect(g, nodes[0] as Node, nodes[1] as Node);
    connect(g, nodes[1] as Node, nodes[2] as Node);
    return { g, nodes };
  };

  it('TestBuildSequence: the vessel is not placed when its steps are not', () => {
    const { g, nodes } = threeNodes();
    expect(buildSequence(nodes, g, undefined, 123).vessel.topLeft).toBeUndefined();
  });

  it('TestBuildSequenceUsesPositionedSteps', () => {
    const { g, nodes } = threeNodes();
    (nodes[0] as Node).topLeft = newPoint(10, 10);
    (nodes[1] as Node).topLeft = newPoint(50, 5);
    (nodes[2] as Node).topLeft = newPoint(30, 35);
    const seq = buildSequence(nodes, g, undefined, 123);
    expect(seq.vessel.topLeft).toEqual(newPoint(10, 5));
  });

  it('TestSyncSequencesInGraph', () => {
    const graph = newGraph();
    const [a, b, c, d] = [1, 2, 3, 4].map((id) => newNode(id, 100, 100));
    const abVessel = newNode(5, 200 - STEP_WEDGE_WIDTH, 100);
    const cdVessel = newNode(6, 200 - STEP_WEDGE_WIDTH, 100);
    (a as Node).topLeft = newPoint(1000, 1000);
    (b as Node).topLeft = newPoint(1100 - STEP_WEDGE_WIDTH, 1000);
    (c as Node).topLeft = newPoint(1500, 1000);
    (d as Node).topLeft = newPoint(1600 - STEP_WEDGE_WIDTH, 1000);
    for (const n of [a, b, c, d, abVessel, cdVessel] as Node[]) n.graph = graph;
    const seq = (vessel: Node, nodes: Node[]): Sequence => ({
      vessel,
      nodes,
      graph: undefined,
      edgeAbductions: [],
      container: undefined,
    });
    graph.sequences = new Map([
      [abVessel, seq(abVessel, [a as Node, b as Node])],
      [cdVessel, seq(cdVessel, [c as Node, d as Node])],
    ]);
    graph.containers = new Map([[undefined, [abVessel, c as Node, d as Node]]]);
    for (const n of graph.containers.get(undefined) ?? []) addNodeUnchecked(graph, n);
    abVessel.topLeft = newPoint(2000, 1000);
    cdVessel.topLeft = newPoint(2000, 1000);
    syncSequences(graph);
    // a and b move to their vessel; c and d, whose vessel is not in the graph, do not.
    expect(a?.topLeft).toEqual(newPoint(2000, 1000));
    expect(b?.topLeft).toEqual(newPoint(2100 - STEP_WEDGE_WIDTH, 1000));
    expect(c?.topLeft).toEqual(newPoint(1500, 1000));
    expect(d?.topLeft).toEqual(newPoint(1600 - STEP_WEDGE_WIDTH, 1000));
  });
});

/** The arrays a failed `AddSequences` must give back, by identity and content. */
function captureArrays(g: Graph, nodes: Node[]) {
  const arrays: [unknown[], unknown[], () => unknown[]][] = [
    [g.nodes, [...g.nodes], () => g.nodes],
    [g.edges, [...g.edges], () => g.edges],
    [
      g.containers.get(undefined) as Node[],
      [...(g.containers.get(undefined) ?? [])],
      () => g.containers.get(undefined) as Node[],
    ],
    ...nodes.map(
      (n) => [n.edges, [...n.edges], () => n.edges] as [unknown[], unknown[], () => unknown[]]
    ),
  ];
  return () => {
    for (const [array, contents, now] of arrays) {
      expect(now()).toBe(array);
      expect(now()).toEqual(contents);
    }
  };
}

describe('sequences_correctness_test.go and resource_test.go', () => {
  it('TestAddSequencesSnapshotCancellationPrecedesMutation: a failed capture changes nothing', () => {
    const { graph } = newStepSequenceGraph();
    const sequences = graph.sequences;
    const restored = captureArrays(graph, graph.nodes);
    // AddSequences charges the snapshot capture first: its first unit fails.
    expect(() => failingGuard('AddSequences', 0, () => addSequences(graph, new GoRand(1)))).toThrow(
      WorkLimitError
    );
    expect(graph.sequences).toBe(sequences);
    expect(graph.sequences.size).toBe(0);
    restored();
  });

  it('TestAddSequencesLateCancellationRestoresExactSliceAliases', () => {
    const { graph, first, second } = newStepSequenceGraph();
    first.topLeft = newPoint(0, 0);
    second.topLeft = newPoint(20, 0);
    const edge = graph.edges[0];
    const restored = captureArrays(graph, [first, second]);
    let installed: Graph['sequences'] | undefined;
    const fired = probeSequences(graph, (map) => {
      if (map.size > 0) installed = map;
      return map.size > 0;
    });
    expect(() => addSequences(graph, new GoRand(1))).toThrow(PROBE);
    expect(fired()).toBe(true);
    expect(installed?.size).toBe(1);
    expect(graph.sequences.size).toBe(0);
    restored();
    expect(graph.edges[0]).toBe(edge);
    expect(first.sequence).toBeUndefined();
    expect(second.sequence).toBeUndefined();
  });

  it('TestAddSequencesMidLoopCancellationRestoresRememberedTopology', () => {
    const graph = newGraph();
    for (let index = 0; index < 130; index++) {
      const node = newNode(index + 1, 10, 10);
      node.topLeft = newPoint(index * 20, 0);
      addNewNodeToContainer(graph, undefined, node);
    }
    const vessel = newNode(1_000, 10, 10);
    const sequence = rememberedSequence(graph, vessel, [graph.nodes[0] as Node]);
    (graph.nodes[0] as Node).sequence = sequence;
    graph.sequences.set(vessel, sequence);
    const original = graph.sequences;
    // Fails once the stage has replaced the map with an empty one.
    probeSequences(graph, (map) => map !== original && map.size === 0);
    expect(() => addSequences(graph, new GoRand(1))).toThrow(PROBE);
    expect(graph.sequences).toBe(original);
    expect(graph.sequences.get(vessel)).toBe(sequence);
    expect((graph.nodes[0] as Node).sequence).toBe(sequence);
  });

  it('TestSequenceDefiningEdgesMidContainerTraversalCancellation: a failed run changes nothing', () => {
    const graph = newGraph();
    for (let index = 0; index < 130; index++) {
      const container = newNode(index + 1, 10, 10);
      container.topLeft = newPoint(index * 20, 0);
      container.isContainer = true;
      addNewNodeToContainer(graph, undefined, container);
    }
    const nodes = graph.nodes;
    const before = [...nodes];
    const containers = graph.containers;
    const { graph: result } = newStepSequenceGraph();
    addSequences(result, new GoRand(1));
    cleanup(result);
    // Go cancels inside the container traversal; here the guard fails there.
    expect(() =>
      failingGuard('GetSequenceDefiningEdges', 64, () => sequenceDefiningEdges(graph, result))
    ).toThrow(WorkLimitError);
    expect(graph.containers).toBe(containers);
    expect(graph.nodes).toBe(nodes);
    expect(graph.nodes).toEqual(before);
    for (const node of graph.nodes) expect(node.graph).toBe(graph);
  });

  it('TestBuildSequenceCanReuseRememberedSteps', () => {
    const g = newGraph();
    const a = addNode(g, newNode(1, 40, 30));
    const b = addNode(g, newNode(2, 40, 30));
    connect(g, a, b);
    buildSequence([a, b], g, undefined, 3);
    expect(connectionTo(a, b)).toBeUndefined();
    // Layout output remembers sequence membership but omits its defining edges. Rebuilding
    // that remembered sequence must accept adjacent steps with no remaining connection.
    expect(() => buildSequence([a, b], g, undefined, 4)).not.toThrow();
  });

  it('TestIdentifySequencesDoesNotRediscoverRememberedSteps', () => {
    const g = newGraph();
    const a = addNode(g, step(1, 40, 30));
    const b = addNode(g, step(2, 40, 30));
    connect(g, a, b);
    const remembered = rememberedSequence(g, newNode(3, 0, 0), [a, b]);
    a.sequence = remembered;
    b.sequence = remembered;
    expect(mustIdentifySequences(g, [a, b])).toHaveLength(0);
  });

  describe('TestAddSequencesDiscardsStaleRememberedMembership', () => {
    const newRememberedGraph = () => {
      const g = newGraph();
      const a = step(1, 40, 30);
      const b = step(2, 40, 30);
      addNewNodeToContainer(g, undefined, a);
      addNewNodeToContainer(g, undefined, b);
      connect(g, a, b);
      addSequences(g, new GoRand(1));
      cleanup(g);
      return { g, a, b };
    };
    const cases: [string, (g: Graph, a: Node, b: Node) => void][] = [
      [
        'later sibling now covers the right caption',
        (_g, a, b) => {
          a.width = 120;
          b.width = 120;
          a.label = {
            text: 'Middle',
            position: positionFromString('OUTSIDE_RIGHT_MIDDLE'),
            width: 48,
            height: 21,
            positionFixed: false,
          };
          a.stepPaint = { order: 1, zIndex: 0, opaque: true };
          b.stepPaint = { order: 2, zIndex: 0, opaque: true };
        },
      ],
      [
        'reading direction changed',
        (g) => {
          g.directions.set(undefined, Orientation.Bottom);
        },
      ],
      [
        'exterior captions now overlap',
        (_g, a, b) => {
          for (const node of [a, b]) {
            node.label = {
              text: '',
              position: positionFromString('OUTSIDE_TOP_CENTER'),
              width: 120,
              height: 15,
              positionFixed: true,
            };
          }
        },
      ],
      [
        'authored height changed',
        (_g, _a, b) => {
          b.height = 20;
          b.desiredHeight = b.height;
        },
      ],
      ['shape changed', (_g, _a, b) => setShape(b, 'Square')],
      [
        'container changed',
        (g, _a, b) => {
          const container = newNode(10, 100, 100);
          container.isContainer = true;
          addNewNodeToContainer(g, undefined, container);
          g.containers.set(
            undefined,
            (g.containers.get(undefined) ?? []).filter((child) => child !== b)
          );
          addNodeToContainer(g, container, b);
        },
      ],
      ['membership cleared', (_g, _a, b) => (b.sequence = undefined)],
      [
        'membership no longer contiguous',
        (g, a, b) => {
          const other = newNode(10, 20, 20);
          addNodeUnchecked(g, other);
          g.containers.set(undefined, [a, other, b]);
        },
      ],
    ];
    it.each(cases)('%s', (_name, mutate) => {
      const { g, a, b } = newRememberedGraph();
      mutate(g, a, b);
      addSequences(g, new GoRand(1));
      expect(g.sequences.size).toBe(0);
      expect(a.sequence).toBeUndefined();
      expect(b.sequence).toBeUndefined();
    });
  });

  it('TestAddSequencesDoesNotResurrectRemovedRememberedStep', () => {
    const g = newGraph();
    const a = step(1, 40, 30);
    const b = step(2, 40, 30);
    addNewNodeToContainer(g, undefined, a);
    addNewNodeToContainer(g, undefined, b);
    connect(g, a, b);
    addSequences(g, new GoRand(1));
    cleanup(g);
    // The removed node stays in the container list: discovery must not bring it back.
    removeNode(g, b);
    addSequences(g, new GoRand(1));
    expect(g.sequences.size).toBe(0);
    for (const node of g.nodes) {
      expect(node).not.toBe(b);
      expect(node.id).not.toBe(b.id);
    }
  });

  it('TestAddSequencesReservesOrdinaryNodeIDs', () => {
    const seed = 19;
    const probe = new GoRand(seed);
    const collidingId = entityId(probe.int63());
    const g = newGraph();
    const ordinary = newNode(collidingId, 40, 30);
    const a = step(1, 40, 30);
    const b = step(2, 40, 30);
    for (const n of [ordinary, a, b]) addNewNodeToContainer(g, undefined, n);
    connect(g, a, b);
    const layoutRand = new GoRand(seed);
    addSequences(g, layoutRand);
    expect(g.sequences.size).toBe(1);
    const vessel = vessels(g)[0] as Node;
    expect(vessel.id).not.toBe(ordinary.id);
    expect(vessel.id).toBe(entityId(BigInt(collidingId) + 1n));
    // Resolving the collision draws nothing more.
    expect(layoutRand.int63()).toBe(probe.int63());
  });

  it('TestAddSequencesReservesRememberedIDsAcrossContainers', () => {
    const g = newGraph();
    // containerRDFSOrder visits root children in reverse, so adding B before A makes A the
    // earlier sequence-id allocation container.
    const containerB = newNode(100, 100, 100);
    containerB.isContainer = true;
    const containerA = newNode(200, 100, 100);
    containerA.isContainer = true;
    addNewNodeToContainer(g, undefined, containerB);
    addNewNodeToContainer(g, undefined, containerA);
    const addSteps = (container: Node, firstId: number): Node[] => {
      const first = step(firstId, 40, 30);
      const second = step(firstId + 1, 40, 30);
      addNewNodeToContainer(g, container, first);
      addNewNodeToContainer(g, container, second);
      connect(g, first, second);
      return [first, second];
    };
    const oldA = addSteps(containerA, 1);
    const oldB = addSteps(containerB, 3);
    const seed = 73;
    addSequences(g, new GoRand(seed));
    expect(g.sequences.size).toBe(2);
    const oldAId = oldA[0]?.sequence?.vessel.id;
    const oldBId = oldB[0]?.sequence?.vessel.id;
    const probe = new GoRand(seed);
    expect(entityId(probe.int63())).toBe(oldAId);
    expect(entityId(probe.int63())).toBe(oldBId);

    cleanup(g);
    const newA = addSteps(containerA, 5);
    addSequences(g, new GoRand(seed));
    expect(g.sequences.size).toBe(3);
    expect(newA[0]?.sequence).toBeDefined();
    expect(newA[0]?.sequence?.vessel.id).not.toBe(oldBId);
    const ids = (): EntityId[] => vessels(g).map((v) => v.id);
    expect(new Set(ids()).size).toBe(3);
    const first = [...g.sequences].map(([v, s]) => [v.id, s.nodes.map((n) => n.id)]);

    cleanup(g);
    addSequences(g, new GoRand(seed));
    // The same topology is rebuilt with the same vessels and members.
    expect([...g.sequences].map(([v, s]) => [v.id, s.nodes.map((n) => n.id)])).toEqual(first);
  });
});
