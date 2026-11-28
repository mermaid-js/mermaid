// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph (d2 411e9ce52), what sequence and
// cluster discovery (#1467) read and change of the layout graph: `IsSequenceStep`, `SameShape`
// and `ConnectionTo` of structure_api.go and node.go; `PlaceVessel`, `PlainCaptionSpacing`,
// `StepDecorationSide`, `StepDecoration` and `(*Node).StepDecorations` of sequence.go;
// `RemoveNode` and `Disconnect` of graph.go; `ClusterArrangement.Flip` of cluster.go.

import type { Box } from '../geo/box.ts';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { getPointOnBox, isOutside } from '../label/geometry.ts';
import { PADDING, positionFromString } from '../label/position.ts';
import type { Position } from '../label/position.ts';
import { iconSize } from '../labelgeom/icon.ts';
import { KIND_TYPES } from '../nodeshape/shape.ts';
import { COLUMN, ROW } from './cluster.ts';
import type { ClusterArrangement } from './cluster.ts';
import type { Edge } from './edge.ts';
import type { Graph } from './graph.ts';
import { adjacent } from './node-geometry.ts';
import { removeEdgeFromNode } from './node.ts';
import type { Node } from './node.ts';
import type { Sequence } from './sequence.ts';

const STEP_KIND = KIND_TYPES.indexOf('Step');

/** Go's `(*Node).IsSequenceStep`: the node's shape kind is a D2 `step`. */
export function isSequenceStep(node: Node | undefined): boolean {
  return node !== undefined && node.shape.kind === STEP_KIND;
}

/**
 * Go's `(*Node).SameShape`: Go compares the shape kinds, so the empty type and `Square` are
 * the same shape.
 */
export function sameShape(node: Node | undefined, other: Node | undefined): boolean {
  return node !== undefined && other !== undefined && node.shape.kind === other.shape.kind;
}

/** Go's `(*Node).ConnectionTo`: the first of the node's edges whose other end is `other`. */
export function connectionTo(node: Node, other: Node): Edge | undefined {
  for (const edge of node.edges) {
    if (adjacent(node, edge) === other) return edge;
  }
  return undefined;
}

/** Go's `(*Graph).RemoveNode`: takes the node out of the graph's node list. */
export function removeNode(graph: Graph, node: Node): void {
  graph.nodes = graph.nodes.filter((n) => n !== node);
}

/** Go's `(*Graph).Disconnect`: takes the edge out of both its nodes and out of the graph. */
export function disconnect(graph: Graph, edge: Edge): void {
  removeEdgeFromNode(edge.from, edge);
  removeEdgeFromNode(edge.to, edge);
  graph.edges = graph.edges.filter((e) => e !== edge);
}

/** Go's `ClusterArrangement.Flip`: a row becomes a column, anything else a row. */
export function flipArrangement(arrangement: ClusterArrangement): ClusterArrangement {
  return arrangement === ROW ? COLUMN : ROW;
}

/**
 * Go's `(*Sequence).PlaceVessel`: puts the vessel at the top-left of its steps, once every step
 * is placed.
 */
export function placeSequenceVessel(sequence: Sequence): void {
  const topLeft = newPoint(Infinity, Infinity);
  for (const node of sequence.nodes) {
    if (node.topLeft === undefined) return;
    topLeft.x = Math.min(topLeft.x, node.topLeft.x);
    topLeft.y = Math.min(topLeft.y, node.topLeft.y);
  }
  sequence.vessel.topLeft = topLeft;
}

/**
 * Go's `PlainCaptionSpacing`: SVG collapses repeated whitespace; the measured text box can
 * then include a substantial span that contains no visible glyph.
 */
export function plainCaptionSpacing(text: string): boolean {
  return goTrimSpace(text) === text && !text.includes('  ') && !/[\r\n\t]/.test(text);
}

const SIDES: readonly [Orientation, readonly string[]][] = [
  [Orientation.Top, ['OUTSIDE_TOP_LEFT', 'OUTSIDE_TOP_CENTER', 'OUTSIDE_TOP_RIGHT']],
  [Orientation.Bottom, ['OUTSIDE_BOTTOM_LEFT', 'OUTSIDE_BOTTOM_CENTER', 'OUTSIDE_BOTTOM_RIGHT']],
  [Orientation.Left, ['OUTSIDE_LEFT_TOP', 'OUTSIDE_LEFT_MIDDLE', 'OUTSIDE_LEFT_BOTTOM']],
  [Orientation.Right, ['OUTSIDE_RIGHT_TOP', 'OUTSIDE_RIGHT_MIDDLE', 'OUTSIDE_RIGHT_BOTTOM']],
];
const SIDE_OF = new Map<Position, Orientation>(
  SIDES.flatMap(([side, names]) => names.map((name) => [positionFromString(name), side] as const))
);

