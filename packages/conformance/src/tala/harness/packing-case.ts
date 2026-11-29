// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// The packing cases (#1473): TALA inputs besides the stage cases in which `BinPack` reaches
// code the stage cases do not. The oracle keeps only some entries of each
// (`generated/packing/<case>.json`): 1 and 6, the states before `Preprocess` and
// `NodePlacement`, so that the harness can run both for the hidden state it carries, and the
// entries before and after both `BinPack` stages (17 and 18, 31 and 32). Every entry has its
// graph. The cases read as the refinement cases do (`refinement-case.ts`).

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseLossless } from '../graphjson/index.ts';
import type { StageCase } from './stage-case.ts';

const PACKING = join(import.meta.dirname, '..', 'generated', 'packing');

/** The packing cases, by name. */
export function packingCaseNames(): string[] {
  return readdirSync(PACKING)
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort();
}

/** Loads a packing case as a stage case with only its kept entries. */
export function loadPackingCase(name: string): StageCase {
  const text = readFileSync(join(PACKING, `${name}.json`), 'utf8');
  const document = parseLossless(text) as Omit<StageCase, 'seed'> & { seed: string };
  return { ...document, seed: BigInt(document.seed) };
}
