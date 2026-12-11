// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/flow_rules_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/flow_rules_test.go (d2 411e9ce52).
// TestBuildFlowRulesCancellation cancels the context and has no counterpart: the port has no
// context.

import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { addNodeToContainer } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { entityId } from '../layoutgraph/id.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isValid } from './discovery-checks.ts';
import { build } from './discovery.ts';
import type { HierarchyDiscovery } from './discovery.ts';
import { candidates } from './eligibility.ts';
import {
  appendPairs,
  flowRuleGraph,
  reverseAuthoredEndpoints,
  setContainerChildrenForTest,
} from './testing/discovery-graphs.ts';

type Pairs = (readonly [number, number])[];

const newDiscovery = (): HierarchyDiscovery => ({
  skipDirectedSplitJoins: false,
  usedDirectedSplitJoin: false,
});

function accepted(g: Graph, force: boolean): boolean {
  return build(newDiscovery(), g, force, candidates(g), undefined) !== undefined;
}

const workflow: Pairs = [
  [0, 1],
  [1, 2],
  [2, 3],
  [2, 4],
  [3, 5],
  [4, 5],
  [5, 6],
  [6, 7],
  [1, 7],
  [3, 7],
  [4, 7],
];
const chain: Pairs = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 6],
  [6, 7],
];

interface FlowRule {
  name: string;
  nodes: number;
  edges: Pairs;
  mutate?: (g: Graph) => void;
  force?: boolean;
  want: boolean;
}

const flowRules: FlowRule[] = [
  { name: 'branched_workflow', nodes: 8, edges: workflow, want: true },
  {
    name: 'left_arrow_workflow',
    nodes: 8,
    edges: workflow,
    mutate: reverseAuthoredEndpoints,
    want: true,
  },
  { name: 'multiple_entry_workflow', nodes: 9, edges: appendPairs(workflow, [8, 2]), want: false },
  { name: 'multiple_exit_workflow', nodes: 9, edges: appendPairs(workflow, [5, 8]), want: false },
  { name: 'feedback_workflow', nodes: 8, edges: appendPairs(workflow, [4, 2]), want: false },
  { name: 'plain_chain', nodes: 8, edges: chain, want: false },
  {
    name: 'chain_with_parallel_arrows_and_loops',
    nodes: 8,
    edges: appendPairs(chain, [2, 3], [0, 0], [7, 7]),
    want: false,
  },
  { name: 'forced_chain', nodes: 8, edges: chain, force: true, want: true },
  {
    name: 'fanin',
    nodes: 3,
    edges: [
      [0, 2],
      [1, 2],
    ],
    want: false,
  },
  {
    name: 'fanout',
    nodes: 3,
    edges: [
      [0, 1],
      [0, 2],
    ],
    want: false,
  },
  {
    name: 'left_arrow_fanin',
    nodes: 3,
    edges: [
      [0, 2],
      [1, 2],
    ],
    mutate: reverseAuthoredEndpoints,
    want: false,
  },
  {
    name: 'fan_with_parallel_arrows_and_loops',
    nodes: 3,
    edges: [
      [0, 2],
      [1, 2],
      [0, 2],
      [0, 0],
      [2, 2],
    ],
    want: false,
  },
  {
    name: 'pair_with_parallel_arrows',
    nodes: 2,
    edges: [
      [0, 1],
      [0, 1],
      [0, 1],
    ],
    want: false,
  },
  {
    name: 'two_by_two_is_not_a_fan',
    nodes: 4,
    edges: [
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
    ],
    want: false,
  },
  {
    name: 'undirected_fan',
    nodes: 3,
    edges: [
      [0, 2],
      [1, 2],
    ],
    mutate: (g) => {
      (g.edges[0] as Graph['edges'][number]).targetArrowhead = NO_ARROWHEAD;
    },
    want: false,
  },
  {
    name: 'bidirectional_fan',
    nodes: 3,
    edges: [
      [0, 2],
      [1, 2],
    ],
    mutate: (g) => {
      (g.edges[0] as Graph['edges'][number]).sourceArrowhead = TRIANGLE_ARROWHEAD;
    },
    want: false,
  },
  {
    name: 'one_many_one_retained',
    nodes: 4,
    edges: [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3],
    ],
    want: false,
  },
  {
    name: 'wide_fan_retained',
    nodes: 10,
    edges: [
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
      [0, 5],
      [0, 6],
      [0, 7],
      [0, 8],
      [0, 9],
    ],
    want: false,
  },
  {
    name: 'dense_fan_retained',
    nodes: 3,
    edges: [
      [0, 2],
      [0, 2],
      [0, 2],
      [1, 2],
      [1, 2],
    ],
    want: false,
  },
];

interface WorkflowBound {
  name: string;
  nodes: number;
  descendants?: number;
  parallel?: number;
  loops?: number;
  want: boolean;
}

const workflowBounds: WorkflowBound[] = [
  { name: '128_nodes', nodes: 128, want: true },
  { name: '129_nodes', nodes: 129, want: false },
  { name: '128_with_descendants', nodes: 126, descendants: 2, want: true },
  { name: '129_with_descendants', nodes: 127, descendants: 2, want: false },
  { name: '256_structural_edges', nodes: 128, parallel: 128, want: true },
  { name: '257_structural_edges', nodes: 128, parallel: 129, want: false },
  {
    name: 'loops_do_not_use_structural_edge_limit',
    nodes: 128,
    parallel: 128,
    loops: 3,
    want: true,
  },
];

