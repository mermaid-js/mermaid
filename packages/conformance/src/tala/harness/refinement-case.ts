// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// The refinement cases (#1472, review of #1498): TALA inputs besides the stage cases that decide
// branches of the placement refinement which the stage cases leave undecided. The oracle keeps
// only some entries of each (`generated/refinement/<case>.json`): 1 and 6, the states before
// `Preprocess` and `NodePlacement`, so that the harness can run both for the hidden state it
// carries; `NodePlacement`'s own entry 7; and for each refinement stage checked, the entry
// before it and its own. Every entry has its graph.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseLossless } from '../graphjson/index.ts';
import type { StageCase } from './stage-case.ts';

const REFINEMENT = join(import.meta.dirname, '..', 'generated', 'refinement');

/** The refinement cases, by name. */
export function refinementCaseNames(): string[] {
  return readdirSync(REFINEMENT)
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort();
}

/** Loads a refinement case as a stage case with only its kept entries. */
export function loadRefinementCase(name: string): StageCase {
  const text = readFileSync(join(REFINEMENT, `${name}.json`), 'utf8');
  const document = parseLossless(text) as Omit<StageCase, 'seed'> & { seed: string };
  return { ...document, seed: BigInt(document.seed) };
}

/**
 * The stages a case checks: every kept entry whose entry before it is kept too, except the
 * entries the harness only starts from.
 */
export function checkedIndexes(c: StageCase): number[] {
  const kept = new Set(c.stages.map((s) => s.index));
  return [...kept].filter((index) => index > 1 && kept.has(index - 1)).sort((a, b) => a - b);
}
