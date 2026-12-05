// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/snapshot.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/snapshot.go (d2 411e9ce52): the
// snapshots a route stage's rollback restores (`pointerSnapshot`, `exactSliceSnapshot`,
// `edgeSnapshot`).
//
// Go copies a whole `Edge` struct and the values behind its pointers. Here an edge is one
// object: its fields are copied, the style record too (Go's `EdgeStyle` is a value), and the
// point and label objects keep their identity, with their values copied, as Go's pointers do.

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Label } from '../layoutgraph/label.ts';

/** Go's `pointerSnapshot`: an object and a copy of its fields. */
export interface PointerSnapshot<T extends object> {
  readonly pointer: T | undefined;
  readonly value: T | undefined;
}

/** Go's `snapshotPointer`. */
export function snapshotPointer<T extends object>(pointer: T | undefined): PointerSnapshot<T> {
  if (pointer === undefined) return { pointer: undefined, value: undefined };
  return { pointer, value: { ...pointer } };
}

/** Go's `(pointerSnapshot).restore`: puts the fields back and returns the same object. */
export function restorePointer<T extends object>(snapshot: PointerSnapshot<T>): T | undefined {
  if (snapshot.pointer === undefined || snapshot.value === undefined) return undefined;
  Object.assign(snapshot.pointer, snapshot.value);
  return snapshot.pointer;
}

/** Go's `exactSliceSnapshot`: an array and its elements (an array has no spare capacity, D777). */
export interface ExactSliceSnapshot<V> {
  readonly original: V[];
  readonly backing: readonly V[];
}

/** Go's `(exactSliceSnapshot).restore`: the same array with its elements back. */
export function restoreSlice<V>(snapshot: ExactSliceSnapshot<V>): V[] {
  // Assigned element by element: a spread into `splice` overflows the call stack on a long
  // route (from about 125,000 elements), and a stage may hold up to a million route points.
  const { original, backing } = snapshot;
  original.length = backing.length;
  for (let i = 0; i < backing.length; i++) original[i] = backing[i] as V;
  return original;
}

/** Go's `edgeSnapshot`. */
export interface EdgeSnapshot {
  readonly value: Edge;
  readonly points: ExactSliceSnapshot<Point>;
  readonly pointValues: readonly PointerSnapshot<Point>[];
  readonly label: PointerSnapshot<Label>;
  readonly sourceArrowheadLabel: PointerSnapshot<Label>;
  readonly targetArrowheadLabel: PointerSnapshot<Label>;
}

/** The snapshot `captureRouteMutations` takes of one edge (Go builds it inline). */
export function snapshotEdge(edge: Edge): EdgeSnapshot {
  return {
    value: { ...edge, style: { ...edge.style } },
    points: { original: edge.points, backing: [...edge.points] },
    pointValues: edge.points.map((point) => snapshotPointer(point)),
    label: snapshotPointer(edge.label),
    sourceArrowheadLabel: snapshotPointer(edge.sourceArrowheadLabel),
    targetArrowheadLabel: snapshotPointer(edge.targetArrowheadLabel),
  };
}

/** Go's `(edgeSnapshot).restore`. */
export function restoreEdge(snapshot: EdgeSnapshot, edge: Edge): void {
  restorePointer(snapshot.label);
  restorePointer(snapshot.sourceArrowheadLabel);
  restorePointer(snapshot.targetArrowheadLabel);
  for (const point of snapshot.pointValues) restorePointer(point);
  const originalPoints = restoreSlice(snapshot.points);
  Object.assign(edge, snapshot.value, { style: { ...snapshot.value.style } });
  edge.points = originalPoints;
  edge.label = snapshot.label.pointer;
  edge.sourceArrowheadLabel = snapshot.sourceArrowheadLabel.pointer;
  edge.targetArrowheadLabel = snapshot.targetArrowheadLabel.pointer;
}
