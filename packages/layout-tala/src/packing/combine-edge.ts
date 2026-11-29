// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/combine.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/combine.go (d2 411e9ce52): the edge
// half of `CombineSubgraphs`' rollback: `exactSliceSnapshot`, `captureExactSlice`,
// `combineEdgeSnapshot`, `captureCombineEdge` and their `restore` methods.

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Label } from '../layoutgraph/label.ts';
import { packingSnapshotPointer } from './snapshot.ts';
import type { PackingPointerSnapshot } from './snapshot.ts';

/**
 * Go's `exactSliceSnapshot`: the array and its elements. A JavaScript array has no spare
 * capacity, so Go's copy of `values[:cap(values)]` is a copy of its elements (D777).
 */
export class ExactSliceSnapshot<V> {
  private readonly backing: V[];

  constructor(private readonly original: V[]) {
    this.backing = [...original];
  }

  /** Go's `restore`: the same array, with its elements (and length) as captured. */
  restore(): V[] {
    this.original.length = this.backing.length;
    for (let i = 0; i < this.backing.length; i++) this.original[i] = this.backing[i] as V;
    return this.original;
  }
}

/**
 * Go's `combineEdgeSnapshot`. Go also snapshots the `*string` id and the `*int` column
 * indices; they are plain values here, kept by the copy of the record (`value`).
 */
export interface CombineEdgeSnapshot {
  value: Edge;
  points: ExactSliceSnapshot<Point>;
  pointValues: PackingPointerSnapshot<Point>[];
  label: PackingPointerSnapshot<Label>;
  sourceArrowheadLabel: PackingPointerSnapshot<Label>;
  targetArrowheadLabel: PackingPointerSnapshot<Label>;
}

/** Go's `captureCombineEdge`. */
export function captureCombineEdge(edge: Edge): CombineEdgeSnapshot {
  return {
    value: { ...edge },
    points: new ExactSliceSnapshot(edge.points),
    pointValues: edge.points.map((point) => packingSnapshotPointer(point)),
    label: packingSnapshotPointer(edge.label),
    sourceArrowheadLabel: packingSnapshotPointer(edge.sourceArrowheadLabel),
    targetArrowheadLabel: packingSnapshotPointer(edge.targetArrowheadLabel),
  };
}

/** Go's `(combineEdgeSnapshot).restore`: the record, its labels and its route as captured. */
export function restoreCombineEdge(snapshot: CombineEdgeSnapshot, edge: Edge): void {
  snapshot.label.restore();
  snapshot.sourceArrowheadLabel.restore();
  snapshot.targetArrowheadLabel.restore();
  for (const point of snapshot.pointValues) point.restore();
  const originalPoints = snapshot.points.restore();
  Object.assign(edge, snapshot.value);
  edge.points = originalPoints;
  edge.label = snapshot.label.pointer;
  edge.sourceArrowheadLabel = snapshot.sourceArrowheadLabel.pointer;
  edge.targetArrowheadLabel = snapshot.targetArrowheadLabel.pointer;
}