/** Go's `StepDecorationSide`: the outside edge of a step carrying a fixed decoration. */
export function stepDecorationSide(position: Position): Orientation {
  return SIDE_OF.get(position) ?? Orientation.NONE;
}

/**
 * Go's `layoutgraph.StepDecoration`. Go's zero value (no box position, no owner) is a
 * decoration with `box.topLeft` unset.
 */
export interface StepDecoration {
  side: Orientation;
  box: Box;
  owner: Node | undefined;
}

const noDecoration = (): StepDecoration => ({
  side: Orientation.NONE,
  box: { topLeft: undefined, width: 0, height: 0 },
  owner: undefined,
});

/**
 * Go's `(*Node).StepDecorations`: the boxes of the node's outside label (first) and outside
 * icon (second) on `body`, each the zero decoration when the node has none.
 */
export function stepDecorations(
  node: Node,
  body: Box & { topLeft: { x: number; y: number } }
): [StepDecoration, StepDecoration] {
  const at = (position: Position, width: number, height: number): StepDecoration => {
    const side = stepDecorationSide(position);
    if (side === Orientation.NONE || width <= 0 || height <= 0) return noDecoration();
    const topLeft = getPointOnBox(position, body, PADDING, width, height);
    return { side, box: { topLeft, width, height }, owner: node };
  };
  const items: [StepDecoration, StepDecoration] = [noDecoration(), noDecoration()];
  const label = node.label;
  if (label !== undefined && isOutside(label.position)) {
    items[0] = at(label.position, label.width, label.height);
    if (items[0].side === Orientation.Left || items[0].side === Orientation.Right) {
      items[0] = sideCaptionBand(items[0], label.text, label.height);
    }
  }
  const icon = node.icon;
  if (icon !== undefined && isOutside(icon.position)) {
    const size = iconSize(body, icon.position);
    items[1] = at(icon.position, size, size);
  }
  return items;
}

/**
 * The part of `StepDecorations` for a caption at the left or right: text is centred on its
 * measured line box, so only its middle band counts, and collapsed spaces narrow it.
 */
function sideCaptionBand(item: StepDecoration, text: string, height: number): StepDecoration {
  const box = item.box;
  const topLeft = box.topLeft;
  if (topLeft === undefined) return item;
  topLeft.y += height / 4;
  box.height = height / 2;
  if (plainCaptionSpacing(text)) return item;
  // SVG collapses runs of spaces. One line height on both sides per collapsed byte bounds the
  // space lost, leaving only the central portion that could still be covered by a later step.
  const bytes = utf8Length(text);
  if (bytes > 1024 || /[\r\n\t]/.test(text)) return noDecoration();
  const collapsed = goFields(text).join(' ');
  const inset = (bytes - utf8Length(collapsed)) * height;
  if (collapsed === '' || box.width <= 2 * inset) return noDecoration();
  topLeft.x += inset;
  box.width -= 2 * inset;
  return item;
}

/** Go's `len` of a string: its length in UTF-8 bytes. */
function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) as number;
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code < 0x10000) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}

/** Go's `unicode.IsSpace`, which `strings.TrimSpace` and `strings.Fields` use. */
const GO_SPACES = new Set([
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004,
  0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
]);

/** Go's `unicode.IsSpace` of one code point. */
export function goIsSpace(char: string): boolean {
  return GO_SPACES.has(char.codePointAt(0) as number);
}

/** Go's `strings.TrimSpace`. */
function goTrimSpace(text: string): string {
  const chars = [...text];
  let start = 0;
  let end = chars.length;
  while (start < end && goIsSpace(chars[start] as string)) start++;
  while (end > start && goIsSpace(chars[end - 1] as string)) end--;
  return chars.slice(start, end).join('');
}

/** Go's `strings.Fields`. */
function goFields(text: string): string[] {
  const fields: string[] = [];
  let current = '';
  for (const char of text) {
    if (goIsSpace(char)) {
      if (current !== '') fields.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  if (current !== '') fields.push(current);
  return fields;
}
