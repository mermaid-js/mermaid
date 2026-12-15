// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/id.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/id.go (d2 411e9ce52).

/**
 * Go's `layoutgraph.EntityID`, an int64. Ids take part in TALA's orderings and are written to
 * its graph JSON, so they are exact.
 *
 * An id is a `number` when it is a safe integer and a `bigint` otherwise, never both for one
 * value. The adapter's ids are small numbers. Only ids that TALA draws from its random stream
 * (cluster and sequence vessels, `Int63`) are beyond 2^53. Make an id with `entityId`, compare
 * two with `===`, and order them with `compareEntityIds` (or `<`, which JavaScript defines
 * exactly between a number and a bigint). Id 0 is the root: the container of top-level nodes.
 */
export type EntityId = number | bigint;

/** The id of the root container, and of an edge whose id is unset. */
export const ROOT_ID = 0;

/** The one representation of an int64 value: a number when that is exact, else a bigint. */
export function entityId(value: number | bigint): EntityId {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new RangeError(`entity id ${value} is not exact`);
    return value;
  }
  return value >= Number.MIN_SAFE_INTEGER && value <= Number.MAX_SAFE_INTEGER
    ? Number(value)
    : value;
}

/** Go's `cmp.Compare` on two ids. */
export function compareEntityIds(a: EntityId, b: EntityId): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}