/** A diamond then a chain: one source, one sink and one parallel rank at any length. */
function boundGraph(tt: WorkflowBound): Graph {
  const edges: Pairs = [
    [0, 1],
    [0, 2],
    [1, 3],
    [2, 3],
  ];
  for (let i = 3; i < tt.nodes - 1; i++) edges.push([i, i + 1]);
  const original = [...edges];
  for (let i = 0; i < (tt.parallel ?? 0); i++)
    edges.push(original[i % original.length] as [number, number]);
  for (let i = 0; i < (tt.loops ?? 0); i++) edges.push([0, 0]);
  const g = flowRuleGraph(tt.nodes, edges);
  const descendants = tt.descendants ?? 0;
  if (descendants !== 0) {
    const children: Node[] = [];
    for (let i = 0; i < descendants; i++) {
      children.push(newNode(entityId(tt.nodes + edges.length + i + 1), 30, 30));
    }
    setContainerChildrenForTest(g, g.nodes[3], children);
  }
  return g;
}

describe('hierarchy flow rules (flow_rules_test.go)', () => {
  it('TestBuildFlowRules', () => {
    for (const tt of flowRules) {
      const g = flowRuleGraph(tt.nodes, tt.edges);
      tt.mutate?.(g);
      expect(accepted(g, tt.force === true), tt.name).toBe(tt.want);
    }
  });

  it('TestAutomaticWorkflowBounds', () => {
    for (const tt of workflowBounds) {
      const g = boundGraph(tt);
      const h = newHierarchy();
      g.nodes.forEach((n, i) => {
        h.levels.set(n, i === 1 ? 1 : Math.max(0, i - 1));
      });
      h.levelCount = tt.nodes - 1;
      expect(isValid(newDiscovery(), h, g, undefined, 1, 1), tt.name).toBe(tt.want);
    }
  });

  it('TestAutomaticWorkflowBoundsPreserveOrdinaryHierarchy', () => {
    const levels = 12;
    const columns = 12;
    const edges: Pairs = [];
    for (let level = 0; level < levels - 1; level++) {
      for (let column = 0; column < columns; column++) {
        edges.push([level * columns + column, (level + 1) * columns + column]);
      }
    }
    for (let column = 0; column < columns - 1; column++) edges.push([column, column + 1]);
    const g = flowRuleGraph(levels * columns, edges);
    const h = newHierarchy();
    g.nodes.forEach((n, i) => {
      h.levels.set(n, Math.trunc(i / columns));
    });
    h.levelCount = levels;
    expect(isValid(newDiscovery(), h, g, undefined, 1, columns)).toBe(true);
  });

  it('TestBuildAutomaticWorkflowMinimumExtent', () => {
    // 80 ranks of 300 plus 79 gaps of at least 90 make 31,110: past the 30,000 limit.
    const edges: Pairs = [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3],
    ];
    for (let i = 3; i < 80; i++) edges.push([i, i + 1]);
    const tests = [
      {
        name: 'tall_vertical',
        direction: Orientation.Bottom,
        width: 80,
        height: 300,
        force: false,
        want: false,
      },
      {
        name: 'wide_horizontal',
        direction: Orientation.Right,
        width: 300,
        height: 80,
        force: false,
        want: false,
      },
      {
        name: 'short_wide_vertical',
        direction: Orientation.Bottom,
        width: 300,
        height: 80,
        force: false,
        want: true,
      },
      {
        name: 'narrow_tall_horizontal',
        direction: Orientation.Right,
        width: 80,
        height: 300,
        force: false,
        want: true,
      },
      {
        name: 'authored_hierarchy_retains_control',
        direction: Orientation.Bottom,
        width: 80,
        height: 300,
        force: true,
        want: true,
      },
    ];
    for (const tt of tests) {
      const g = flowRuleGraph(81, edges);
      g.directions.set(undefined, tt.direction);
      for (const n of g.nodes) {
        n.width = tt.width;
        n.height = tt.height;
      }
      expect(accepted(g, tt.force), tt.name).toBe(tt.want);
    }
  });

  it('TestAutomaticSplitJoinWithDirection', () => {
    const edges: Pairs = [
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
      [1, 5],
      [2, 5],
      [3, 5],
      [4, 5],
    ];
    const group = newNode(20, 50, 50);
    const cases: [string, Node | undefined, Node | undefined, number, boolean][] = [
      ['root direction', undefined, undefined, 60, true],
      ['inner direction', group, group, 60, true],
      ['outer direction only', group, undefined, 60, false],
      ['rank exceeds maximum height', undefined, undefined, 8000, false],
    ];
    for (const [name, owner, directionScope, height, want] of cases) {
      const g = flowRuleGraph(6, edges);
      for (const node of g.nodes) {
        node.height = height;
        addNodeToContainer(g, owner, node);
      }
      g.directions.set(directionScope, Orientation.Left);
      expect(accepted(g, false), name).toBe(want);
    }
  });
});
