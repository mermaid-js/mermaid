// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * `PlaceCompound` (#1468) against Go (#1497): the outer flow of detailed containers, run on
 * fresh reads of laid-out graphs. In TALA nothing calls it but `CompoundCandidate`, after seed
 * selection, with a new stream seeded with 0 and not the pipeline's, so each record is one run
 * of Go's function with that stream: whether it changed the graph, how many steps it took from
 * the stream, and the graph after it. The graphs are final layouts of TALA's cases and of the
 * authored cases with a container (`wrap_`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { placeCompound } from '@mermaid-js/layout-tala/hierarchy';
import { GoRand } from '@mermaid-js/layout-tala/go-rand';
import { newRunContext } from '@mermaid-js/layout-tala/layoutgraph';
import { deserialize, parseLossless, serialize } from './graphjson/index.ts';
import type { SerializedGraph } from './graphjson/index.ts';
import { finalGraph, loadAuthoredCase } from './harness/authored-case.ts';

interface CompoundRecord {
  readonly id: string;
  readonly source: string;
  readonly changed: boolean;
  readonly randomDraws: number;
  readonly error?: string;
  /** The graph the run read, when it is not the file in `source`. */
  readonly input?: SerializedGraph;
  readonly after: SerializedGraph | null;
}

const GENERATED = join(import.meta.dirname, 'generated');
const records = (
  parseLossless(readFileSync(join(GENERATED, 'vectors', 'compound.json'), 'utf8')) as {
    cases: CompoundRecord[];
  }
).cases;

/** The laid-out graph a record was run on: a case's output file, or an authored case's last graph. */
function sourceGraph(record: CompoundRecord): SerializedGraph {
  if (record.input !== undefined) return record.input;
  if (record.source.startsWith('authored/')) {
    return finalGraph(loadAuthoredCase(record.source.slice('authored/'.length, -'.json'.length)));
  }
  return parseLossless(readFileSync(join(GENERATED, record.source), 'utf8')) as SerializedGraph;
}

/** The graph a run read, as the port writes it back before any run. */
function deserializeRoundTrip(record: CompoundRecord): SerializedGraph {
  return serialize(deserialize(sourceGraph(record)));
}

describe('PlaceCompound against the oracle', () => {
  it('has runs that change the graph and runs that leave it', () => {
    expect(records.filter((r) => r.changed).length).toBeGreaterThanOrEqual(5);
    expect(records.filter((r) => !r.changed).length).toBeGreaterThanOrEqual(2);
    expect(records.filter((r) => r.error !== undefined)).toEqual([]);
    // Go's CompoundCandidate gives the function a stream seeded with 0; each run draws from it.
    expect(records.some((r) => r.randomDraws > 0)).toBe(true);
    // One run draws from the stream and then declines (the blocks outgrow the drawing limit).
    expect(records.some((r) => !r.changed && r.randomDraws > 0)).toBe(true);
    expect(records.filter((r) => r.changed).every((r) => r.after !== null)).toBe(true);
  });

  it.each(records.map((r) => [r.id, r] as const))('%s', (_id, record) => {
    const graph = deserialize(sourceGraph(record));
    // The stream is the one CompoundCandidate makes: rand.New(rand.NewSource(0)).
    const random = new GoRand(0);
    const changed = placeCompound(newRunContext('PlaceCompoundTransactions'), graph, random);
    expect(changed).toBe(record.changed);
    expect(random.draws).toBe(record.randomDraws);
    // A run that leaves the graph as it was leaves it equal to what was read.
    expect(serialize(graph)).toStrictEqual(record.after ?? deserializeRoundTrip(record));
  });
});
