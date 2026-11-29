// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/discovery_correctness_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/discovery_correctness_test.go
// (d2 411e9ce52). TestAssignNodeHierarchyRecomputeRollbackRestoresMembership cancels through
// the context and has no counterpart: the port has no context.
// TestAssignNodeHierarchyClearsMembershipOfExtractedTreeNodes is ported with #1469.
// TestAssignNodeHierarchyRecomputesContainerMembership is ported with #1467: Go reads its
// fixture with graphjson, which is test-only and lives in packages/conformance, so
// `simpleContainerHierarchy` reads the same file's few fields here and fails on any other.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/index.ts';
import { addSequences } from '../grouping/sequences.ts';
import { positionFromString } from '../label/position.ts';
import { initialize } from '../labeling/model.ts';
import { TRIANGLE_ARROWHEAD, NO_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import {
  addNewNodeToContainer,
  addNodeUnchecked,
  connect,
  newGraph,
} from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { entityId } from '../layoutgraph/id.ts';
import { newNode, setShape } from '../layoutgraph/node.ts';
import { computeNodeSpacing } from '../layoutgraph/node-spacing.ts';
import { computeOffsets } from '../loops/loops.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { treesPreprocess } from '../trees/layout.ts';
import { countEdgeDirection } from './discovery-checks.ts';
import { makeSimpleDAG } from './discovery-dag.ts';
import { assign } from './discovery.ts';
import { candidates } from './eligibility.ts';
import { isSink, isSource } from './placement-geometry.ts';
import { newHierarchyWithLevels } from './testing/discovery-graphs.ts';

const ctx = () => newRunContext('test');

const FIXTURE = join(
  import.meta.dirname,
  '../../../conformance/src/tala/generated/layout/simple_container_hierarchy.input.json'
);

interface FixtureNode {
  id: number;
  d2id: string;
  width: number;
  height: number;
  topLeft: null;
  shapeType: string;
  label: { Text: string; Position: string; Width: number; Height: number };
}
interface FixtureEdge {
  id: number;
  from: number;
  to: number;
  sourceArrowhead: string;
  targetArrowhead: string;
}

/**
 * The graph of TALA's testdata/layout/simple_container_hierarchy (TALA's input file, byte for
 * byte, in the oracle's goldens), read as graphjson.Deserialize reads it. The file has only
 * these fields, all of their values plain; anything else fails.
 */
function simpleContainerHierarchy(): Graph {
  const file = JSON.parse(readFileSync(FIXTURE, 'utf8')) as {
    nodes: FixtureNode[];
    edges: FixtureEdge[];
    containers: Record<string, number[]>;
  };
  const g = newGraph();
  const byId = new Map<number, Node>();
  for (const n of file.nodes) {
    expect(Object.keys(n).sort()).toEqual(
      ['d2id', 'height', 'id', 'label', 'shapeType', 'topLeft', 'width'].sort()
    );
    expect(n.topLeft).toBeNull();
    const node = newNode(entityId(n.id), n.width, n.height);
    node.d2Id = n.d2id;
    setShape(node, n.shapeType);
    node.label = {
      text: n.label.Text,
      position: positionFromString(n.label.Position),
      width: n.label.Width,
      height: n.label.Height,
      positionFixed: false,
    };
    byId.set(n.id, node);
    addNodeUnchecked(g, node);
  }
  const ids = Object.keys(file.containers)
    .map(Number)
    .sort((a, b) => a - b);
  for (const id of ids) {
    const container = id === 0 ? undefined : byId.get(id);
    if (container !== undefined) container.isContainer = true;
    const children = (file.containers[String(id)] ?? []).map((child) => byId.get(child) as Node);
    for (const child of children) child.container = container;
    g.containers.set(container, children);
  }
  expect(Object.keys(file).sort()).toEqual(
    [
      'CellSize',
      'clusterVessels',
      'clusters',
      'containers',
      'crossingCost',
      'edges',
      'nodes',
      'nonCenterPortCost',
      'sequenceVessels',
      'sequences',
      'trees',
      'turnCost',
    ].sort()
  );
  const rest = file as unknown as Record<string, unknown>;
  for (const key of ['CellSize', 'crossingCost', 'turnCost', 'nonCenterPortCost']) {
    expect(rest[key]).toBe(0);
  }
  for (const key of ['clusters', 'sequences', 'clusterVessels', 'sequenceVessels', 'trees']) {
    expect(rest[key]).toEqual({});
  }
  for (const e of file.edges) {
    expect(Object.keys(e).sort()).toEqual(
      [
        'from',
        'id',
        'labelPercentage',
        'minHeight',
        'minWidth',
        'points',
        'sourceArrowhead',
        'targetArrowhead',
        'to',
      ].sort()
    );
    const plain = e as unknown as Record<string, unknown>;
    expect([plain.labelPercentage, plain.minWidth, plain.minHeight, plain.points]).toEqual([
      0,
      0,
      0,
      [],
    ]);
    const edge = connect(g, byId.get(e.from) as Node, byId.get(e.to) as Node);
    edge.id = entityId(e.id);
    edge.sourceArrowhead = e.sourceArrowhead;
    edge.targetArrowhead = e.targetArrowhead;
  }
  return g;
}

function assignAll(g: Graph): void {
  assign(ctx(), g, undefined, candidates(g));
}

/** Go's `newHierarchyRecomputeGraph`. */
function newHierarchyRecomputeGraph(): { g: Graph; nodes: Node[] } {
  const g = newGraph();
  const nodes: Node[] = [];
  for (let index = 0; index < 6; index++) {
    const node = newNode(entityId(index + 1), 10, 10);
    nodes.push(node);
    addNewNodeToContainer(g, undefined, node);
  }
  for (const [a, b] of [
    [0, 2],
    [0, 3],
    [1, 3],
    [2, 4],
    [3, 5],
  ] as const) {
    connect(g, nodes[a] as Node, nodes[b] as Node).targetArrowhead = TRIANGLE_ARROWHEAD;
  }
  return { g, nodes };
}

describe('hierarchy discovery correctness (discovery_correctness_test.go)', () => {
  it('TestAssignNodeHierarchyRecomputesDerivedMembership', () => {
    const { g, nodes } = newHierarchyRecomputeGraph();
    assignAll(g);
    const first = (nodes[0] as Node).hierarchy;
    expect(first).toBeDefined();
    for (const node of nodes) expect(node.hierarchy).toBe(first);
    // The map-only stale membership PreprocessHierarchies used to leave for isolated descendants.
    (nodes[nodes.length - 1] as Node).hierarchy = undefined;
    assignAll(g);
    const second = (nodes[0] as Node).hierarchy;
    expect(second).toBeDefined();
    expect(second).not.toBe(first);
    expect(first?.levels.size).toBe(0);
    for (const edge of g.edges) edge.targetArrowhead = NO_ARROWHEAD;
    assignAll(g);
    for (const node of nodes) expect(node.hierarchy).toBeUndefined();
    expect(second?.levels.size).toBe(0);
  });

  it('TestAssignNodeHierarchyRecomputesContainerMembership', () => {
    const g = simpleContainerHierarchy();
    addSequences(g, new GoRand(1));
    computeOffsets(g);
    initialize(g);
    computeNodeSpacing(g);
    treesPreprocess(g);
    assignAll(g);
    const first = new Map<Node, unknown>();
    for (const node of g.nodes) {
      if (node.isContainer && node.hierarchy !== undefined) first.set(node, node.hierarchy);
    }
    expect(first.size).toBeGreaterThan(0);
    assignAll(g);
    for (const [node, previous] of first) {
      expect(node.hierarchy).toBeDefined();
      expect(node.hierarchy).not.toBe(previous);
    }
  });

  it('TestAssignNodeHierarchyCreatesDistinctHierarchiesForDisconnectedComponents', () => {
    const g = newGraph();
    // Forced, so that only component ownership is under test.
    g.isRootHierarchy = true;
    const addComponent = (base: number): Node[] => {
      const nodes = [0, 1, 2].map((i) => newNode(entityId(base + i), 10, 10));
      for (const node of nodes) addNewNodeToContainer(g, undefined, node);
      for (let index = 1; index < nodes.length; index++) {
        connect(g, nodes[index - 1] as Node, nodes[index] as Node).targetArrowhead =
          TRIANGLE_ARROWHEAD;
      }
      return nodes;
    };
    const first = addComponent(1);
    const second = addComponent(10);
    assignAll(g);
    const assertComponent = (nodes: Node[]) => {
      const hierarchy = (nodes[0] as Node).hierarchy;
      expect(hierarchy).toBeDefined();
      for (const node of nodes) {
        expect(node.hierarchy).toBe(hierarchy);
        expect(hierarchy?.levels.has(node)).toBe(true);
      }
      expect(hierarchy?.levels.size).toBe(nodes.length);
      return hierarchy;
    };
    expect(assertComponent(first)).not.toBe(assertComponent(second));
  });

  it('TestAssignNodeHierarchyClearsMembershipOfExtractedTreeNodes', () => {
    const { g, nodes } = newHierarchyRecomputeGraph();
    assignAll(g);
    const prior = (nodes[0] as Node).hierarchy;
    expect(prior, 'fixture did not create a hierarchy').toBeDefined();

    treesPreprocess(g);
    const active = new Set(g.nodes);
    const extracted = nodes.filter((node) => !active.has(node));
    expect(extracted.length, 'fixture did not extract any tree nodes').toBeGreaterThan(0);

    assignAll(g);
    expect(prior?.levels.size).toBe(0);
    for (const node of extracted) expect(node.hierarchy).toBeUndefined();
  });

  it('TestAssignNodeHierarchyDoesNotClearExternalNearMembership', () => {
    const g = newGraph();
    const local = newNode(1, 10, 10);
    addNewNodeToContainer(g, undefined, local);
    const externalOwner = newGraph();
    const external = newNode(2, 10, 10);
    addNewNodeToContainer(externalOwner, undefined, external);
    const externalHierarchy = newHierarchyWithLevels(
      new Map([
        [local, 0],
        [external, 0],
      ])
    );
    local.hierarchy = externalHierarchy;
    external.hierarchy = externalHierarchy;
    local.nears.add(external);
    assignAll(g);
    expect(external.hierarchy).toBe(externalHierarchy);
    expect(local.hierarchy).toBeUndefined();
    expect(externalHierarchy.levels.has(local)).toBe(false);
    expect(externalHierarchy.levels.get(external)).toBe(0);
  });

  it('TestAssignNodeHierarchyRestoresExternalEdgeOwner', () => {
    const graph = newGraph();
    graph.isRootHierarchy = true;
    const local = newNode(1, 10, 10);
    addNewNodeToContainer(graph, undefined, local);
    const externalOwner = newGraph();
    const external = newNode(2, 10, 10);
    addNewNodeToContainer(externalOwner, undefined, external);
    connect(graph, local, external);
    assignAll(graph);
    expect(local.graph).toBe(graph);
    expect(external.graph).toBe(externalOwner);
  });

  it('TestMakeSimpleDAGPreservesSourcesAndSinks', () => {
    const g = newGraph();
    const [a, b, c] = [1, 2, 3].map((id) => addNode(g, newNode(id, 10, 10))) as [Node, Node, Node];
    for (const [from, to] of [
      [a, b],
      [b, c],
    ] as const) {
      connect(g, from, to).targetArrowhead = TRIANGLE_ARROWHEAD;
    }
    for (let i = 0; i < 2; i++) {
      const dag = makeSimpleDAG(g);
      let sources = 0;
      let sinks = 0;
      for (const node of dag.nodes) {
        if (isSource(node)) sources++;
        else if (isSink(node)) sinks++;
      }
      expect([sources, sinks]).toEqual([1, 1]);
    }
  });

  it('TestHierarchyRespectsSourceArrowDirection', () => {
    const g = newGraph();
    const a = addNode(g, newNode(1, 10, 10));
    const b = addNode(g, newNode(2, 10, 10));
    // Declared a <- b: the semantic direction is b to a.
    const edge = connect(g, a, b);
    edge.sourceArrowhead = TRIANGLE_ARROWHEAD;
    edge.targetArrowhead = NO_ARROWHEAD;
    const hierarchy = newHierarchyWithLevels(
      new Map([
        [b, 0],
        [a, 1],
      ])
    );
    expect(countEdgeDirection(hierarchy, g)).toEqual({ forward: 1, backOrNeutral: 0 });
    const dag = makeSimpleDAG(g);
    expect(dag.edges.length).toBe(1);
    expect(dag.edges[0]?.from.id).toBe(b.id);
    expect(dag.edges[0]?.to.id).toBe(a.id);
  });
});
