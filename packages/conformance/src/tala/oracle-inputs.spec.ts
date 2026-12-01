// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * The oracle copies some of its own inputs (`tools/tala-oracle/inputs/`) into `generated/`, byte
 * for byte, beside the records made from them. A source that is reformatted afterwards (a
 * commit hook that runs Prettier does) leaves the copy behind, and a clean regeneration would
 * rewrite it. This fails when a copy differs from its source or is missing.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const INPUTS = join(import.meta.dirname, '..', '..', '..', '..', 'tools', 'tala-oracle', 'inputs');
const GENERATED = join(import.meta.dirname, 'generated');

const FIX = 'run `go run .` in tools/tala-oracle and commit what it writes';

/** The source files and where the oracle copies each to (`writePostprocessCases`, `writeAuthoredCase`, `writeLabelCase`, `writeMermaidCase`). */
const copies = [
  ...readdirSync(INPUTS)
    .filter((file) => file.endsWith('.json'))
    .map((file) => ({
      source: join('inputs', file),
      copy: join('postprocess', `${file.slice(0, -'.json'.length)}.input.json`),
    })),
  ...readdirSync(join(INPUTS, 'authored'))
    .filter((file) => file.endsWith('.json') && file !== 'index.json')
    .map((file) => ({
      source: join('inputs', 'authored', file),
      copy: join('authored', `${file.slice(0, -'.json'.length)}.input.json`),
    })),
  ...readdirSync(join(INPUTS, 'labels'))
    .filter((file) => file.endsWith('.json'))
    .map((file) => ({
      source: join('inputs', 'labels', file),
      copy: join('labels', `${file.slice(0, -'.json'.length)}.input.json`),
    })),
  // The Mermaid adapter's graphs (#1480, `writeMermaidCases`).
  ...readdirSync(join(INPUTS, 'mermaid'))
    .filter((file) => file.endsWith('.json'))
    .map((file) => ({
      source: join('inputs', 'mermaid', file),
      copy: join('mermaid', `${file.slice(0, -'.json'.length)}.input.json`),
    })),
];

describe('the oracle input copies', () => {
  it('has copies to check', () => {
    expect(copies.length).toBeGreaterThan(30);
  });

  it.each(copies.map((c) => [c.source, c] as const))('%s', (_name, { source, copy }) => {
    const target = join(GENERATED, copy);
    expect(existsSync(target), `${copy} is missing: ${FIX}`).toBe(true);
    const same = readFileSync(join(INPUTS, '..', source)).equals(readFileSync(target));
    expect(same, `generated/${copy} differs from tools/tala-oracle/${source}: ${FIX}`).toBe(true);
  });
});
