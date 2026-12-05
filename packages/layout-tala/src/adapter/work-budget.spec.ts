// Mermaid's own code, under the MIT License: see the NOTICE file.

// D851 (#1517): every TALA work guard type charges the shared render-wide work budget without
// double-counting, and exhaustion throws RenderWorkBudgetError even when a local exhaustion
// sentinel is set.
import { describe, expect, it } from 'vitest';
import { LabelPlacementWorkGuard } from '../labeling/guard.ts';
import { OptimizationWorkGuard } from '../limits/optimization.ts';
import { RenderWorkBudget, RenderWorkBudgetError, WorkGuard } from '../limits/work.ts';
import { defaultOVGBuildLimits, OVGBuildGuard } from '../routing/ovg-resource.ts';
import {
  MAX_ROUTE_SEARCH_WORK_UNITS,
  RouteSearchWorkGuard,
} from '../routing/route-search-guard.ts';
import { MAX_EDGE_ROUTING_STAGE_WORK_UNITS, RouteWorkGuard } from '../routing/route-stage-guard.ts';

describe('shared RenderWorkBudget across all TALA guard types (D851)', () => {
  it('charges WorkGuard, OptimizationWorkGuard, RouteWorkGuard, RouteSearchWorkGuard, OVGBuildGuard and LabelPlacementWorkGuard into one account without double counting', () => {
    const budget = new RenderWorkBudget(100);

    const work = new WorkGuard('Transactions', 1000, budget);
    work.add(10);

    const opt = new OptimizationWorkGuard('LocalOptimize', 1000, budget);
    opt.add(15);

    const routeStage = new RouteWorkGuard('EdgeRouting', MAX_EDGE_ROUTING_STAGE_WORK_UNITS, budget);
    routeStage.add(5);

    // OVGBuildGuard charges through routeStage (live aggregate): must count once, not twice.
    const ovg = new OVGBuildGuard(defaultOVGBuildLimits(), routeStage);
    ovg.stepN(20);

    // RouteSearchWorkGuard with default limits defers aggregate flush to finish(), yet charges
    // the render budget live and does not double-charge on finish().
    const search = new RouteSearchWorkGuard('direct', MAX_ROUTE_SEARCH_WORK_UNITS, routeStage);
    expect(search.deferAggregate).toBe(true);
    search.stepN(12);
    search.step();
    search.add(7);
    expect(budget.used).toBe(10 + 15 + 5 + 20 + 20);
    search.finish();
    expect(routeStage.used).toBe(5 + 20 + 20);
    expect(budget.used).toBe(70);

    // LabelPlacementWorkGuard and its copy() share the same render budget.
    const labels = new LabelPlacementWorkGuard('PlaceLabels', 1000, budget);
    labels.add(10);
    const repair = labels.copy();
    repair.exhaustion = new Error('optional repair limit');
    repair.add(20);
    expect(budget.used).toBe(100);

    // Next unit from repair throws RenderWorkBudgetError, NOT repair.exhaustion.
    expect(() => repair.step()).toThrow(RenderWorkBudgetError);
  });

  it('aborts a deferred RouteSearchWorkGuard live before finish() when budget runs out', () => {
    const budget = new RenderWorkBudget(25);
    const routeStage = new RouteWorkGuard('EdgeRouting', MAX_EDGE_ROUTING_STAGE_WORK_UNITS, budget);
    const search = new RouteSearchWorkGuard('direct', MAX_ROUTE_SEARCH_WORK_UNITS, routeStage);
    expect(search.deferAggregate).toBe(true);
    search.stepN(25);
    expect(() => search.step()).toThrow(RenderWorkBudgetError);
  });

  it('aborts OVGBuildGuard.stepN cleanly on the render budget limit', () => {
    const budget = new RenderWorkBudget(10);
    const routeStage = new RouteWorkGuard('EdgeRouting', MAX_EDGE_ROUTING_STAGE_WORK_UNITS, budget);
    const ovg = new OVGBuildGuard(defaultOVGBuildLimits(), routeStage);
    expect(() => ovg.stepN(11)).toThrow(RenderWorkBudgetError);
  });
});
