// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * The Mermaid goldens (#1480): the oracle lays out the Mermaid adapter's graph of chosen
 * flowchart fixtures (`tools/tala-oracle/inputs/mermaid/`, copied to `generated/mermaid/`) as
 * D2's `Layout` does, with D2's default seeds, the trials of the selected seed, the branch order
 * and the route refinements (`_inject/root_oracle.go`, D785). The plugin's selection gives the
 * oracle's graph byte for byte. `mermaid.spec.ts` checks that the adapter still writes those
 * inputs, and the same fixtures pass v13's layout invariants there.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SEEDS, selectLayout } from '@mermaid-js/layout-tala/adapter';
import { deserialize, parseLossless, serialize } from './graphjson/index.ts';
import type { SerializedGraph } from './graphjson/index.ts';
import { stringifyAsGo } from './graphjson/json.ts';

const MERMAID = join(import.meta.dirname, 'generated', 'mermaid');
const text = (file: string): string => readFileSync(join(MERMAID, file), 'utf8');
const cases = readdirSync(MERMAID)
  .filter((file) => file.endsWith('.input.json'))
  .map((file) => file.slice(0, -'.input.json'.length))
  .sort();

describe('Mermaid goldens', () => {
  it('has the chosen fixtures', () => {
    expect(cases.length).toBeGreaterThanOrEqual(8);
  });

  it.each(cases)('%s: the selected layout is the oracle graph, byte for byte', (name) => {
    const graph = deserialize(parseLossless(text(`${name}.input.json`)) as SerializedGraph);
    const best = selectLayout({ graph }, DEFAULT_SEEDS);
    const written = serialize(best.graph);
    // Parsed first, so that a difference shows as a value and not as a line of text.
    expect(written).toStrictEqual(parseLossless(text(`${name}.json`)));
    expect(`${stringifyAsGo(written)}\n`).toBe(text(`${name}.json`));
  });
});
