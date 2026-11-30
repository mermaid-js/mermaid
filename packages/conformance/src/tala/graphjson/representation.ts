// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/graphjson/representation.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/graphjson/representation.go (d2 411e9ce52):
// TALA's graph JSON, the format of the goldens and of the oracle's input. Test-only: the
// engine never reads or writes it (the spec's "no serialization on the runtime path").
//
// The key names are Go's: the fields with a `json` tag are camelCase, the others keep Go's
// field name (`CellSize`, `Nodes`, `Text`). A field Go marks `omitempty` is optional here.

import type { EntityId } from '@mermaid-js/layout-tala/layoutgraph';

export interface SerializedLabel {
  Text: string;
  Position: string;
  Width: number;
  Height: number;
}

export interface SerializedIcon {
  Position: string;
}

export interface SerializedPoint {
  x: number;
  y: number;
}

export interface SerializedScalar {
  value: string;
}

/** The JSON keys of Go's `SerializedStyle`, in Go's order, each beside its `EdgeStyle` field. */
export const STYLE_KEYS = [
  ['opacity', 'opacity'],
  ['stroke', 'stroke'],
  ['fill', 'fill'],
  ['fillPattern', 'fillPattern'],
  ['strokeWidth', 'strokeWidth'],
  ['strokeDash', 'strokeDash'],
  ['borderRadius', 'borderRadius'],
  ['shadow', 'shadow'],
  ['3d', 'threeDee'],
  ['multiple', 'multiple'],
  ['font', 'font'],
  ['fontSize', 'fontSize'],
  ['fontColor', 'fontColor'],
  ['animated', 'animated'],
  ['bold', 'bold'],
  ['italic', 'italic'],
  ['underline', 'underline'],
  ['filled', 'filled'],
  ['doubleBorder', 'doubleBorder'],
  ['textTransform', 'textTransform'],
] as const;

export type SerializedStyle = Partial<Record<(typeof STYLE_KEYS)[number][0], SerializedScalar>>;

export interface SerializedStepPaint {
  order: number;
  zIndex?: number;
  opaque?: boolean;
}

export interface SerializedNode {
  id: EntityId;
  d2id?: string;
  isInvisible?: boolean;
  width: number;
  height: number;
  topLeft: SerializedPoint | null;
  fixedTopLeft?: SerializedPoint;
  desiredWidth?: number;
  desiredHeight?: number;
  nears?: EntityId[];
  /** TALA's own input files write `null` for a node without one. */
  fontSize?: number | null;
  shapeType: string;
  label?: SerializedLabel;
  icon?: SerializedIcon;
  numColumns?: number;
  is3D?: boolean;
  isMultiple?: boolean;
  forceHierarchy?: boolean;
  stepPaint?: SerializedStepPaint;
}

export interface SerializedEdge {
  id: EntityId;
  /** The edge's own id when `id` is a reference made up for an edge whose id is unset. */
  originalId?: EntityId;
  d2id?: string;
  from: EntityId;
  isInvisible?: boolean;
  to: EntityId;
  /** Go always writes the next four. TALA's own input files leave some of them out. */
  points?: SerializedPoint[];
  minWidth?: number;
  minHeight?: number;
  labelPercentage?: number;
  label?: SerializedLabel;
  fromTableColumnIndex?: number;
  toTableColumnIndex?: number;
  style?: SerializedStyle;
  reversedForLayout?: boolean;
  keepExplicit?: boolean;
  sourceArrowhead: string;
  targetArrowhead: string;
  sourceArrowheadLabel?: SerializedLabel;
  targetArrowheadLabel?: SerializedLabel;
}

export interface SerializedEdgeAbduction {
  Edge: EntityId;
  OriginallyFromNode: EntityId;
  OriginallyToNode: EntityId;
  CurrentFromNode: EntityId;
  CurrentToNode: EntityId;
}

export interface SerializedCluster {
  Nodes: EntityId[];
  Arrangement: string;
  DesiredArrangement: string;
  EdgeAbductions: SerializedEdgeAbduction[] | null;
  Container: EntityId;
  FixedSize: boolean;
  Padding: number;
}

export interface SerializedSequence {
  Nodes: EntityId[];
  EdgeAbductions: SerializedEdgeAbduction[] | null;
  Container: EntityId;
}

export interface SerializedTree {
  Node: SerializedNode;
  Children: SerializedTree[] | null;
  SentinelEdge: SerializedEdge;
  Orientation: number;
}

export interface SerializedHierarchy {
  /** The level of each member, by node id. */
  Levels: Record<string, number>;
}

/** A JSON object keyed by entity id, as Go writes a `map[int64]…`. The root is `"0"`. */
export type ById<T> = Record<string, T>;

export interface SerializedGraph {
  nodes: SerializedNode[];
  edges: SerializedEdge[];
  /** Go always writes it and the three costs. TALA's own input files leave some of them out. */
  CellSize?: number;
  isRootHierarchy?: boolean;
  containers: ById<EntityId[]> | null;
  hubs?: ById<EntityId[]>;
  clusters?: ById<SerializedCluster>;
  sequences?: ById<SerializedSequence>;
  clusterVessels?: ById<SerializedNode>;
  sequenceVessels?: ById<SerializedNode>;
  trees?: ById<SerializedTree[]>;
  hierarchies?: SerializedHierarchy[];
  directions?: ById<string>;
  crossingCost?: number;
  turnCost?: number;
  nonCenterPortCost?: number;
}
