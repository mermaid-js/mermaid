// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/route_search_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/route_search_guard.go (d2 411e9ce52):
// the work guard of one route flavor (`routeSearchWorkGuard`), its limits, and the guarded
// hierarchy walks of route search (`routeSearchIsDescendantOf`, `routeSearchHasFixedAncestor`,
// `fixedOverlapsForRoute`).
//
// Go's guard polls its context every `routeSearchContextCheckStride` units and `bind`s a
// worker context; the port has no context, so neither exists and `check` is gone. The
// telemetry (`SearchTelemetry`, `WithSearchTelemetry`) only records each flavor's total for
// calibration runs and is not ported: `used` is the same total.

import { boxesOverlap } from '../geo/box.ts';
import { WorkLimitError } from '../limits/work.ts';
import type { Node } from '../layoutgraph/node.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { RouteSearchBudget } from './ovg-crossing-index.ts';
import type { WorkBudget } from './work.ts';

/** Go's `maxRouteSearchFlavors`: the most flavor routers one routing call declares. */
export const MAX_ROUTE_SEARCH_FLAVORS = 3;

/** Go's `maxRouteSearchWorkUnits` (`MaxSearchWorkUnits`): one flavor's budget. */
export const MAX_ROUTE_SEARCH_WORK_UNITS = 120_000_000;

/**
 * Go's `errRouteSearchWorkLimit`: a flavor used more than its budget. The message is Go's, as
 * `fmt.Errorf("%w: …")` makes it. It is a `WorkLimitError`, so a run that ends with it falls
 * back to `layered` with `TALA_WORK_LIMIT`.
 */
export class RouteSearchWorkLimitError extends WorkLimitError {
  constructor(detail: string, limit: number) {
    super('EdgeRouting', limit);
    this.name = 'RouteSearchWorkLimitError';
    this.message = `TALA route-search work limit exceeded: ${detail}`;
  }
}

/**
 * The aggregate `deferAggregate` asks for: Go's `routeWorkGuard` with the default stage limit
 * (`RouteWorkGuard` of route-stage-guard.ts says so with `defersSearchWork` and owns the live
 * render-budget charge and deferred stage flush protocol of D851).
 */
export interface DeferrableAggregate extends WorkBudget {
  readonly defersSearchWork: boolean;
  chargeDeferred?(units: number): void;
  flushDeferred?(units: number): void;
}

function isDeferrable(aggregate: WorkBudget | undefined): aggregate is DeferrableAggregate {
  return (aggregate as Partial<DeferrableAggregate> | undefined)?.defersSearchWork === true;
}

/**
 * Go's `routeSearchWorkGuard`. `aggregate` is the routing stage's guard, which Go finds in the
 * context: every unit is charged there too. When that is the stage guard with its default
 * limit and this guard has the default flavor limit, Go defers the aggregate's charge to
 * `finish` (`deferAggregate`); the aggregate's `chargeDeferred` / `flushDeferred` hooks keep
 * any render-wide budget charged live without double-counting at `finish` (D851).
 */
export class RouteSearchWorkGuard implements RouteSearchBudget {
  readonly flavor: string;
  readonly limit: number;
  readonly aggregate: WorkBudget | undefined;
  readonly deferAggregate: boolean;
  private readonly deferredAggregate: DeferrableAggregate | undefined;
  used = 0;
  private aggregateCharged = 0;

  /** Go's `newRouteSearchWorkGuard`. */
  constructor(flavor: string, limit: number, aggregate?: WorkBudget) {
    this.flavor = flavor;
    this.limit = limit;
    this.aggregate = aggregate;
    if (isDeferrable(aggregate) && limit === MAX_ROUTE_SEARCH_WORK_UNITS) {
      this.deferAggregate = true;
      this.deferredAggregate = aggregate;
    } else {
      this.deferAggregate = false;
      this.deferredAggregate = undefined;
    }
  }

  private exceeded(): RouteSearchWorkLimitError {
    return new RouteSearchWorkLimitError(
      `TALA EdgeRouting flavor ${this.flavor} work exceeds limit ${this.limit}`,
      this.limit
    );
  }

  private get liveAggregate(): WorkBudget | undefined {
    return this.deferAggregate ? undefined : this.aggregate;
  }

  /** Go's `step`. */
  step(): void {
    if (this.used >= this.limit) throw this.exceeded();
    this.used++;
    this.liveAggregate?.add(1);
    this.deferredAggregate?.chargeDeferred?.(1);
  }

