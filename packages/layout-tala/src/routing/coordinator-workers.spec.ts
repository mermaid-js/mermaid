// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/route_flavor_worker_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/route_flavor_worker_test.go and
// `TestRouteFlavorCountBoundsWholeOperation` of route_search_resource_test.go (d2 411e9ce52).
//
// Go's workers are goroutines; under `scheduler.none`, and in the port, they run one after
// another. So `TestRouteFlavorPanicCancelsAndDrainsWorkers`, which Go skips without a
// scheduler, has no counterpart. After a worker that throws, the port runs no later worker;
// Go under `scheduler.none` runs them to their end and then returns the same error, the panic
// of the lowest declared index. coordinator-workers.ts says why nothing else can be seen.
import { describe, expect, it } from 'vitest';
import { InvariantError } from '../invariant/errors.ts';
import {
  DEFAULT_FLAVOR,
  LONGEST_TO_SHORTEST,
  SHORTEST_TO_LONGEST,
  TOP_DOWN_LEFT_RIGHT,
} from './coordinator-flavors.ts';
import type { GenerateRouteResponse, RouteGenerationFlavor } from './coordinator-flavors.ts';
import {
  generateRouteFlavorResponsesWith,
  successfulRouteFlavorResponses,
} from './coordinator-workers.ts';
import type { RouteFlavorWorker } from './coordinator-workers.ts';
import { RoutingError } from './errors.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import { RouteSearchWorkLimitError } from './route-search-guard.ts';
import { RouteStageWorkLimitError } from './route-stage-guard.ts';

/** Go's `routeFlavorTestRouters`: routers that are only their flavor. */
function testRouters(...extra: RouteGenerationFlavor[]): OVGEdgeRouter[] {
  return [SHORTEST_TO_LONGEST, LONGEST_TO_SHORTEST, DEFAULT_FLAVOR, ...extra].map(
    (flavor) => ({ flavor }) as OVGEdgeRouter
  );
}

function response(partial: Partial<GenerateRouteResponse>): GenerateRouteResponse {
  return {
    routes: undefined,
    distance: 0,
    err: undefined,
    flavor: DEFAULT_FLAVOR,
    work: undefined,
    ...partial,
  };
}

const thrownBy = (run: () => unknown): Error => {
  try {
    run();
  } catch (error) {
    return error as Error;
  }
  throw new Error('nothing was thrown');
};

describe('route flavor workers', () => {
  it('a worker that throws ends the attempt, whatever the others do (TestRouteFlavorPanicIsFatalDespiteSuccess)', () => {
    let formatted = false;
    class SensitivePanic extends Error {
      override toString(): string {
        formatted = true;
        return 'sensitive payload\ngoroutine 1 [running]:';
      }
    }
    const worker: RouteFlavorWorker = (router) => {
      if (router.flavor === SHORTEST_TO_LONGEST) throw new SensitivePanic('sensitive payload');
      return response({ distance: 1 });
    };
    const error = thrownBy(() => generateRouteFlavorResponsesWith(testRouters(), false, worker));
    expect(error).toBeInstanceOf(InvariantError);
    expect(error.message).toContain('ShortestToLongest');
    expect(error.message).not.toContain('sensitive payload');
    expect(formatted).toBe(false);
    // The payload is kept as the cause, outside the message.
    expect(error.cause).toBeInstanceOf(SensitivePanic);
  });

  it('names the first declared flavor when every worker throws (TestAllRouteFlavorPanicsAreFatal)', () => {
    const worker: RouteFlavorWorker = (router) => {
      throw new Error(`panic from ${router.flavor}`);
    };
    const error = thrownBy(() => generateRouteFlavorResponsesWith(testRouters(), false, worker));
    expect(error).toBeInstanceOf(InvariantError);
    expect(error.message).toContain('edge routing flavor ShortestToLongest violated an invariant');
    expect(error.message).not.toContain('panic from');
  });

  it('a flavor may fail while others succeed (TestRouteFlavorOrdinaryFailureAllowsSuccessfulFallback)', () => {
    const wantErr = new RoutingError('shortest failed');
    const worker: RouteFlavorWorker = (router) =>
      router.flavor === SHORTEST_TO_LONGEST
        ? response({ err: wantErr })
        : // The coordinator owns the flavor, whatever the worker answers.
          response({ distance: 42, flavor: TOP_DOWN_LEFT_RIGHT });
    const responses = generateRouteFlavorResponsesWith(testRouters(), false, worker);
    const successful = successfulRouteFlavorResponses(responses);
    expect(successful.has(SHORTEST_TO_LONGEST)).toBe(false);
    for (const flavor of [LONGEST_TO_SHORTEST, DEFAULT_FLAVOR]) {
      expect(successful.get(flavor)?.distance).toBe(42);
    }
  });

  it("the stage's budget fails the attempt even when a flavor succeeded (TestRouteFlavorAggregateFailureRejectsSuccessfulFallback)", () => {
    const responses = [
      response({
        flavor: SHORTEST_TO_LONGEST,
        err: new RouteStageWorkLimitError('EdgeRouting', 1),
      }),
      response({ flavor: LONGEST_TO_SHORTEST, distance: 42 }),
      response({ flavor: DEFAULT_FLAVOR, distance: 43 }),
    ];
    expect(() => successfulRouteFlavorResponses(responses)).toThrow(RouteStageWorkLimitError);
  });

  it('when every flavor fails, the first declared flavor’s error is thrown (TestAllRouteFlavorFailuresUseDeclaredOrder)', () => {
    const errors = new Map<RouteGenerationFlavor, Error>([
      [SHORTEST_TO_LONGEST, new RoutingError('shortest failed')],
      [LONGEST_TO_SHORTEST, new RoutingError('longest failed')],
      [DEFAULT_FLAVOR, new RoutingError('default failed')],
    ]);
    const worker: RouteFlavorWorker = (router) => response({ err: errors.get(router.flavor) });
    const responses = generateRouteFlavorResponsesWith(testRouters(), false, worker);
    expect(thrownBy(() => successfulRouteFlavorResponses(responses))).toBe(
      errors.get(SHORTEST_TO_LONGEST)
    );
  });

  it('without any response, an invariant is broken', () => {
    expect(() => successfulRouteFlavorResponses([])).toThrow(InvariantError);
  });

  it('refuses more flavors than the limit before any worker runs (TestRouteFlavorCountBoundsWholeOperation)', () => {
    let ran = false;
    const worker: RouteFlavorWorker = () => {
      ran = true;
      return response({});
    };
    expect(() =>
      generateRouteFlavorResponsesWith(testRouters(TOP_DOWN_LEFT_RIGHT), false, worker)
    ).toThrow(RouteSearchWorkLimitError);
    expect(ran).toBe(false);
  });
});
