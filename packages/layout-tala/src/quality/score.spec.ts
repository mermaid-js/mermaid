// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/result_test.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/result_test.go (d2 411e9ce52): `TestScoreCompare`,
// which tests `layoutScore.compare`; the port has one order for it and for
// `quality.Score.Compare` (`compareScores`). Also
// `TestScoreRetainsOriginalExactPenaltyAreaOrdering` of internal/quality/inspection_test.go,
// which inspection.spec.ts left to the scoring. The other tests of result_test.go compile D2
// text or test the result validation (result-validate.spec.ts).
import { describe, expect, it } from 'vitest';
import { compareScores } from './score.ts';
import type { Score } from './score.ts';

const score = (penalty: number, area = 0): Score => ({ penalty, area });

/** Go's `math.Nextafter(1, 2)`. */
const NEXT_AFTER_ONE = 1 + Number.EPSILON;

describe('compareScores', () => {
  describe('TestScoreCompare', () => {
    it.each([
      ['lower penalty', score(1, 100), score(2, 1), -1],
      ['higher penalty', score(2, 1), score(1, 100), 1],
      ['smaller area', score(1, 10), score(1, 20), -1],
      ['larger area', score(1, 20), score(1, 10), 1],
      ['fractional area', score(1, 10.25), score(1, 10.5), -1],
      ['large area', score(1, 1e18), score(1, 1e18 + 256), -1],
      ['equivalent', score(1, 10), score(1, 10), 0],
      ['finite before NaN', score(1), score(Number.NaN), -1],
      ['NaN after finite', score(Number.NaN), score(1), 1],
      ['invalid penalties equivalent', score(Infinity), score(Number.NaN), 0],
      ['valid area before NaN', score(1, 10), score(1, Number.NaN), -1],
      ['NaN area after valid', score(1, Number.NaN), score(1, 10), 1],
      ['valid area before infinity', score(1, 10), score(1, Infinity), -1],
      ['valid area before negative', score(1, 10), score(1, -1), -1],
      ['invalid areas equivalent', score(1, -Infinity), score(1, Number.NaN), 0],
    ] as const)('%s', (_name, left, right, want) => {
      expect(compareScores(left, right)).toBe(want);
    });
  });

  describe('TestScoreRetainsOriginalExactPenaltyAreaOrdering', () => {
    it.each([
      [score(1, 100), score(2, 1), -1],
      [score(1, 10), score(NEXT_AFTER_ONE, 1), -1],
      [score(1, 10), score(1, 20), -1],
      [score(Number.NaN, 10), score(Infinity, 20), -1],
      [score(1, -1), score(1, 20), 1],
      [score(1, 100), score(Number.NaN, 1), -1],
      [score(Infinity, 1), score(1, 100), 1],
      [score(1, 10), score(1, Number.NaN), -1],
      [score(1, Infinity), score(1, 10), 1],
      [score(Number.NaN, Infinity), score(Infinity, Number.NaN), 0],
    ] as const)('%o against %o is %d', (a, b, want) => {
      expect(compareScores(a, b)).toBe(want);
    });
  });
});
