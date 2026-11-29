// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// The label cases (#1493): small inputs with the label features TALA's own cases lack (arrowhead
// labels, authored label and icon positions, unlocked edge labels, non-zero percentages). Each
// is a full stage file written by the oracle (`generated/labels/<case>.json`, its input beside
// it as `<case>.input.json`), with the routing snapshots and route search records of the stage
// cases, so that every stage runs alone and chained, and route search is checked on each.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseLossless } from '../graphjson/index.ts';
import type { StageCase } from './stage-case.ts';

const LABELS = join(import.meta.dirname, '..', 'generated', 'labels');

/** The label cases, by name. */
export function labelCaseNames(): string[] {
  return readdirSync(LABELS)
    .filter((file) => file.endsWith('.json') && !file.endsWith('.input.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort();
}

/** Loads a label case as a stage case. */
export function loadLabelCase(name: string): StageCase {
  const text = readFileSync(join(LABELS, `${name}.json`), 'utf8');
  const document = parseLossless(text) as Omit<StageCase, 'seed'> & { seed: string };
  return { ...document, seed: BigInt(document.seed) };
}
