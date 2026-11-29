// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/label.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/label.go and icon.go
// (d2 411e9ce52).

import { positionFromString, positionString } from '../label/position.ts';
import type { Position } from '../label/position.ts';

/** Go's `layoutgraph.Label`: the label of a node or an edge. */
export interface Label {
  text: string;
  position: Position;
  width: number;
  height: number;
  /** Go's unexported `positionFixed`: the caller gave the position, so placement keeps it. */
  positionFixed: boolean;
}

/** Go's `layoutgraph.Icon`: where a node's icon sits. */
export interface Icon {
  position: Position;
  /** Go's unexported `positionFixed`. */
  positionFixed: boolean;
}

/** Go's `copyLabelRecord` (clone.go): a copy that is not fixed. */
export function copyLabel(source: Label | undefined): Label | undefined {
  if (source === undefined) return undefined;
  return {
    text: source.text,
    position: positionFromString(positionString(source.position)),
    width: source.width,
    height: source.height,
    positionFixed: false,
  };
}

/** Go's `copyIconRecord` (clone.go). */
export function copyIcon(source: Icon | undefined): Icon | undefined {
  if (source === undefined) return undefined;
  return { position: positionFromString(positionString(source.position)), positionFixed: false };
}
