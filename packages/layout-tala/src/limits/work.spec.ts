// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// The work guard (limits/work.go), with the cases of Go's work_test.go that do not need a
// context: the port has no cancellation, only the limit.
import { describe, expect, it } from 'vitest';
import {
  MAX_ENGINE_WORK_UNITS,
  RenderWorkBudget,
  RenderWorkBudgetError,
  WorkGuard,
  WorkLimitError,
} from './work.ts';

describe('WorkGuard', () => {
  it('allows work up to its limit and stops at the next unit', () => {
    // TestWorkGuardPreservesLimitAndCancellationErrors
    const guard = new WorkGuard('test', 2);
    guard.step();
    guard.step();
    expect(() => guard.step()).toThrow('TALA test work exceeds limit 2');
    expect(() => guard.step()).toThrow(WorkLimitError);
  });

  it('refuses a negative limit, and allows no work with a limit of zero', () => {
    // TestWorkGuardRejectsInvalidOrExceededZeroLimit
    expect(() => new WorkGuard('negative test', -1)).toThrow(/work limit/);
    const guard = new WorkGuard('zero test', 0);
    expect(() => guard.add(0)).not.toThrow();
    expect(() => guard.step()).toThrow('TALA zero test work exceeds limit 0');
  });

  it('charges several units at once', () => {
    const guard = new WorkGuard('add', 10);
    guard.add(4);
    guard.add(6);
    expect(guard.used).toBe(10);
    expect(() => guard.add(1)).toThrow('TALA add work exceeds limit 10');
  });

  it('reports the first rejected unit when a charge does not fit', () => {
    // TestWorkGuardAddLimitPrecedesCancellationWithoutAcceptedBoundary: Used is limit + 1.
    const guard = new WorkGuard('add', 10);
    guard.add(7);
    expect(() => guard.add(100)).toThrow(WorkLimitError);
    expect(guard.used).toBe(11);
  });

  it('refuses a negative charge', () => {
    expect(() => new WorkGuard('add', 10).add(-1)).toThrow(/must not be negative/);
  });

  it('keeps the work charged when its limit changes', () => {
    const guard = new WorkGuard('limit', 2);
    guard.step();
    guard.setLimit(1);
    expect(() => guard.step()).toThrow('TALA limit work exceeds limit 1');
  });

  it("names its place and limit in the error, as TALA's message does", () => {
    const guard = new WorkGuard('BinPack', 0);
    try {
      guard.step();
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ location: 'BinPack', limit: 0 });
    }
  });

  it("has TALA's default budget", () => {
    expect(MAX_ENGINE_WORK_UNITS).toBe(61_440_000);
  });
});

describe('RenderWorkBudget (D851)', () => {
  it('shares one deterministic account across multiple WorkGuards', () => {
    const budget = new RenderWorkBudget(5);
    const a = new WorkGuard('StageA', 100, budget);
    const b = new WorkGuard('StageB', 100, budget);
    a.add(3);
    b.step();
    b.step();
    expect(budget.used).toBe(5);
    expect(budget.remaining()).toBe(0);
    expect(() => a.step()).toThrow(RenderWorkBudgetError);
    expect(() => b.add(1)).toThrow('TALA render work budget exceeds limit 5');
  });

  it('is a WorkLimitError so the adapter reports TALA_WORK_LIMIT', () => {
    const budget = new RenderWorkBudget(2);
    const guard = new WorkGuard('StageA', 100, budget);
    try {
      guard.add(3);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RenderWorkBudgetError);
      expect(error).toBeInstanceOf(WorkLimitError);
      expect(error).toMatchObject({ location: 'render', limit: 2 });
    }
  });

  it('refuses a negative or non-integer budget', () => {
    expect(() => new RenderWorkBudget(-1)).toThrow(/work budget/);
    expect(() => new RenderWorkBudget(1.5)).toThrow(/work budget/);
  });

  it('checks the guard own limit before the render budget', () => {
    const budget = new RenderWorkBudget(100);
    const guard = new WorkGuard('Local', 2, budget);
    guard.add(2);
    expect(() => guard.step()).toThrow('TALA Local work exceeds limit 2');
  });
});
