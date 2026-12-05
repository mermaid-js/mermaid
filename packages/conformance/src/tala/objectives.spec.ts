// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * The placement cost functions (#1470) against the oracle's objective values. The functions
 * have no stage of their own, so the oracle scores the graph of every stage snapshot in which
 * all nodes are placed (`generated/objectives/<case>.json`, see README.md), and this spec
 * scores the same graphs with the port. Every value must be equal to the bit.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Edge, Node } from '@mermaid-js/layout-tala/layoutgraph';
import type { EdgeLengthOptions } from '@mermaid-js/layout-tala/placementcost';
import {
  columnCrossingCost,
  containerAlignmentCost,
  edgeLength,
  graphEdgeCrossings,
  nodeEdgeLength,
  nodesEdgeLength,
  nodesSymmetry,
  nodeSymmetry,
} from '@mermaid-js/layout-tala/placementcost';
import { deserialize, parseLossless } from './graphjson/index.ts';
import type { SerializedGraph } from './graphjson/index.ts';
import { loadStageCase, stageCaseIds } from './harness/stage-case.ts';

const GENERATED = join(import.meta.dirname, 'generated');

interface NodeValues {
  readonly id: string;
  readonly nodeEdgeLength: number;
  readonly nodeEdgeLengthSized: number;
  readonly nodeSymmetry: number;
  readonly columnCrossingCost: number;
  readonly abductedColumnCrossingCost: number;
}

interface ObjectiveEntry {
  readonly index: number;
  readonly name: string;
  readonly options: readonly EdgeLengthOptions[];
  readonly edgeLength: readonly number[];
  readonly graphEdgeCrossings: number;
  readonly containerAlignmentCost: number;
  readonly nodesSymmetry: number;
  readonly nodesEdgeLength: number;
  readonly nodes: readonly NodeValues[];
}

interface ObjectiveFile {
  /** `stages`, or the file of the final graph that was scored, relative to `generated/`. */
  readonly graphFile: string;
  readonly entries: readonly ObjectiveEntry[];
}

const fileOf = (name: string): ObjectiveFile =>
  parseLossless(
    readFileSync(join(GENERATED, 'objectives', `${name}.json`), 'utf8')
  ) as ObjectiveFile;

/** The graph an entry scores: a stage snapshot (never `null` there) or a final graph. */
function snapshotOf(name: string, graphFile: string, index: number): SerializedGraph {
  if (graphFile !== 'stages')
    return parseLossless(readFileSync(join(GENERATED, graphFile), 'utf8')) as SerializedGraph;
  const stage = loadStageCase(name).stages.find((s) => s.index === index);
  if (stage?.graph === null || stage === undefined) throw new RangeError(`${name} stage ${index}`);
  return stage.graph;
}

/** One abduction for each edge of the node that gives the edge its own ends. */
const ownAbductions = (node: Node) =>
  node.edges.map((edge: Edge) => ({
    edge,
    originallyFrom: edge.from,
    originallyTo: edge.to,
    currentFrom: edge.from,
    currentTo: edge.to,
  }));

/** The stage cases, then the final graphs (`final-<case>.json`). */
const NAMES = [
  ...stageCaseIds().map((id) => id.split('/').at(-1) as string),
  ...readdirSync(join(GENERATED, 'objectives'))
    .filter((file) => file.startsWith('final-'))
    .map((file) => file.slice(0, -'.json'.length)),
];

describe.each(NAMES.map((name) => [name] as const))('placement cost objectives: %s', (name) => {
  const file = fileOf(name);

  it('has entries', () => {
    expect(file.entries.length).toBeGreaterThan(0);
  });

  it.each(file.entries.map((entry) => [`${entry.index} ${entry.name}`, entry] as const))(
    'after %s',
    (_label, entry) => {
      const snapshot = snapshotOf(name, file.graphFile, entry.index);
      const fresh = () => deserialize(snapshot);

      entry.options.forEach((options, i) => {
        expect(edgeLength(fresh(), options), `edgeLength ${JSON.stringify(options)}`).toBe(
          entry.edgeLength[i]
        );
      });

      const graph = fresh();
      expect(graphEdgeCrossings(graph), 'graphEdgeCrossings').toBe(entry.graphEdgeCrossings);
      expect(containerAlignmentCost(graph), 'containerAlignmentCost').toBe(
        entry.containerAlignmentCost
      );
      expect(nodesSymmetry(graph.nodes, undefined), 'nodesSymmetry').toBe(entry.nodesSymmetry);
      expect(nodesEdgeLength(graph.nodes, { includeNodeSizes: true }), 'nodesEdgeLength').toBe(
        entry.nodesEdgeLength
      );
      expect(graph.nodes.map((n) => String(n.id))).toEqual(entry.nodes.map((n) => n.id));
      graph.nodes.forEach((node, i) => {
        const expected = entry.nodes[i] as NodeValues;
        expect(nodeEdgeLength(node, {}), `node ${expected.id} nodeEdgeLength`).toBe(
          expected.nodeEdgeLength
        );
        expect(nodeEdgeLength(node, { includeNodeSizes: true }), `node ${expected.id} sized`).toBe(
          expected.nodeEdgeLengthSized
        );
        expect(nodeSymmetry(node, undefined), `node ${expected.id} nodeSymmetry`).toBe(
          expected.nodeSymmetry
        );
        expect(columnCrossingCost(node, undefined), `node ${expected.id} column`).toBe(
          expected.columnCrossingCost
        );
        expect(
          columnCrossingCost(node, ownAbductions(node)),
          `node ${expected.id} abducted column`
        ).toBe(expected.abductedColumnCrossingCost);
      });
    }
  );
});
