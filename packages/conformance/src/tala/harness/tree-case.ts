// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// The tree cases (#1469): TALA inputs besides the eight stage cases that take `PreprocessTrees`
// through code those eight do not reach. The oracle keeps three entries of each
// (`generated/trees/<case>.json`): after `PreprocessSequences` and after `Preprocess`, so that
// the harness can run `Preprocess` for the hidden state it carries, and the stage's own. Every
// entry has its graph.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseLossless } from '../graphjson/index.ts';
import type { StageCase } from './stage-case.ts';

const TREES = join(import.meta.dirname, '..', 'generated', 'trees');

/** The tree cases, by name. */
export function treeCaseNames(): string[] {
  return readdirSync(TREES)
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort();
}

/** Loads a tree case as a stage case with only its three entries. */
export function loadTreeCase(name: string): StageCase {
  const text = readFileSync(join(TREES, `${name}.json`), 'utf8');
  const document = parseLossless(text) as Omit<StageCase, 'seed'> & { seed: string };
  return { ...document, seed: BigInt(document.seed) };
}
