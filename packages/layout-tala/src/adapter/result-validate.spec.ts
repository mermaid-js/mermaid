// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/result_test.go), Copyright 2022 Terrastruct Inc.

// #1479: the checks on the laid-out graph of one seed (result_validate.go), ported from d2
// d2layouts/d2talalayout/result_test.go (d2 411e9ce52).
//
// Go's tests reach these checks through `evaluateSeedResult` on a graph that `newSeedInput`
// translated from a `d2graph` and `runSeed` laid out. Here `completedPair` builds the same two
// nodes and one edge as `layoutgraph` records, already laid out, and each case calls the
// check that Go's wanted message comes from:
// - `TestEvaluateSeedRejectsInvalidCompletedGraphs`: `validateCompletedGraph`. Go's "foreign
//   endpoint" sets `From` to nil; an end is never unset here, so the case uses a node that is
//   not in the graph.
// - `TestEvaluateSeedRejectsChangedTopology`: `validateLayoutResultTopology`.
// - `TestEvaluateSeedRejectsChangedImmutableGeometryMetadata`: `validateLayoutResultMetadata`.
//   Go walks `EdgeStyle` by reflection; the spec walks `EDGE_STYLE_KEYS`.
// - `TestEvaluateSeedAllowsLayoutOwnedLabelAndIconPositions`: the spec sets the positions a
//   layout would choose, where Go runs the layout.
// `TestValidateLayoutResultMetadataDoesNotValidateOutputConstraints` and
// `TestValidateLayoutResultTopologyAllowsOnlyConsumedSequenceEdges` are ported as they are.
//
// Not ported:
// - `TestEvaluateSeedCancellationPrecedesValidation` and
//   `TestSeedMetadataValidationRejectsCanceledContext`: the port has no cancellation.
// - `TestEvaluateSeedAcceptsUnmodifiedEngineConstraintOutputs`: needs `runSeed`, a layout run.
// - `TestScoreCompare`, `TestEvaluateSeedRejectsDerivedEvaluationWork`,
//   `TestSeedResultLifecycle`, `TestApplySeedResultCancellationLeavesD2GraphUnchanged`,
//   `TestCloneSeedInputIsIndependent`, `TestRunSeedLeavesInputUnchanged`: they test the score,
//   the evaluation work limit and the seed lifecycle of result.go, which need `d2graph` or a
//   layout run, and none of the functions of result_validate.go.
//
// The last block checks the full message texts, which Go's tests match by substring only.

