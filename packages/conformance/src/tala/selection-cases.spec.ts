// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * Seeds, scoring and selection on every TALA case (#1479, D786): with the D2 default seeds
 * (1, 2, 3), each seed gives the penalty, the area and the result the oracle recorded in
 * `generated/cases.json` (made as js/wasm), and the seed selected and the result after each
 * trial that follows are Go's (`overlay/selection.jsonl`, made natively with FMA off, D774;
 * the two agree on every seed). See `harness/selection-case.ts`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { goSelection, runSelection, selectionLines } from './harness/selection-case.ts';
import type { OracleSeed } from './harness/selection-case.ts';

interface CaseRecord {
  readonly input: string;
  readonly seeds: readonly OracleSeed[];
}
const cases = new Map<string, CaseRecord>(
  (
    JSON.parse(readFileSync(join(import.meta.dirname, 'generated/cases.json'), 'utf8')) as {
      cases: readonly CaseRecord[];
    }
  ).cases.map((c) => [`generated/${c.input}`, c])
);
const lines = selectionLines().filter((line) => cases.has(line.id));

/** A seed of the larger regression cases takes seconds; a test here runs three and a trial. */
const TIMEOUT = 120_000;

describe('TALA cases with the default seeds', () => {
  it('holds all 62, each with three seeds that succeed in Go', () => {
    expect(lines).toHaveLength(62);
    expect(
      lines.every((line) => line.seeds?.filter((s) => s.error === undefined).length === 3)
    ).toBe(true);
  });

  it.each(lines.map((line) => [line.id, line] as const))(
    '%s: the seeds, the selection and each step after it',
    (id, line) => {
      const { oracleSeeds, ...run } = runSelection(line);
      expect(oracleSeeds).toStrictEqual(cases.get(id)?.seeds);
      expect(run).toStrictEqual(goSelection(line));
    },
    TIMEOUT
  );
});
