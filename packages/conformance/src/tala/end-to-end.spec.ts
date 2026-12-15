// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * The whole engine against the oracle's final layouts (#1479): every TALA golden (layout, ovg
 * and regression), run from its input file with the seed and the runner of TALA's own test for
 * its family (D774), gives the oracle's output file, byte for byte. No stage is fed the
 * oracle's state on the way: this is the layout a render gets.
 *
 * The D2 default seeds (1, 2, 3) of the same cases, with their scores and the selection, are
 * in `selection.spec.ts`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PIPELINE_STAGES,
  newPipeline,
  runAllStages,
  runLayout,
} from '@mermaid-js/layout-tala/engine';
import { newRunContext } from '@mermaid-js/layout-tala/layoutgraph';
import type { Graph } from '@mermaid-js/layout-tala/layoutgraph';
import { deserialize, parseLossless, serialize } from './graphjson/index.ts';
import type { SerializedGraph } from './graphjson/index.ts';
import { stringifyAsGo } from './graphjson/json.ts';

const GENERATED = join(import.meta.dirname, 'generated');
const text = (path: string): string => readFileSync(join(GENERATED, path), 'utf8');

interface CaseRecord {
  readonly family: string;
  readonly name: string;
  readonly seed: string;
  readonly runner: 'pipeline' | 'runLayout' | 'runLayout+snapshots';
  readonly input: string;
  readonly output: string;
}
const cases = (JSON.parse(text('cases.json')) as { cases: readonly CaseRecord[] }).cases;

/** Runs `graph` in place as the family's own test in TALA does. */
function runAsFamily(c: CaseRecord, graph: Graph): void {
  const ctx = newRunContext('AutolayoutTransactions');
  const seed = BigInt(c.seed);
  if (c.runner === 'pipeline') {
    // `TestGraphs`: every stage of a new pipeline, with no validation and no clone.
    runAllStages(newPipeline(graph, seed), DEFAULT_PIPELINE_STAGES, ctx);
  } else {
    // `TestBuildOVGFromGraph` and `TestAutolayoutRegression`: `runLayout` with validation.
    runLayout(ctx, graph, { seed }, true);
  }
}

describe('TALA goldens, end to end', () => {
  it('has all 62 cases, in the three families', () => {
    const count = (family: string): number => cases.filter((c) => c.family === family).length;
    expect([count('layout'), count('ovg'), count('regression')]).toEqual([34, 10, 18]);
  });

  // The largest cases take about 6 s on a loaded machine, past vitest's 5 s default.
  it.each(cases.map((c) => [`${c.family}/${c.name}`, c] as const))(
    '%s: the layout is the output file, byte for byte',
    { timeout: 30_000 },
    (_id, c) => {
      const graph = deserialize(parseLossless(text(c.input)) as SerializedGraph);
      runAsFamily(c, graph);
      const written = serialize(graph);
      // Parsed first, so that a difference shows as a value and not as a line of text.
      expect(written).toStrictEqual(parseLossless(text(c.output)));
      expect(`${stringifyAsGo(written)}\n`).toBe(text(c.output));
    }
  );
});
