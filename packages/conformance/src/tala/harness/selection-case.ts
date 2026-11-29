// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * The selection harness (#1479, D786): one input of `overlay/selection.jsonl` run through the
 * port's seeds and selection, beside what Go recorded for it. The records are made by the
 * overlay test `tools/tala-oracle/overlay/selection_differential_test.go.txt`, which calls
 * TALA's own functions.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { layoutAttempt, selectLayout } from '@mermaid-js/layout-tala/adapter';
import type { SeedInput, SeedResult } from '@mermaid-js/layout-tala/adapter';
import type { Graph } from '@mermaid-js/layout-tala/layoutgraph';
import { deserialize, parseLossless, serialize } from '../graphjson/index.ts';
import type { SerializedGraph } from '../graphjson/index.ts';
import { stringifyAsGo } from '../graphjson/json.ts';

const TALA = join(import.meta.dirname, '..');
/**
 * The overlay's records name the Mermaid adapter's three inputs by where #1479 kept them,
 * `mermaid/generated/`; since #1480 the oracle copies them, unchanged, to `generated/mermaid/`.
 */
const moved = (path: string): string =>
  path.startsWith('mermaid/generated/') ? `generated/mermaid/${path.slice(18)}` : path;
const read = (path: string): string => readFileSync(join(TALA, moved(path)), 'utf8');

/** One seed's result, or the selected result after a step, as the overlay writes it. */
export interface GoResult {
  /** `seeds`, `axes`, `compound`, `preserve`, `compact` or `loops`; unset for a seed. */
  readonly step?: string;
  readonly seed: number;
  /** A number, or Go's text of one that is not finite (`NaN`, `+Inf`), which JSON cannot hold. */
  readonly penalty: number | string;
  readonly area: number | string;
  readonly sha256?: string;
  readonly horizontalSource?: boolean;
  readonly directionEligible?: boolean;
  readonly compact?: boolean;
  /** The step replaced the selected result. */
  readonly changed?: boolean;
  readonly error?: string;
}

/** One run of `engine.Layout` under an orientation trial that turns. */
export interface GoTrial {
  readonly seed: number;
  readonly turnSources?: boolean;
  readonly distinctDirections?: boolean;
  readonly sourceEligible?: boolean;
  readonly directionEligible?: boolean;
  readonly sha256?: string;
  /** The trial's graph is the seed's own. */
  readonly sameAsSeed?: boolean;
  readonly error?: string;
}

/** One line of `overlay/selection.jsonl`. Go leaves a false flag and an empty list out. */
export interface SelectionLine {
  /** The input file, from `packages/conformance/src/tala`. */
  readonly id: string;
  /** Every seed failed. */
  readonly error?: string;
  readonly seeds?: readonly GoResult[];
  readonly trials?: readonly GoTrial[];
  readonly steps?: readonly GoResult[];
}

/** Every record, in the order the overlay wrote them. */
export function selectionLines(): SelectionLine[] {
  return read('overlay/selection.jsonl')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as SelectionLine);
}

/** A score of the overlay as a number: its text when Go's value was not finite. */
const score = (value: number | string): number => {
  if (typeof value === 'number') return value;
  if (value === 'NaN') return Number.NaN;
  return value === '-Inf' ? -Infinity : Infinity;
};

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

/** A graph as Go's `json.MarshalIndent` writes it, which is what the overlay hashes. */
const goText = (graph: Graph): string => stringifyAsGo(serialize(graph));

/** A seed's result in the oracle's terms (`cases.json`), whose hash is of the output file's form. */
export interface OracleSeed {
  readonly seed: string;
  readonly penalty: number;
  readonly area: number;
  readonly outputSha256: string;
}

/** What the port did on one input, in the overlay's terms. */
export interface SelectionRun {
  readonly failed: boolean;
  readonly seeds: object[];
  readonly oracleSeeds: OracleSeed[];
  readonly trials: object[];
  readonly steps: object[];
}

function runTrial(input: SeedInput, go: GoTrial): object {
  const trial = {
    turnSources: go.turnSources === true,
    sourceEligible: false,
    distinctDirections: go.distinctDirections === true,
    directionEligible: false,
  };
  const graph = layoutAttempt(input, { seed: go.seed }, trial);
  return {
    seed: go.seed,
    sourceEligible: trial.sourceEligible,
    directionEligible: trial.directionEligible,
    sha256: sha256(goText(graph)),
  };
}

/**
 * Runs the port on the input of `line`: the default seeds and the selection, with every seed's
 * result and every step's seen on the way, then the orientation trials Go recorded.
 */
export function runSelection(line: SelectionLine): SelectionRun {
  const input: SeedInput = {
    graph: deserialize(parseLossless(read(line.id)) as SerializedGraph),
  };
  const run: SelectionRun = { failed: false, seeds: [], oracleSeeds: [], trials: [], steps: [] };
  const see = (step: string, result: SeedResult): void => {
    // Go's overlay stops at the loop clearance. The branch order and the route refinements
    // that follow (#1480) are checked by the Mermaid goldens and the refinement differential.
    if (step === 'branches' || step === 'routes') return;
    const text = goText(result.graph);
    const common = {
      seed: result.seed,
      penalty: result.score.penalty,
      area: result.score.area,
      sha256: sha256(text),
    };
    if (step !== 'seed') {
      run.steps.push({ step, ...common, compact: result.compactHierarchySpacing });
      return;
    }
    run.seeds.push({
      ...common,
      horizontalSource: result.horizontalSource,
      directionEligible: result.directionEligible,
    });
    run.oracleSeeds.push({
      seed: String(result.seed),
      penalty: result.score.penalty,
      area: result.score.area,
      outputSha256: sha256(`${text}\n`),
    });
  };
  try {
    selectLayout(input, [1, 2, 3], see);
  } catch (error) {
    // A bug of the port is not a failed layout (`isAttemptFailure`).
    const bug =
      error instanceof TypeError || error instanceof RangeError || error instanceof ReferenceError;
    if (!(error instanceof Error) || bug) throw error;
    return { ...run, failed: true };
  }
  for (const trial of line.trials ?? []) run.trials.push(runTrial(input, trial));
  return run;
}

/** What Go recorded for `line`, in the form `runSelection` gives. */
export function goSelection(line: SelectionLine): Omit<SelectionRun, 'oracleSeeds'> {
  return {
    failed: line.error !== undefined,
    seeds: (line.seeds ?? [])
      .filter((seed) => seed.error === undefined)
      .map((seed) => ({
        seed: seed.seed,
        penalty: score(seed.penalty),
        area: score(seed.area),
        sha256: seed.sha256,
        horizontalSource: seed.horizontalSource === true,
        directionEligible: seed.directionEligible === true,
      })),
    trials: (line.trials ?? []).map((trial) => ({
      seed: trial.seed,
      sourceEligible: trial.sourceEligible === true,
      directionEligible: trial.directionEligible === true,
      sha256: trial.sha256,
    })),
    steps: (line.steps ?? []).map((step) => ({
      step: step.step,
      seed: step.seed,
      penalty: score(step.penalty),
      area: score(step.area),
      sha256: step.sha256,
      compact: step.compact === true,
    })),
  };
}