  /**
   * Go's `stepN`: `n` units exactly as `n` steps would charge them; on exhaustion `used` is
   * left at the limit. With a live aggregate the steps are literal, as in Go.
   */
  stepN(n: number): void {
    if (n <= 0) return;
    if (this.liveAggregate !== undefined) {
      for (let i = 0; i < n; i++) this.step();
      return;
    }
    const room = this.used >= this.limit ? 0 : this.limit - this.used;
    if (room < n) {
      this.used += room;
      this.deferredAggregate?.chargeDeferred?.(room);
      throw this.exceeded();
    }
    this.used += n;
    this.deferredAggregate?.chargeDeferred?.(n);
  }

  /** Go's `add`: a batch that does not fit is refused and not counted. */
  add(units: number): void {
    if (this.used > this.limit || units > this.limit - this.used) throw this.exceeded();
    this.used += units;
    this.liveAggregate?.add(units);
    this.deferredAggregate?.chargeDeferred?.(units);
  }

  /** How many units `add` would still accept. */
  remaining(): number {
    return this.used >= this.limit ? 0 : this.limit - this.used;
  }

  /** Go's `reserveProduct`. */
  reserveProduct(a: number, b: number): void {
    const product = a * b;
    if (!Number.isSafeInteger(product)) {
      throw new RouteSearchWorkLimitError('route-search work arithmetic overflow', this.limit);
    }
    this.add(product);
  }

  /** Go's `reserveSum`. */
  reserveSum(a: number, b: number): void {
    const sum = a + b;
    if (!Number.isSafeInteger(sum)) {
      throw new RouteSearchWorkLimitError('route-search work arithmetic overflow', this.limit);
    }
    this.add(sum);
  }

  /** Go's `reserveSort`: one step for fewer than two values, else n times the levels of n-1. */
  reserveSort(length: number): void {
    if (length < 2) {
      this.step();
      return;
    }
    let levels = 0;
    for (let remaining = length - 1; remaining > 0; remaining = Math.floor(remaining / 2)) {
      levels++;
    }
    this.reserveProduct(length, levels);
  }

  /** Go's `finish`: charges the deferred work to the aggregate. */
  finish(): void {
    if (this.deferAggregate && this.used !== this.aggregateCharged) {
      const pending = this.used - this.aggregateCharged;
      if (this.deferredAggregate?.flushDeferred !== undefined) {
        this.deferredAggregate.flushDeferred(pending);
      } else {
        this.aggregate?.add(pending);
      }
      this.aggregateCharged = this.used;
    }
  }
}

/**
 * Go's `routeSearchIsDescendantOf`: `maybeDescendant` is `maybeAncestor` or below it, through
 * containers and the vessels of clusters and sequences; one step per level. `undefined` is
 * the root.
 */
export function routeSearchIsDescendantOf(
  guard: WorkBudget,
  maybeDescendant: Node | undefined,
  maybeAncestor: Node | undefined
): boolean {
  // Go's switch: the container, else the cluster's vessel, else the sequence's.
  const up = (n: Node): Node | undefined => n.container ?? n.cluster?.vessel ?? n.sequence?.vessel;
  for (let current = maybeDescendant; ; ) {
    guard.step();
    if (current === maybeAncestor) return true;
    if (current === undefined) return false;
    const next = up(current);
    if (next === undefined) return maybeAncestor === undefined;
    current = next;
  }
}

/** Go's `routeSearchHasFixedAncestor`: the node or an owning container is pinned. */
export function routeSearchHasFixedAncestor(guard: WorkBudget, node: Node | undefined): boolean {
  for (let current = node; current !== undefined; current = owningContainer(current)) {
    guard.step();
    if (current.fixedTopLeft !== undefined) return true;
  }
  return false;
}

function firstOverlap(
  guard: WorkBudget,
  node: Node,
  nodes: readonly Node[],
  overlaps: Set<Node>
): void {
  for (const other of nodes) {
    guard.step();
    const nodeBelowOther = routeSearchIsDescendantOf(guard, node, other);
    const otherBelowNode = routeSearchIsDescendantOf(guard, other, node);
    if (node === other || nodeBelowOther || otherBelowNode) continue;
    if (boxesOverlap(node, other)) {
      overlaps.add(node);
      if (routeSearchHasFixedAncestor(guard, other)) overlaps.add(other);
      return;
    }
  }
}

/**
 * Go's `fixedOverlapsForRoute`: the pinned nodes (or nodes in pinned containers) that overlap
 * another node, and those others when they are pinned too.
 */
export function fixedOverlapsForRoute(nodes: readonly Node[], guard: WorkBudget): Set<Node> {
  const fixedNodes: Node[] = [];
  for (const node of nodes) {
    guard.step();
    if (routeSearchHasFixedAncestor(guard, node)) fixedNodes.push(node);
  }
  const overlaps = new Set<Node>();
  for (const node of fixedNodes) {
    guard.step();
    if (overlaps.has(node)) continue;
    firstOverlap(guard, node, nodes, overlaps);
  }
  return overlaps;
}