import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { GoRand } from '../go-rand/index.ts';
import { cleanup } from '../grouping/lifecycle.ts';
import { addSequences } from '../grouping/sequences.ts';
import { positionFromString } from '../label/position.ts';
import { clone } from '../layoutgraph/clone.ts';
import { EDGE_STYLE_KEYS, TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import { disconnect } from '../layoutgraph/node-sequences.ts';
import { newNode, setNodeNumColumns, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { ResultValidationError } from './result-validate-errors.ts';
import {
  validateCompletedGraph,
  validateLayoutResultMetadata,
  validateLayoutResultTopology,
  validateResultCoordinate,
  validateResultDimension,
  validateTopology,
} from './result-validate.ts';

const FONT_SIZE_M = 16;
const FONT_SIZE_L = 20;

/** What Go's `newD2TransactionGraph(false)` is after translation: one edge from a to b, laid out. */
function laidOutGraph(): Graph {
  const graph = newGraph();
  const a = newNode(1, 100, 60);
  const b = newNode(2, 100, 60);
  a.topLeft = newPoint(10, 20);
  b.topLeft = newPoint(250, 20);
  for (const node of [a, b]) {
    node.fontSize = FONT_SIZE_M;
    addNewNodeToContainer(graph, undefined, node);
  }
  const edge = connect(graph, a, b);
  edge.id = 1;
  edge.targetArrowhead = TRIANGLE_ARROWHEAD;
  edge.points = [newPoint(110, 50), newPoint(250, 50)];
  edge.labelPercentage = 0.5;
  return graph;
}

const node0 = (graph: Graph): Node => graph.nodes[0] as Node;
const node1 = (graph: Graph): Node => graph.nodes[1] as Node;
const edge0 = (graph: Graph): Edge => graph.edges[0] as Edge;

describe('validateCompletedGraph (TestEvaluateSeedRejectsInvalidCompletedGraphs)', () => {
  const completed = laidOutGraph();

  it('accepts the laid-out graph', () => {
    expect(() => validateCompletedGraph(clone(completed))).not.toThrow();
  });

  const cases: [string, (graph: Graph) => void, string][] = [
    [
      'non-finite node position',
      (graph) => {
        (node0(graph).topLeft as { x: number }).x = Number.NaN;
      },
      'node x',
    ],
    [
      'non-positive node dimension',
      (graph) => {
        node0(graph).width = 0;
      },
      'node width',
    ],
    [
      'incomplete edge route',
      (graph) => {
        edge0(graph).points = [];
      },
      'incomplete route',
    ],
    [
      'non-finite route point',
      (graph) => {
        (edge0(graph).points[0] as { y: number }).y = Infinity;
      },
      'route y',
    ],
    [
      'invalid label percentage',
      (graph) => {
        edge0(graph).labelPercentage = Number.NaN;
      },
      'label percentage',
    ],
    [
      'foreign endpoint',
      (graph) => {
        edge0(graph).from = newNode(1, 100, 60);
      },
      'source outside',
    ],
    [
      'duplicate node ID',
      (graph) => {
        node1(graph).id = node0(graph).id;
      },
      'node ID',
    ],
  ];
  it.each(cases)('rejects a %s', (_name, mutate, want) => {
    const attempt = clone(completed);
    mutate(attempt);
    expect(() => validateCompletedGraph(attempt)).toThrow(ResultValidationError);
    expect(() => validateCompletedGraph(attempt)).toThrow(want);
  });
});

describe('validateLayoutResultTopology (TestEvaluateSeedRejectsChangedTopology)', () => {
  it('rejects an edge whose ends changed', () => {
    const input = laidOutGraph();
    const completed = clone(input);
    edge0(completed).from = edge0(completed).to;
    expect(() => validateLayoutResultTopology(input, completed)).toThrow(
      'edge 1 endpoints changed from 1->2 to 2->2'
    );
  });
});

/** The input of `TestEvaluateSeedRejectsChangedImmutableGeometryMetadata`. */
function metadataInput(): Graph {
  const input = laidOutGraph();
  input.isRootHierarchy = true;
  input.directions.set(undefined, Orientation.Right);
  for (const node of input.nodes) {
    setShape(node, 'Table');
    setNodeNumColumns(node, 2);
    node.label = {
      text: 'node',
      position: positionFromString('INSIDE_TOP_LEFT'),
      width: 30,
      height: 12,
      positionFixed: false,
    };
    node.icon = { position: positionFromString('OUTSIDE_TOP_LEFT'), positionFixed: false };
  }
  const first = node0(input);
  first.fixedTopLeft = newPoint(40, -20);
  first.desiredWidth = 140;
  first.desiredHeight = 90;
  first.width = first.desiredWidth;
  first.height = first.desiredHeight;
  first.forceHierarchy = true;
  const edge = edge0(input);
  const label = (text: string, width: number) => ({
    text,
    position: 0,
    width,
    height: 10,
    positionFixed: false,
  });
  edge.label = label('edge', 28);
  edge.sourceArrowhead = 'diamond';
  edge.sourceArrowheadLabel = label('source', 20);
  edge.targetArrowheadLabel = label('target', 20);
  edge.minWidth = 64;
  edge.minHeight = 32;
  edge.fromTableColumnIndex = 0;
  edge.toTableColumnIndex = 1;
  for (const key of EDGE_STYLE_KEYS) edge.style[key] = '0';
  return input;
}

describe('validateLayoutResultMetadata (TestEvaluateSeedRejectsChangedImmutableGeometryMetadata)', () => {
  const input = metadataInput();
  const completed = clone(input);

  it('accepts the uncorrupted result', () => {
    expect(() => validateCompletedGraph(completed)).not.toThrow();
    expect(() => validateLayoutResultMetadata(input, completed, undefined)).not.toThrow();
  });

  const label = (node: Node) => node.label as NonNullable<Node['label']>;
  const icon = (node: Node) => node.icon as NonNullable<Node['icon']>;
  const edgeLabel = (edge: Edge) => edge.label as NonNullable<Edge['label']>;
  const cases: [string, (graph: Graph) => void, string][] = [
    [
      'root hierarchy',
      (g) => {
        g.isRootHierarchy = false;
      },
      'root hierarchy metadata',
    ],
    [
      'graph direction',
      (g) => {
        g.directions.set(undefined, Orientation.Left);
      },
      'graph direction metadata',
    ],
    ['node shape', (g) => setShape(node0(g), 'Circle'), 'shape changed'],
    [
      'node container',
      (g) => {
        node0(g).container = node1(g);
      },
      'container ownership changed',
    ],
    ['node table columns', (g) => setNodeNumColumns(node0(g), 3), 'table column count'],
    [
      'node 3D outline',
      (g) => {
        node0(g).is3D = true;
      },
      '3D outline',
    ],
    [
      'node multiple outline',
      (g) => {
        node0(g).isMultiple = true;
      },
      'multiple outline',
    ],
    [
      'node visibility',
      (g) => {
        node0(g).isInvisible = true;
      },
      'visibility metadata',
    ],
    [
      'node fixed position metadata',
      (g) => {
        (node0(g).fixedTopLeft as { x: number }).x++;
      },
      'fixed position metadata',
    ],
    [
      'node desired width metadata',
      (g) => {
        node0(g).desiredWidth = (node0(g).desiredWidth as number) + 1;
      },
      'desired-size metadata',
    ],
    [
      'node desired height metadata',
      (g) => (node0(g).desiredHeight = undefined),
      'desired-size metadata',
    ],
    [
      'node forced hierarchy',
      (g) => {
        node0(g).forceHierarchy = false;
      },
      'forced-hierarchy metadata',
    ],
    [
      'node label text',
      (g) => {
        label(node0(g)).text = 'replacement';
      },
      'label identity',
    ],
    ['node label presence', (g) => (node0(g).label = undefined), 'label identity'],
    [
      'node fixed label position',
      (g) => {
        label(node0(g)).position = positionFromString('INSIDE_BOTTOM_RIGHT');
      },
      'fixed label position',
    ],
    ['node icon presence', (g) => (node0(g).icon = undefined), 'icon presence'],
    [
      'node fixed icon position',
      (g) => {
        icon(node0(g)).position = positionFromString('OUTSIDE_BOTTOM_RIGHT');
      },
      'fixed icon position',
    ],
    ['node font size presence', (g) => (node0(g).fontSize = undefined), 'font size is outside'],
    [
      'node font size domain',
      (g) => {
        node0(g).fontSize = 17;
      },
      'font size is outside',
    ],
    [
      'edge arrowhead',
      (g) => {
        edge0(g).sourceArrowhead = TRIANGLE_ARROWHEAD;
      },
      'arrowhead metadata',
    ],
    [
      'authored route direction',
      (g) => {
        edge0(g).reversedForLayout = !edge0(g).reversedForLayout;
      },
      'arrowhead metadata',
    ],
    [
      'source arrowhead label',
      (g) => {
        (edge0(g).sourceArrowheadLabel as { width: number }).width++;
      },
      'source arrowhead label',
    ],
    [
      'target arrowhead label',
      (g) => {
        (edge0(g).targetArrowheadLabel as { text: string }).text = 'replacement';
      },
      'target arrowhead label',
    ],
    [
      'edge minimum geometry',
      (g) => {
        edge0(g).minWidth++;
      },
      'minimum geometry',
    ],
    [
      'edge source table column',
      (g) => {
        edge0(g).fromTableColumnIndex = 1;
      },
      'table column attachment',
    ],
    [
      'edge target table column',
      (g) => (edge0(g).toTableColumnIndex = undefined),
      'table column attachment',
    ],
    [
      'edge visibility',
      (g) => {
        edge0(g).isInvisible = true;
      },
      'visibility metadata',
    ],
    [
      'edge style',
      (g) => {
        edge0(g).style.stroke = 'red';
      },
      'style metadata',
    ],
    [
      'edge label text',
      (g) => {
        edgeLabel(edge0(g)).text = 'replacement';
      },
      'label identity',
    ],
    [
      'edge label width',
      (g) => {
        edgeLabel(edge0(g)).width++;
      },
      'label identity or dimensions',
    ],
    [
      'edge label height',
      (g) => {
        edgeLabel(edge0(g)).height++;
      },
      'label identity or dimensions',
    ],
    ['edge label presence', (g) => (edge0(g).label = undefined), 'label identity'],
  ];
  it.each(cases)('rejects a changed %s', (_name, mutate, want) => {
    const attempt = clone(completed);
    mutate(attempt);
    expect(() => validateLayoutResultMetadata(input, attempt, undefined)).toThrow(
      ResultValidationError
    );
    expect(() => validateLayoutResultMetadata(input, attempt, undefined)).toThrow(want);
  });

  it.each(EDGE_STYLE_KEYS)('rejects a changed edge style field: %s', (key) => {
    const attempt = clone(completed);
    edge0(attempt).style[key] = 'corrupt';
    expect(() => validateLayoutResultMetadata(input, attempt, undefined)).toThrow('style metadata');
    Reflect.deleteProperty(edge0(attempt).style, key);
    expect(() => validateLayoutResultMetadata(input, attempt, undefined)).toThrow('style metadata');
  });

  it('accepts a font size of the output domain', () => {
    const attempt = clone(completed);
    node0(attempt).fontSize = FONT_SIZE_L;
    expect(() => validateLayoutResultMetadata(input, attempt, undefined)).not.toThrow();
  });
});

describe('validateLayoutResultMetadata', () => {
  it('does not validate output constraints (TestValidateLayoutResultMetadataDoesNotValidateOutputConstraints)', () => {
    const input = newGraph();
    const node = newNode(1, 140, 90);
    node.topLeft = newPoint(40, -20);
    node.fixedTopLeft = newPoint(40, -20);
    node.desiredWidth = 140;
    node.desiredHeight = 90;
    addNewNodeToContainer(input, undefined, node);

    const completed = clone(input);
    node0(completed).topLeft = newPoint(0, 0);
    node0(completed).width = 100;
    node0(completed).height = 80;

    // Result validation establishes that immutable input metadata survived the attempt.
    // Whether a layout honors those constraints is a separate validity policy.
    expect(() => validateLayoutResultMetadata(input, completed, undefined)).not.toThrow();
  });

  it('allows layout-owned label and icon positions (TestEvaluateSeedAllowsLayoutOwnedLabelAndIconPositions)', () => {
    const input = laidOutGraph();
    for (const node of input.nodes) {
      node.label = { text: 'node', position: 0, width: 30, height: 12, positionFixed: false };
      node.icon = { position: 0, positionFixed: false };
    }
    edge0(input).label = { text: 'edge', position: 0, width: 28, height: 10, positionFixed: false };
    const completed = clone(input);
    for (const node of completed.nodes) {
      (node.label as { position: number }).position = positionFromString('INSIDE_MIDDLE_CENTER');
      (node.icon as { position: number }).position = positionFromString('INSIDE_TOP_LEFT');
    }
    (edge0(completed).label as { position: number }).position =
      positionFromString('INSIDE_MIDDLE_CENTER');
    expect(() => validateCompletedGraph(completed)).not.toThrow();
    expect(() => validateLayoutResultMetadata(input, completed, undefined)).not.toThrow();
  });

  it('refuses two containers of one id with a direction', () => {
    const input = laidOutGraph();
    const completed = clone(input);
    completed.directions.set(node0(completed), Orientation.Right);
    completed.directions.set({ ...node0(completed) }, Orientation.Right);
    expect(() => validateLayoutResultMetadata(input, completed, undefined)).toThrow(
      'graph direction metadata repeats a canonical key'
    );
  });
});

describe('validateLayoutResultTopology (TestValidateLayoutResultTopologyAllowsOnlyConsumedSequenceEdges)', () => {
  const SEQUENCE_EDGE_ID = 10;
  const ORDINARY_EDGE_ID = 20;

  function sequenceInput(): Graph {
    const input = newGraph();
    const nodes = [newNode(1, 20, 10), newNode(2, 20, 10), newNode(3, 20, 10)];
    for (const [index, node] of nodes.entries()) {
      node.topLeft = newPoint(index * 40, 0);
      addNewNodeToContainer(input, undefined, node);
    }
    const [a, b, c] = nodes as [Node, Node, Node];
    setShape(a, 'Step');
    setShape(b, 'Step');
    connect(input, a, b).id = SEQUENCE_EDGE_ID;
    connect(input, b, c).id = ORDINARY_EDGE_ID;
    return input;
  }

  function findEdge(graph: Graph, id: EntityId): Edge {
    const edge = graph.edges.find((candidate) => candidate.id === id);
    if (edge === undefined) throw new Error(`edge ${id} not found`);
    return edge;
  }

  /** The input and its copy after `AddSequences` and `Cleanup`. */
  function fused(): { input: Graph; completed: Graph } {
    const input = sequenceInput();
    const completed = clone(input);
    addSequences(completed, new GoRand(1));
    cleanup(completed);
    return { input, completed };
  }

  it('a missing transition needs a matching fused row', () => {
    const input = sequenceInput();
    const attempt = clone(input);
    disconnect(attempt, findEdge(attempt, SEQUENCE_EDGE_ID));
    expect(() => validateLayoutResultTopology(input, attempt)).toThrow('missing edge');
  });

  it('allows the removal of a sequence-defining edge, and of no other', () => {
    const { input, completed } = fused();
    const sequenceEdges = validateLayoutResultTopology(input, completed);
    expect(sequenceEdges).toEqual(new Set([SEQUENCE_EDGE_ID]));
    expect(() => validateLayoutResultMetadata(input, completed, sequenceEdges)).not.toThrow();
    expect(() => validateTopology(input, completed, undefined)).toThrow('missing edge');
  });

  it('a routed transition remains explicit', () => {
    const { input, completed } = fused();
    const attempt = clone(completed);
    let members: Node[] = [];
    for (const sequence of attempt.sequences.values()) members = sequence.nodes;
    const e = connect(attempt, members[0] as Node, members[1] as Node);
    e.id = SEQUENCE_EDGE_ID;
    const missing = validateLayoutResultTopology(input, attempt);
    expect(missing.size).toBe(0);
    e.keepExplicit = !findEdge(input, SEQUENCE_EDGE_ID).keepExplicit;
    expect(() => validateLayoutResultMetadata(input, attempt, missing)).toThrow(
      'edge 10 explicit-connection metadata mismatch'
    );
  });

  it.each(['repeated member', 'foreign node with matching ID'])(
    'rejects an omitted transition that a %s does not represent',
    (replacement) => {
      const { input, completed } = fused();
      const attempt = clone(completed);
      for (const sequence of attempt.sequences.values()) {
        sequence.nodes[1] =
          replacement === 'repeated member'
            ? (sequence.nodes[0] as Node)
            : { ...(sequence.nodes[1] as Node) };
      }
      expect(() => validateLayoutResultTopology(input, attempt)).toThrow(/missing edge ID/);
    }
  );

  it('ordinary edge remains required', () => {
    const { input, completed } = fused();
    const attempt = clone(completed);
    disconnect(attempt, findEdge(attempt, ORDINARY_EDGE_ID));
    expect(() => validateLayoutResultTopology(input, attempt)).toThrow(
      'result is missing edge ID 20'
    );
  });

  it('unexpected edge remains forbidden', () => {
    const { input, completed } = fused();
    const attempt = clone(completed);
    connect(attempt, node0(attempt), attempt.nodes[2] as Node).id = 30;
    expect(() => validateLayoutResultTopology(input, attempt)).toThrow(
      'result contains unexpected edge ID 30'
    );
  });

  it('duplicate result edge IDs remain forbidden', () => {
    const { input, completed } = fused();
    const attempt = clone(completed);
    connect(attempt, node1(attempt), attempt.nodes[2] as Node).id = ORDINARY_EDGE_ID;
    expect(() => validateLayoutResultTopology(input, attempt)).toThrow(
      'result contains duplicate edge ID 20'
    );
  });
});

describe('the message texts', () => {
  it('writes a number as Go writes it with %v', () => {
    const message = (value: number): string => {
      try {
        validateResultCoordinate('node x', value);
      } catch (error) {
        return (error as Error).message;
      }
      return '';
    };
    expect(message(Number.NaN)).toBe('node x is outside the finite supported range: NaN');
    expect(message(Infinity)).toBe('node x is outside the finite supported range: +Inf');
    expect(message(-Infinity)).toBe('node x is outside the finite supported range: -Inf');
    expect(message(2e9)).toBe('node x is outside the finite supported range: 2e+09');
    expect(message(-3e9)).toBe('node x is outside the finite supported range: -3e+09');
    expect(message(1234567890.5)).toBe(
      'node x is outside the finite supported range: 1.2345678905e+09'
    );
    expect(message(1e100)).toBe('node x is outside the finite supported range: 1e+100');
    expect(message(1e9)).toBe('');
  });

  it('allows a zero dimension only where Go does', () => {
    expect(() => validateResultDimension('node width', 0, false)).toThrow(
      'node width is outside the supported range: 0'
    );
    expect(() => validateResultDimension('node label width', 0, true)).not.toThrow();
    expect(() => validateResultDimension('node label width', -1.5, true)).toThrow(
      'node label width is outside the supported range: -1.5'
    );
  });

  it('names the record a value belongs to', () => {
    const graph = laidOutGraph();
    node0(graph).width = 0;
    expect(() => validateCompletedGraph(graph)).toThrow(
      'node 1: node width is outside the supported range: 0'
    );
    node0(graph).width = 100;
    (edge0(graph).points[1] as { y: number }).y = -Infinity;
    expect(() => validateCompletedGraph(graph)).toThrow(
      'edge 1 point 1: route y is outside the finite supported range: -Inf'
    );
    (edge0(graph).points[1] as { y: number }).y = 50;
    edge0(graph).labelPercentage = 1.5;
    expect(() => validateCompletedGraph(graph)).toThrow('edge 1 has invalid label percentage 1.5');
    edge0(graph).labelPercentage = 0.5;
    node0(graph).topLeft = undefined;
    expect(() => validateCompletedGraph(graph)).toThrow('node 1 has no position');
  });

  it('quotes a shape type as Go does with %q', () => {
    const input = laidOutGraph();
    const completed = clone(input);
    setShape(node0(completed), 'Circle');
    expect(() => validateLayoutResultMetadata(input, completed, undefined)).toThrow(
      'node 1 shape changed from "" to "Circle"'
    );
  });
});
