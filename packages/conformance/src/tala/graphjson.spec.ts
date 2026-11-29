// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * The test-only port of TALA's graph JSON (`graphjson/`) and the direct clone of the layout
 * graph (#1466), against every golden of `generated/`: a graph read from a file and written
 * again is the file, and a clone writes the same JSON as its source.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { clone } from '@mermaid-js/layout-tala/layoutgraph';
import { deserialize, parseLossless, serialize, stringifyLossless } from './graphjson/index.ts';
import type { SerializedGraph } from './graphjson/index.ts';

const GENERATED = join(import.meta.dirname, 'generated');
const readJson = (path: string): unknown =>
  parseLossless(readFileSync(join(GENERATED, path), 'utf8'));

interface CaseRecord {
  readonly family: string;
  readonly name: string;
  readonly input: string;
  readonly output: string;
}
const cases = (readJson('cases.json') as { cases: readonly CaseRecord[] }).cases;
const stageCases = (readJson('manifest.json') as { stageCases: readonly string[] }).stageCases;

/** Every graph Go's `graphjson.Serialize` wrote: the outputs and the stage snapshots. */
function* goWritten(): Generator<[string, SerializedGraph]> {
  for (const c of cases) yield [c.output, readJson(c.output) as SerializedGraph];
  for (const id of stageCases) {
    const path = `stages/${id.split('/')[1]}.json`;
    const document = readJson(path) as {
      stages: readonly { index: number; name: string; graph: SerializedGraph | null }[];
    };
    for (const stage of document.stages) {
      if (stage.graph !== null) yield [`${path} after ${stage.index} ${stage.name}`, stage.graph];
    }
  }
}

describe('TALA graph JSON', () => {
  it.each([...goWritten()])('%s: read and written again, it is what Go wrote', (_id, golden) => {
    expect(serialize(deserialize(golden))).toStrictEqual(golden);
  });

  it.each(cases.map((c) => [c.input, c] as const))(
    '%s: an input file reads, and its written form reads back to the same',
    (_id, c) => {
      const written = serialize(deserialize(readJson(c.input) as SerializedGraph));
      expect(serialize(deserialize(written))).toStrictEqual(written);
      expect(written.nodes.length).toBeGreaterThan(0);
    }
  );

  it('keeps ids beyond 2^53 exact through text', () => {
    const golden = readJson('layout/clusters.output.json') as SerializedGraph;
    const vessel = Object.keys(golden.clusters ?? {})[0] as string;
    expect(BigInt(vessel)).toBeGreaterThan(BigInt(Number.MAX_SAFE_INTEGER));
    const text = stringifyLossless(serialize(deserialize(golden)));
    expect(text).toContain(`"id":${vessel}`);
    expect(parseLossless(text)).toStrictEqual(golden);
  });

  it('refuses a field it does not know, as Go does', () => {
    const golden = readJson('layout/one_container.output.json') as SerializedGraph;
    expect(() => deserialize({ ...golden, extra: 1 } as SerializedGraph)).toThrow(/unknown field/);
  });
});

describe('TALA layout graph: clone', () => {
  it.each([...goWritten()])('%s: a clone writes the same JSON', (_id, golden) => {
    const source = deserialize(golden);
    const copy = clone(source);
    expect(serialize(copy)).toStrictEqual(golden);
    // Nothing of the copy is the source's.
    const sourceNodes = new Set(source.nodes);
    const sourceEdges = new Set(source.edges);
    expect(copy.nodes.some((node) => sourceNodes.has(node))).toBe(false);
    expect(copy.edges.some((edge) => sourceEdges.has(edge))).toBe(false);
    expect(copy.nodes.every((node) => node.graph === copy)).toBe(true);
  });

  it('leaves the source as it was', () => {
    const golden = readJson('layout/large_nested.output.json') as SerializedGraph;
    const source = deserialize(golden);
    const copy = clone(source);
    for (const node of copy.nodes) {
      if (node.topLeft) node.topLeft.x += 1000;
      node.width += 1;
    }
    for (const edge of copy.edges) for (const p of edge.points) p.y -= 7;
    expect(serialize(source)).toStrictEqual(golden);
  });
});
