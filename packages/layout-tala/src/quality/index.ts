// Mermaid's own code, under the MIT License: see the NOTICE file.

// TALA's `internal/quality`: the diagnostics of a positioned drawing (`inspect`, #1477) and the
// completed-layout score that orders seed results (`evaluateWithArea`, #1479).

export { QualityError } from './errors.ts';
export {
  CALIBRATED_EVALUATION_CORPUS_CEIL,
  CALIBRATED_EVALUATION_CORPUS_FLOOR,
  MAX_EVALUATION_WORK_UNITS,
} from './evaluation-guard.ts';
export { inspect, inspectWithLimit } from './inspection.ts';
export type { Metrics } from './inspection.ts';
export { compareScores, evaluate } from './score.ts';
export type { Score } from './score.ts';
export { evaluateWithArea, evaluateWithAreaLimit } from './scoring.ts';
export { unitsOfFailure } from './units.ts';
