// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/route_search_scratch.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/route_search_scratch.go (d2 411e9ce52):
// the storage of one flavor router's searches: the state of each OVG node, the nodes a search
// touched and the priority queue.
//
// Go keeps the storage in a pool between routing calls (`routeSearchScratchPool`) and carves
// the arrays from it; the pool only saves allocations. Here a router owns its scratch, and
// `carveSearchState` makes fresh arrays where Go carves zeroed ones, so every search sees what
// Go's sees. `releaseRouterScratch` drops the arrays, as Go's release does.

import type { OVGNode } from './ovg-node.ts';
import { PriorityQueue } from './priority-queue.ts';
import type { PriorityQueueEntry } from './priority-queue.ts';

/** Go's `searchNodeContext`: the best known arrival at a node, on each axis. */
export interface SearchNodeContext {
  verticalDistance: number;
  horizontalDistance: number;
  verticalEntry: PriorityQueueEntry | undefined;
  horizontalEntry: PriorityQueueEntry | undefined;
}

/** Go's `routeSearchScratch`, with the router's views of it. */
export interface RouteSearchScratch {
  verticalHops: (OVGNode | undefined)[];
  horizontalHops: (OVGNode | undefined)[];
  nodeContext: (SearchNodeContext | undefined)[];
  touchedNodes: number[];
  readonly queue: PriorityQueue;
}

/** An empty scratch, as a router starts with. */
export function newRouteSearchScratch(): RouteSearchScratch {
  return {
    verticalHops: [],
    horizontalHops: [],
    nodeContext: [],
    touchedNodes: [],
    queue: new PriorityQueue(),
  };
}

/** Go's `clearTouchedState`: clears what the last search touched. */
export function clearTouchedState(scratch: RouteSearchScratch): void {
  for (const i of scratch.touchedNodes) {
    if (i < scratch.nodeContext.length) {
      scratch.verticalHops[i] = undefined;
      scratch.horizontalHops[i] = undefined;
      scratch.nodeContext[i] = undefined;
    }
  }
}

/** Go's `carveSearchState`: unset state arrays of `nodeCount` entries. */
export function carveSearchState(scratch: RouteSearchScratch, nodeCount: number): void {
  const unset = <T>(): (T | undefined)[] => Array.from({ length: nodeCount }, () => undefined);
  scratch.verticalHops = unset();
  scratch.horizontalHops = unset();
  scratch.nodeContext = unset();
}

/** Go's `releaseSearchScratch`: the router does not search again. */
export function releaseSearchScratch(scratch: RouteSearchScratch): void {
  scratch.verticalHops = [];
  scratch.horizontalHops = [];
  scratch.nodeContext = [];
  scratch.touchedNodes = [];
  scratch.queue.release();
}

/** Go's `releaseRouterScratch`. */
export function releaseRouterScratch(routers: readonly { scratch: RouteSearchScratch }[]): void {
  for (const router of routers) releaseSearchScratch(router.scratch);
}
