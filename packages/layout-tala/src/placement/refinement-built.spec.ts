// Mermaid's own code, under the MIT License: see the NOTICE file.

// Checks the placement refinement (#1472) against the Go oracle on small built graphs: the
// branches of `Dejitter`, `Swap`, `Align`, `Equidistance` and `BalanceSymmetry` that none of
// TALA's inputs decides (review of #1498). The oracle (tools/tala-oracle,
// `_inject/placement_oracle.go`, `OracleRefinements`) builds each graph of
// `tools/tala-oracle/built/refinement.json` with `AddNewNodeToContainer` and `Connect`, runs the
// stage in Go twelve times (it stops if the runs disagree: a result that hangs on Go's map order
// is no evidence, D780), and writes the result, every node, every route and the units charged
// to the transaction guard to `generated/placement/refinement-built.json`. Each case says which
// branch it decides (`why`). Most come from the reviewer's random differential (9,000 graphs
// against Go), chosen so that each branch's mutant fails here; the last two are built by hand.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { placementDejitter } from './dejitter.ts';
import { placementEquidistance } from './equidistance.ts';
import { placementAlign, placementSwap, transposeAll } from './stages.ts';
import { placementBalanceSymmetry } from './symmetry.ts';

interface BuiltCase {
  name: string;
  why: string;
  stage: string;
  nodes: { id: number; x: number; y: number; width: number; height: number; container: number }[];
  edges: { from: number; to: number; points: [number, number][] }[];
  result: string;
  after: [number, number, number, number][];
  routes: [number, number][][] | null;
  work: number;
}

const GOLDEN = join(
  import.meta.dirname,
  '../../../conformance/src/tala/generated/placement/refinement-built.json'
);
const cases = (JSON.parse(readFileSync(GOLDEN, 'utf8')) as { cases: BuiltCase[] }).cases;

/** Go's `oracleRefinement` up to the stage: the graph, in input order. */
function build(c: BuiltCase): { graph: Graph; nodes: Node[]; edges: Edge[] } {
  const graph = newGraph();
  const byId = new Map<number, Node>();
  const nodes = c.nodes.map((n) => {
    const node = newNode(n.id, n.width, n.height);
    node.topLeft = newPoint(n.x, n.y);
    byId.set(n.id, node);
    addNewNodeToContainer(graph, byId.get(n.container), node);
    return node;
  });
  const edges = c.edges.map((e) => {
    const edge = connect(graph, byId.get(e.from) as Node, byId.get(e.to) as Node);
    for (const [x, y] of e.points) edge.points.push(newPoint(x, y));
    return edge;
  });
  return { graph, nodes, edges };
}

/** Runs the case's stage as the oracle does; its result as Go's `fmt.Sprint` writes it. */
function runStage(ctx: RunContext, stage: string, graph: Graph): string {
  switch (stage) {
    case 'Dejitter':
      return String(placementDejitter(ctx, graph));
    case 'Swap':
      placementSwap(ctx, graph);
      return '';
    case 'Align':
      placementAlign(ctx, graph);
      return '';
    case 'Equidistance':
      computeCellSize(graph);
      return String(placementEquidistance(ctx, graph));
    case 'BalanceSymmetry':
      placementBalanceSymmetry(ctx, graph);
      return '';
    case 'TransposeAll':
      transposeAll(ctx, graph);
      return '';
    default:
      throw new RangeError(`unknown stage ${stage}`);
  }
}

describe('the placement refinement on built graphs, against the Go oracle', () => {
  it('has a case for each branch the review named', () => {
    const whys = cases.map((c) => c.why).join('; ');
    for (const branch of [
      'JITTER_THRESHOLD',
      'past the nearest bend across the move',
      'more routes through the node',
      'spills the node out of its container',
      'less symmetrical',
      'diagonal edge',
      'tie of graph lengths takes the smart swap',
      'tie between the two slides',
      'tie between the solo and the group move',
    ]) {
      expect(whys).toContain(branch);
    }
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const { graph, nodes, edges } = build(c);
    const ctx = newRunContext('OracleRefinement');
    expect(runStage(ctx, c.stage, graph)).toBe(c.result);
    expect(
      nodes.map((n) => [n.topLeft?.x, n.topLeft?.y, n.width, n.height]),
      c.why
    ).toStrictEqual(c.after);
    expect(
      edges.map((e) => e.points.map((p) => [p.x, p.y])),
      c.why
    ).toStrictEqual(c.routes ?? []);
    expect(ctx.transactionWork.used).toBe(c.work);
  });
});
