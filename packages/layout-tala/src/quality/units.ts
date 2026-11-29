// Mermaid's own code, under the MIT License: see the NOTICE file.

// Go's quality functions return the units their guard charged beside the result, also when
// they fail (`return Metrics{}, guard.Used(), err`). The port throws its errors, so the units
// of a failed pass travel on the error.

import type { WorkGuard } from '../limits/work.ts';

const UNITS = Symbol('TALA quality work units');

/** Runs `pass`; an error it throws carries the units `guard` had charged. */
export function withUnits<T>(guard: WorkGuard, pass: () => T): T {
  try {
    return pass();
  } catch (error) {
    if (error instanceof Error) {
      Object.defineProperty(error, UNITS, { value: guard.used, configurable: true });
    }
    throw error;
  }
}

/**
 * The units a failed `inspectWithLimit` or `evaluateWithAreaLimit` had charged: Go's second
 * return value beside an error. 0 for an error from before the guard was made, as in Go.
 */
export function unitsOfFailure(error: unknown): number {
  const units = (error as { [UNITS]?: unknown } | undefined)?.[UNITS];
  return typeof units === 'number' ? units : 0;
}
