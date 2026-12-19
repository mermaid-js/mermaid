// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// The hierarchy cases (#1468): TALA inputs besides the stage case `hierarchy_subgraphs` in which
// `PreprocessHierarchies` changes something. The oracle keeps only three entries of each
// (`generated/hierarchy/<case>.json`): after `PreprocessSequences`, so that the harness can run
// `Preprocess` for the hidden state it carries; after `PreprocessTrees`, the state the stage
// finds; and the stage's own. Every entry has its graph.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseLossless } from '../graphjson/index.ts';
import type { StageCase } from './stage-case.ts';

const HIERARCHY = join(import.meta.dirname, '..', 'generated', 'hierarchy');

/** The hierarchy cases, by name. */
export function hierarchyCaseNames(): string[] {
  return readdirSync(HIERARCHY)
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort();
}

/** Loads a hierarchy case as a stage case with only its three entries. */
export function loadHierarchyCase(name: string): StageCase {
  const text = readFileSync(join(HIERARCHY, `${name}.json`), 'utf8');
  const document = parseLossless(text) as Omit<StageCase, 'seed'> & { seed: string };
  return { ...document, seed: BigInt(document.seed) };
}
