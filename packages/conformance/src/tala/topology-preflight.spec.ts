// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * TALA's bounded topology preflight (`validate`, Go's `layoutgraph.Validate`, #1479) accepts
 * every graph of the goldens: each case's input and output, and each stage snapshot.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validate } from '@mermaid-js/layout-tala/layoutgraph';
import { deserialize, parseLossless } from './graphjson/index.ts';
import type { SerializedGraph } from './graphjson/index.ts';

const GENERATED = join(import.meta.dirname, 'generated');
const readJson = (path: string): unknown =>
  parseLossless(readFileSync(join(GENERATED, path), 'utf8'));

interface CaseRecord {
  readonly input: string;
  readonly output: string;
}
const cases = (readJson('cases.json') as { cases: readonly CaseRecord[] }).cases;
const stageCases = (readJson('manifest.json') as { stageCases: readonly string[] }).stageCases;

/** Every graph of the goldens, each read when its test runs. */
function* goldenGraphs(): Generator<[string, () => SerializedGraph]> {
  for (const c of cases) {
    yield [c.input, () => readJson(c.input) as SerializedGraph];
    yield [c.output, () => readJson(c.output) as SerializedGraph];
  }
}

interface StageDocument {
  readonly stages: readonly { index: number; name: string; graph: SerializedGraph | null }[];
}

describe('TALA topology preflight', () => {
  it.each([...goldenGraphs()])('%s passes', (_path, read) => {
    expect(() => validate('Autolayout', deserialize(read()))).not.toThrow();
  });

  it.each(stageCases)('%s: every stage snapshot passes', (id) => {
    const document = readJson(`stages/${id.split('/')[1]}.json`) as StageDocument;
    for (const stage of document.stages) {
      if (stage.graph === null) continue;
      const graph = deserialize(stage.graph);
      expect(() => validate(stage.name, graph), `after ${stage.index} ${stage.name}`).not.toThrow();
    }
  });
});
