// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// The post-processing cases (#1477, review of #1501): inputs besides the stage cases that decide
// what the eight stage cases leave undecided in route post-processing. Five are small random
// inputs (the oracle's `inputs/`, copied beside their record as `<name>.input.json`), in which
// Go's `Crosshatch`, `SimplifyEdgeRoutes` and `ReorderDuplicates` change the graph, which no
// TALA input does; three are TALA inputs that reach the fixed-port balance, channel nudging,
// port swaps and balance crossings. The oracle keeps entries 1, 6 and 7 (for the hidden state
// of `Preprocess` and `NodePlacement`, as in the refinement cases) and a run of post-processing
// entries, each with its graph (`generated/postprocess/<case>.json`).

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parseLossless } from '../graphjson/index.ts';
import { expectedAfter } from './stage-case.ts';
import type { StageCase } from './stage-case.ts';

const POSTPROCESS = join(import.meta.dirname, '..', 'generated', 'postprocess');

/** The post-processing cases, by name. */
export function postprocessCaseNames(): string[] {
  return readdirSync(POSTPROCESS)
    .filter((file) => file.endsWith('.json') && !file.endsWith('.input.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort();
}

/** Loads a post-processing case as a stage case with only its kept entries. */
export function loadPostprocessCase(name: string): StageCase {
  const text = readFileSync(join(POSTPROCESS, `${name}.json`), 'utf8');
  const document = parseLossless(text) as Omit<StageCase, 'seed'> & { seed: string };
  return { ...document, seed: BigInt(document.seed) };
}

/**
 * Whether Go's stage `index` changed anything a record holds: in a compact record every entry has
 * its graph, so `goChanged`'s test for a `null` graph does not apply, and the graphs are compared.
 */
export function compactChanged(c: StageCase, index: number): boolean {
  return !isDeepStrictEqual(expectedAfter(c, index - 1), expectedAfter(c, index));
}
