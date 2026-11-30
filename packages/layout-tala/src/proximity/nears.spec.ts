// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/proximity), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/proximity (d2 411e9ce52): nears_test.go and
// proximity_test.go (`TestAssignNearsGroupsSiblingsWithCommonUncle`).
//
// Not ported: `TestAssignNearsCancellationDoesNotChangeNears` and
// `TestAssignNearsCancellationAfterCommitRestoresExactMaps` test context cancellation, which
// the port does not have (README, "Context").
import { describe, expect, it } from 'vitest';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import {
  addNewNodeToContainer,
  addNodeToContainer,
  addNodeUnchecked,
  connect,
  newGraph,
} from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { WorkLimitError } from '../limits/work.ts';
import { assignNears, assignNearsWithWorkLimit } from './nears.ts';

const ctx = () => newRunContext('AssignNears test');

/** Go's `&layoutgraph.EdgeAbduction{...}` literal: fields left out are nil. */
function abduction(fields: Partial<EdgeAbduction>): EdgeAbduction {
  return {
    edge: undefined as unknown as Edge,
    originallyFrom: undefined,
    originallyTo: undefined,
    currentFrom: undefined,
    currentTo: undefined,
    ...fields,
  };
}

/** Adds `nodes` unchecked, then places each `[container, child]` pair. */
function build(nodes: Node[], placements: [Node | undefined, Node][]): Graph {
  const graph = newGraph();
  for (const node of nodes) addNodeUnchecked(graph, node);
  for (const [container, child] of placements) addNodeToContainer(graph, container, child);
  return graph;
}

/** Go's `nearAssignmentFixture`. */
function nearAssignmentFixture() {
  const first = newNode(1, 10, 10);
  const second = newNode(2, 10, 10);
  const external = newNode(3, 10, 10);
  const root = newNode(4, 100, 100);
  const graph = build(
    [first, second, external, root],
    [
      [undefined, root],
      [undefined, external],
      [root, first],
      [root, second],
    ]
  );
  connect(graph, first, external);
  connect(graph, second, external);
  const abductions = [
    abduction({ originallyFrom: first, currentTo: external }),
    abduction({ originallyFrom: second, currentTo: external }),
  ];
  return { graph, root, first, second, external, abductions };
}

