// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * Seeds, scoring and selection against Go (#1479, D786), beyond the TALA cases of
 * `selection-cases.spec.ts`: the authored, label and post-processing inputs, the Mermaid
 * adapter's graphs, and the random graphs of `overlay/selection/`, kept because Go does
 * something on them that no other input shows. For each: every default seed's result, the
 * seed selected, the result after each trial that follows the seeds in TALA's `Layout`, and
 * the graph of each orientation trial. See `harness/selection-case.ts`.
 */
import { describe, expect, it } from 'vitest';
import { goSelection, runSelection, selectionLines } from './harness/selection-case.ts';
import type { GoTrial, SelectionLine } from './harness/selection-case.ts';

const all = selectionLines();
const lines = all.filter((line) => !/^generated\/(layout|ovg|regression)\//.test(line.id));

const TIMEOUT = 120_000;

describe('TALA seeds and selection against Go', () => {
  it.each(lines.map((line) => [line.id, line] as const))(
    '%s',
    (_id, line) => {
      const { oracleSeeds: _oracleSeeds, ...run } = runSelection(line);
      expect(run).toStrictEqual(goSelection(line));
    },
    TIMEOUT
  );
});

describe('what the selection records reach', () => {
  const linesWith = (test: (line: SelectionLine) => boolean): number => all.filter(test).length;
  const changedAt = (step: string): number =>
    linesWith((line) => line.steps?.some((s) => s.step === step && s.changed === true) === true);
  const trials = (test: (trial: GoTrial) => boolean): number =>
    all.flatMap((line) => line.trials ?? []).filter(test).length;

  it.each(['axes', 'compound', 'preserve', 'compact', 'loops'])(
    'Go replaces the selected result at the %s step in some input',
    (step) => {
      expect(changedAt(step)).toBeGreaterThan(0);
    }
  );

  it('has seeds that differ, so that the choice among them is a choice', () => {
    expect(
      linesWith((line) => new Set(line.seeds?.map((seed) => seed.sha256)).size > 1)
    ).toBeGreaterThan(50);
  });

  it('has an input on which every seed fails', () => {
    expect(linesWith((line) => line.error !== undefined)).toBeGreaterThan(0);
  });

  it('has horizontal turns of a source container: taken, and proposed and declined', () => {
    // `orientSourceInterior` under a horizontal flow runs only in such a trial
    // (placement/container-orientation.ts). A trial whose graph differs from the seed's turned.
    const turns = (test: (trial: GoTrial) => boolean): number =>
      trials((trial) => trial.turnSources === true && test(trial));
    expect(turns((t) => t.sourceEligible === true && t.sameAsSeed !== true)).toBeGreaterThan(3);
    expect(turns((t) => t.sourceEligible !== true)).toBeGreaterThan(0);
    // And the turn was kept as the layout's result in some input.
    expect(
      linesWith(
        (line) =>
          line.steps?.some((s) => s.step === 'axes' && s.changed === true) === true &&
          line.seeds?.some((s) => s.horizontalSource === true) === true
      )
    ).toBeGreaterThan(0);
  });

  it('has trials that follow each distinct direction once', () => {
    // The `distinctDirections` branch of `containerTransforms` (placement/direct.ts).
    expect(trials((t) => t.distinctDirections === true && t.sameAsSeed !== true)).toBeGreaterThan(
      0
    );
  });
});
