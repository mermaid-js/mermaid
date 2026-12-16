/**
 * Checks the suite knows will fail, and why. A check listed here is reported as expected
 * instead of failing the run. List one only when its failure is not a problem in the docs or
 * in mermaid; a real problem stays a failure until it is fixed.
 */
export interface Expected {
  /** The example's id, `<page>-<n>` (`cases.ts`). */
  readonly id: string;
  /** The name of the check, as the spec names it. */
  readonly check: string;
  readonly reason: string;
}

export const EXPECTED: readonly Expected[] = [];

/** The reason a check of an example is expected to fail, if it is. */
export function expectedFailure(id: string, check: string): string | undefined {
  return EXPECTED.find((e) => e.id === id && e.check === check)?.reason;
}
