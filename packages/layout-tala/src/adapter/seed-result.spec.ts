// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/candidate_test.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/candidate_test.go (d2 411e9ce52):
// `TestOptionalSeedCandidatePreservesValidIncumbent`. Not ported:
// `TestOptionalSeedCandidateCancellationPropagates` cancels a context, which the port does not
// have. Go's "error" case returns a plain error and its "panic" case panics with a string; the
// port throws both, and an optional strategy keeps the incumbent only for an error Go's code
// returns or a panic the port keeps (`isAttemptFailure`). So the error is a `QualityError` here
// and the panic a `NilDereferenceError`. The last case is the port's own side of that rule.
import { describe, expect, it } from 'vitest';
import { newGraph } from '../layoutgraph/graph.ts';
import { RenderWorkBudgetError } from '../limits/work.ts';
import { NilDereferenceError, QualityError } from '../quality/errors.ts';
import { considerSeedCandidate } from './seed-result.ts';
import type { SeedResult } from './seed-result.ts';

function seedResult(penalty: number): SeedResult {
  return {
    horizontalSource: false,
    directionEligible: false,
    compactHierarchySpacing: false,
    seed: 0,
    graph: newGraph(),
    sequenceEdges: new Set(),
    score: { penalty, area: 0 },
  };
}

describe('considerSeedCandidate', () => {
  describe('TestOptionalSeedCandidatePreservesValidIncumbent', () => {
    const incumbent = seedResult(10);
    const builds: Record<string, () => SeedResult> = {
      error: () => {
        throw new QualityError('optional search cannot route this geometry');
      },
      panic: () => {
        throw new NilDereferenceError('optional invariant');
      },
      worse: () => seedResult(11),
      tie: () => seedResult(incumbent.score.penalty),
      better: () => seedResult(9),
    };
    it.each(['error', 'panic', 'worse', 'tie'])('%s keeps the incumbent', (kind) => {
      const selected = considerSeedCandidate(incumbent, builds[kind] as () => SeedResult);
      expect(selected.graph).toBe(incumbent.graph);
    });

    it('better takes the candidate', () => {
      const other = seedResult(9);
      expect(considerSeedCandidate(incumbent, () => other).graph).toBe(other.graph);
    });
  });

  it('does not hide a bug of the port as a rejected candidate', () => {
    const bug = new TypeError('not an error Go returns');
    expect(() =>
      considerSeedCandidate(seedResult(10), () => {
        throw bug;
      })
    ).toThrow(bug);
  });

  it('propagates RenderWorkBudgetError instead of keeping the incumbent (D851)', () => {
    const budgetError = new RenderWorkBudgetError(500);
    expect(() =>
      considerSeedCandidate(seedResult(10), () => {
        throw budgetError;
      })
    ).toThrow(budgetError);
  });
});
