// Mermaid's own code, under the MIT License: see the NOTICE file.

// Not from one TALA file: the two pointers of a node that Go's code reads unchecked. Go
// dereferences `node.Graph` and `node.TopLeft` wherever it needs them and panics on a nil one;
// the port throws `GoPanic` there, from these two functions, so that every caller fails the same
// way (#1515: they were copied into each file that needed them).

import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import type { Graph } from './graph.ts';
import type { Node } from './node.ts';

/** The node's graph; Go reads `node.Graph` unchecked. */
export function graphOf(node: Node): Graph {
  const graph = node.graph;
  if (graph === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no graph`);
  return graph;
}

/** The node's top-left corner; Go reads `node.TopLeft` unchecked. */
export function placedTopLeft(node: Node): Point {
  const topLeft = node.topLeft;
  if (topLeft === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no position`);
  return topLeft;
}
