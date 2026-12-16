// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// The authored cases (#1497): inputs written for the oracle where no TALA input has the feature
// (`tools/tala-oracle/inputs/authored/`): a direction on the root and on containers, labelled
// edges, tables and containers in a hierarchy, compact hierarchy spacing, loops with loop
// clearance. Each has a full stage file (`generated/authored/<name>.json`) like a stage case;
// its header names the engine options it ran with. Only a few keep the routing snapshots.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseLossless } from '../graphjson/index.ts';
import type { SerializedGraph } from '../graphjson/index.ts';
import type { StageCase, StageRecord } from './stage-case.ts';

const AUTHORED = join(import.meta.dirname, '..', 'generated', 'authored');

/** The authored cases, by name. */
export function authoredCaseNames(): string[] {
  return readdirSync(AUTHORED)
    .filter((file) => file.endsWith('.json') && !file.endsWith('.input.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort();
}

/** Loads an authored case as a stage case. */
export function loadAuthoredCase(name: string): StageCase {
  const text = readFileSync(join(AUTHORED, `${name}.json`), 'utf8');
  const document = parseLossless(text) as Omit<StageCase, 'seed'> & { seed: string };
  return { ...document, seed: BigInt(document.seed), stages: resolveRouting(document.stages) };
}

/**
 * An entry with `routingSameAs` has the routing snapshots (`ovg`, `ovgInputs`, `routeSearch`) of
 * the entry with that index: the second `EdgeRouting` of a case that routes what the first
 * routed is written once.
 */
function resolveRouting(stages: readonly StageRecord[]): StageRecord[] {
  return stages.map((stage) => {
    const same = (stage as { routingSameAs?: number }).routingSameAs;
    if (same === undefined) return stage;
    const { routingSameAs: _, ...rest } = stage as StageRecord & { routingSameAs: number };
    const first = stages.find((s) => s.index === same);
    if (first === undefined) throw new RangeError(`no entry ${same} to take the routing from`);
    const { ovg, ovgInputs, routeSearch } = first as unknown as Record<string, unknown>;
    return { ...rest, ovg, ovgInputs, routeSearch } as StageRecord;
  });
}

/** The graph a stage file ends with: the last entry that has one. */
export function finalGraph(c: StageCase): SerializedGraph {
  for (const stage of [...c.stages].reverse()) if (stage.graph !== null) return stage.graph;
  throw new RangeError(`${c.name} has no graph`);
}
