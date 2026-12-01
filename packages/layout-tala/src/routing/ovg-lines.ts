// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_lines.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_lines.go (d2 411e9ce52):
// `ovgLineGroups` and `groupCounted`, which group connectNodes' nodes by line as Go's
// float-keyed maps did, and `sortSliceExact`. Go pools the grouping buffers across builds
// (`ovgLineScratchPool`); the port allocates them per build, which no one can observe.

import { pdqsort } from '../go-sort/pdqsort.ts';
import type { OVGNode } from './ovg-node.ts';

/**
 * Go's `ovgLineGroups`: connectNodes' lines in the order it connects them, ascending by
 * position (NaN first), each with its nodes in `ovg.nodes` order.
 */
export interface OVGLineGroups {
  readonly positions: number[];
  readonly lines: OVGNode[][];
}

interface Line {
  /** The last coordinate assigned to the key, as a float-keyed map keeps it. */
  position: number;
  nodes: OVGNode[];
}

/**
 * Go's `groupCounted`: the nodes by x (vertical lines) or by y (horizontal lines). As in a Go
 * map, -0 and +0 share a line. A NaN line is empty, as Go's map lookup of a NaN finds nothing.
 */
export function groupLines(eligible: readonly OVGNode[], byY: boolean): OVGLineGroups {
  const index = new Map<number, Line>();
  const known: Line[] = [];
  for (const node of eligible) {
    const coordinate = byY ? node.point.y : node.point.x;
    let line = Number.isNaN(coordinate) ? undefined : index.get(coordinate);
    if (line === undefined) {
      line = { position: coordinate, nodes: [] };
      known.push(line);
      if (!Number.isNaN(coordinate)) index.set(coordinate, line);
    }
    line.position = coordinate;
    if (!Number.isNaN(coordinate)) line.nodes.push(node);
  }
  const order = known.map((_, i) => i);
  pdqsort(order, (a, b) => {
    const x = (known[a] as Line).position;
    const y = (known[b] as Line).position;
    if (x < y || (Number.isNaN(x) && !Number.isNaN(y))) return true;
    if (y < x || (Number.isNaN(y) && !Number.isNaN(x))) return false;
    return a < b;
  });
  return {
    positions: order.map((i) => (known[i] as Line).position),
    lines: order.map((i) => (known[i] as Line).nodes),
  };
}

/**
 * Go's `sortSliceExact`: `sort.Slice(s, less)`, which runs the same sort as `slices.SortFunc`
 * with a comparison consulted only as "less".
 */
export function sortSliceExact<T>(s: T[], less: (a: T, b: T) => boolean): void {
  pdqsort(s, less);
}