describe('assignNears', () => {
  it('groups siblings with a common uncle (TestAssignNearsGroupsSiblingsWithCommonUncle)', () => {
    const graph = newGraph();
    const root = newNode(1, 100, 100);
    const first = newNode(2, 10, 10);
    const second = newNode(3, 10, 10);
    const uncle = newNode(4, 10, 10);
    addNewNodeToContainer(graph, undefined, root);
    addNewNodeToContainer(graph, root, first);
    addNewNodeToContainer(graph, root, second);
    addNewNodeToContainer(graph, undefined, uncle);
    assignNears(ctx(), graph, root, [
      abduction({ originallyFrom: first, currentFrom: root, currentTo: uncle }),
      abduction({ originallyFrom: second, currentFrom: root, currentTo: uncle }),
    ]);
    expect(first.nears.has(second)).toBe(true);
    expect(second.nears.has(first)).toBe(true);
  });

  it('groups siblings connected to the same uncle (TestAssignNearsGroupsSiblingsConnectedToSameUncle)', () => {
    const first = newNode(0, 10, 10);
    const second = newNode(1, 10, 10);
    const external = newNode(2, 10, 10);
    const root = newNode(3, 1000, 1000);
    const graph = build(
      [first, second, external, root],
      [
        [undefined, root],
        [undefined, external],
        [root, first],
        [root, second],
      ]
    );
    connect(graph, first, external);
    connect(graph, second, external);
    assignNears(ctx(), graph, root, [
      abduction({ originallyFrom: first, currentTo: external }),
      abduction({ originallyFrom: second, currentTo: external }),
    ]);
    expect(first.nears.has(second)).toBe(true);
    expect(second.nears.has(first)).toBe(true);
    expect(external.nears.size).toBe(0);
  });

  it('uses direct children for nested connections (TestAssignNearsUsesDirectChildrenForNestedConnections)', () => {
    const first = newNode(0, 10, 10);
    const nestedFirst = newNode(1, 10, 10);
    const nestedSecond = newNode(2, 10, 10);
    const nestedContainer = newNode(3, 10, 10);
    const root = newNode(4, 10, 10);
    const external = newNode(5, 10, 10);
    const graph = build(
      [first, nestedFirst, nestedSecond, nestedContainer, root, external],
      [
        [undefined, root],
        [undefined, external],
        [root, first],
        [root, nestedContainer],
        [nestedContainer, nestedFirst],
        [nestedContainer, nestedSecond],
      ]
    );
    connect(graph, first, external);
    connect(graph, nestedFirst, external);
    connect(graph, nestedSecond, external);
    assignNears(ctx(), graph, root, [
      abduction({ originallyFrom: first, currentTo: external }),
      abduction({ originallyFrom: nestedFirst, currentTo: external }),
      abduction({ originallyFrom: nestedSecond, currentTo: external }),
    ]);
    expect(first.nears.has(nestedContainer)).toBe(true);
    expect(nestedContainer.nears.has(first)).toBe(true);
    expect(external.nears.size).toBe(0);
  });

  it('skips hierarchy members (TestAssignNearsSkipsHierarchyMembers)', () => {
    const { graph, root, first, second, abductions } = nearAssignmentFixture();
    first.hierarchy = newHierarchy();
    second.hierarchy = first.hierarchy;
    assignNears(ctx(), graph, root, abductions);
    expect(first.nears.size).toBe(0);
    expect(second.nears.size).toBe(0);
  });

  it('keeps direct children near while skipping nested hierarchy members (TestAssignNearsKeepsDirectChildrenNearWhileSkippingNestedHierarchyMembers)', () => {
    const directChild = newNode(0, 10, 10);
    const firstMember = newNode(1, 10, 10);
    const secondMember = newNode(2, 10, 10);
    const nestedContainer = newNode(3, 10, 10);
    const root = newNode(4, 10, 10);
    const external = newNode(5, 10, 10);
    const graph = build(
      [directChild, firstMember, secondMember, nestedContainer, root, external],
      [
        [undefined, root],
        [undefined, external],
        [root, directChild],
        [root, nestedContainer],
        [nestedContainer, firstMember],
        [nestedContainer, secondMember],
      ]
    );
    connect(graph, directChild, external);
    connect(graph, firstMember, external);
    connect(graph, secondMember, external);
    const hierarchy = newHierarchy();
    hierarchy.levels = new Map([
      [firstMember, 0],
      [secondMember, 1],
    ]);
    firstMember.hierarchy = hierarchy;
    secondMember.hierarchy = hierarchy;
    assignNears(ctx(), graph, root, [
      abduction({ originallyFrom: directChild, currentTo: external }),
      abduction({ originallyFrom: firstMember, currentTo: external }),
      abduction({ originallyFrom: secondMember, currentTo: external }),
    ]);
    expect(directChild.nears.has(nestedContainer)).toBe(true);
    expect(nestedContainer.nears.has(directChild)).toBe(true);
    expect(firstMember.nears.has(secondMember)).toBe(false);
    expect(secondMember.nears.has(firstMember)).toBe(false);
  });

  it('leaves the live sets unchanged on a work-limit error (TestAssignNearsWorkLimitLeavesLiveMapsUnchanged)', () => {
    const { graph, root, first, second, abductions } = nearAssignmentFixture();
    expect(() => assignNearsWithWorkLimit(ctx(), graph, root, abductions, 1)).toThrow(
      WorkLimitError
    );
    expect(() => assignNearsWithWorkLimit(ctx(), graph, root, abductions, 1)).toThrow(
      'work exceeds limit'
    );
    expect(first.nears.size).toBe(0);
    expect(second.nears.size).toBe(0);
  });

  it('uses the first child owning either endpoint (TestAssignNearsUsesFirstChildOwningEitherEndpoint)', () => {
    const { graph, root, first, second, external, abductions } = nearAssignmentFixture();
    const another = newNode(5, 10, 10);
    addNewNodeToContainer(graph, undefined, another);
    // The target belongs to the first declared child. Choosing the source here would put
    // second in another group and lose this near pair.
    abductions[0] = abduction({
      originallyFrom: second,
      originallyTo: first,
      currentFrom: external,
      currentTo: another,
    });
    for (let i = 0; i < 256; i++) addNewNodeToContainer(graph, root, newNode(6 + i, 10, 10));
    assignNearsWithWorkLimit(ctx(), graph, root, abductions, 100);
    expect(first.nears.has(second)).toBe(true);
  });

  it('checks direct endpoints without ancestry walks (TestAssignNearsChecksDirectEndpointsWithoutAncestryWalks)', () => {
    const { graph, root, first, second, abductions } = nearAssignmentFixture();
    // Put both owners at the far end of a wide panel, with many unrelated siblings to check
    // for each record.
    for (let i = 0; i < 128; i++) addNewNodeToContainer(graph, root, newNode(5 + i, 10, 10));
    const children = graph.containers.get(root) as Node[];
    [children[0], children[128]] = [children[128] as Node, children[0] as Node];
    [children[1], children[129]] = [children[129] as Node, children[1] as Node];
    assignNearsWithWorkLimit(ctx(), graph, root, abductions, 300);
    expect(first.nears.has(second)).toBe(true);
  });
});
