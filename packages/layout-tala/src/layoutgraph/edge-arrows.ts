// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/edge.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/edge.go and
// hierarchy_access.go (d2 411e9ce52): the questions an edge answers about its arrowheads and
// its table columns.

import { NO_ARROWHEAD } from './edge-style.ts';
import type { Edge } from './edge.ts';
import type { Node } from './node.ts';

/** Go's `(*Edge).HasSourceArrow`. */
export function hasSourceArrow(edge: Edge): boolean {
  return edge.sourceArrowhead !== '' && edge.sourceArrowhead !== NO_ARROWHEAD;
}

/** Go's `(*Edge).HasTargetArrow`. */
export function hasTargetArrow(edge: Edge): boolean {
  return edge.targetArrowhead !== '' && edge.targetArrowhead !== NO_ARROWHEAD;
}

/** Go's `(*Edge).IsDirected`: an arrow at one end only. */
export function isDirected(edge: Edge): boolean {
  return hasSourceArrow(edge) !== hasTargetArrow(edge);
}

/**
 * Go's `(*Edge).DirectedEndpoints`: the semantic source and target of a directed edge. A
 * source-arrow-only edge points from `to` to `from`.
 */
export function directedEndpoints(edge: Edge): { from: Node; to: Node } | undefined {
  if (!isDirected(edge)) return undefined;
  if (hasSourceArrow(edge)) return { from: edge.to, to: edge.from };
  return { from: edge.from, to: edge.to };
}

/** Go's `(*Edge).IsBetweenTableColumns`. */
export function isBetweenTableColumns(edge: Edge): boolean {
  return edge.fromTableColumnIndex !== undefined && edge.toTableColumnIndex !== undefined;
}

/** Go's `(*Edge).HasTableColumn`. */
export function hasTableColumn(edge: Edge): boolean {
  return edge.fromTableColumnIndex !== undefined || edge.toTableColumnIndex !== undefined;
}

/**
 * Go's `(*Edge).HasLargeArrowheadLabel`: an arrowhead label longer than three bytes. Go's
 * `len` counts UTF-8 bytes.
 */
export function hasLargeArrowheadLabel(edge: Edge): boolean {
  return (
    (edge.sourceArrowheadLabel !== undefined && utf8Length(edge.sourceArrowheadLabel.text) > 3) ||
    (edge.targetArrowheadLabel !== undefined && utf8Length(edge.targetArrowheadLabel.text) > 3)
  );
}

/** Go's `len` of a string: its length in UTF-8 bytes. */
export function utf8Length(text: string): number {
  let length = 0;
  for (const char of text) {
    const code = char.codePointAt(0) as number;
    if (code < 0x80) length += 1;
    else if (code < 0x800) length += 2;
    else if (code < 0x10000) length += 3;
    else length += 4;
  }
  return length;
}
