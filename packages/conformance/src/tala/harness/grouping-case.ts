// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// The grouping cases (#1467): TALA inputs besides the stage cases in which `PreprocessSequences`
// or `PreprocessClusters` reaches code that the stage cases do not. The oracle keeps four
// entries of each (`generated/grouping/<case>.json`): 0 (`Prescale`, the state before
// `PreprocessSequences`), 1 (`PreprocessSequences`, also the state before `Preprocess`, so that
// the harness can run `Preprocess` for the hidden state it carries), 4 (`PreprocessHierarchies`,
// the state before `PreprocessClusters`) and 5 (`PreprocessClusters`). Every entry has its
// graph.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseLossless } from '../graphjson/index.ts';
import type { StageCase } from './stage-case.ts';

const GROUPING = join(import.meta.dirname, '..', 'generated', 'grouping');

/** The grouping cases, by name. */
export function groupingCaseNames(): string[] {
  return readdirSync(GROUPING)
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort();
}

/** Loads a grouping case as a stage case with only its four entries. */
export function loadGroupingCase(name: string): StageCase {
  const text = readFileSync(join(GROUPING, `${name}.json`), 'utf8');
  const document = parseLossless(text) as Omit<StageCase, 'seed'> & { seed: string };
  return { ...document, seed: BigInt(document.seed) };
}
