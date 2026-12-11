// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/result_validate.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/result_validate.go (d2 411e9ce52): what
// `evaluateSeedResult` (result.go) checks on the laid-out graph of one seed before it scores
// it. `validateLayoutResultTopology` and `validateTopology` bind the result to its input,
// `validateCompletedGraph` (with `validateResultNode`, `validateResultEdge`,
// `validateResultCoordinate`, `validateResultDimension`, `isFiniteResultNumber`) checks that
// the result is a finished layout. `validateLayoutResultMetadata` (with `sameLabelIdentity`,
// `sameEdgeLabelMetadata`, `sameImmutableLabel`, `sameImmutableEdgeStyle`, `sameOptionalValue`,
// `isValidResultFontSize`, `sameDirectionMetadata`) checks that the input's metadata survived;
// Go's one function is split by record (graph, node, edge) to keep each part short, and the
// checks run in Go's order.
//
// Go returns errors; the port throws `ResultValidationError` (result-validate-errors.ts) with
// Go's message. The errors of `sequenceDefiningEdges` pass through as they are thrown. Go's
// `ctx` and every `ctx.Err()` check are gone: the port has no cancellation.
//
// Checks dropped because the TypeScript types rule them out:
// - `validateTopology`: "cannot compare nil graph topology" (both graphs are a `Graph`),
//   "input contains a nil node" (`Node[]`), "input contains an edge with a nil endpoint" and
//   "result contains an edge with a nil endpoint" (`Edge[]`, and `from` and `to` are a `Node`).
// - `validateLayoutResultMetadata`: "cannot compare nil graph metadata", "input contains a nil
//   node", "result contains a nil node", "input contains a nil edge", "result contains a nil
//   edge".
// - `validateCompletedGraph`: "graph is nil", "node %d is nil", "edge %d is nil".
// - `validateResultNode`: "node is nil". `validateResultEdge`: "edge is nil" and
//   "edge %d route point %d is nil" (`Point[]`).
// Go's "foreign endpoint" case, an edge whose `From` is nil, is still caught as a source that
// is not a node of the result graph.
//
// Go's `*T` fields are `T | undefined` here. For a number, a boolean or a string,
// `sameOptionalValue` is `===`: it holds for two unset values, fails for one, and compares two
// values as Go's `==` does (a NaN differs from itself in both). A struct (`StepPaint`,
// `geo.Point`) is compared field by field, as Go's `==` on the struct does.

import type { Orientation } from '../geo/orientation.ts';
import { sequenceDefiningEdges } from '../grouping/sequence-edges.ts';
import { UNSET } from '../label/position.ts';
import { EDGE_STYLE_KEYS } from '../layoutgraph/edge-style.ts';
import type { EdgeStyle } from '../layoutgraph/edge-style.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import type { Label } from '../layoutgraph/label.ts';
import { shapeType } from '../layoutgraph/node.ts';
import type { Node, StepPaint } from '../layoutgraph/node.ts';
import { ResultValidationError } from './result-validate-errors.ts';
import { samePoint } from '../geo/point.ts';

/** Go's `maxResultCoordinate` (limits.go): the largest coordinate or dimension of a result. */
const MAX_RESULT_COORDINATE = 1_000_000_000;

/** Go's `resultEdgeTopology`: the ids of an input edge's ends. */
interface ResultEdgeTopology {
  readonly from: EntityId;
  readonly to: EntityId;
}

/**
 * Go's `validateLayoutResultTopology`: binds a completed workspace to its immutable input
 * while allowing sequence-defining edges to be consumed by the layoutgraph. All other input
 * records must still be present with the same identity and endpoints, and the result may not
 * introduce extra records. Returns the sequence-defining edges that are absent from the
 * result. Where Go returns a nil map (the result has no sequence), the set is empty: Go reads
 * the two alike.
 */
export function validateLayoutResultTopology(expected: Graph, actual: Graph): Set<EntityId> {
  const sequenceEdges = sequenceDefiningEdges(expected, actual) ?? new Set<EntityId>();
  validateTopology(expected, actual, sequenceEdges);
  return sequenceEdges;
}

/**
 * Go's `validateTopology`. It leaves only transitions actually absent from the result in
 * `allowedMissingEdges`. The patch commits every edge that has a route.
 */
export function validateTopology(
  expected: Graph,
  actual: Graph,
  allowedMissingEdges: Set<EntityId> | undefined
): void {
  if (expected.nodes.length !== actual.nodes.length) {
    throw new ResultValidationError(
      `node count changed from ${expected.nodes.length} to ${actual.nodes.length}`
    );
  }
  const expectedNodes = new Set<EntityId>();
  for (const node of expected.nodes) {
    if (expectedNodes.has(node.id)) {
      throw new ResultValidationError(`input contains duplicate node ID ${node.id}`);
    }
    expectedNodes.add(node.id);
  }
  for (const node of actual.nodes) {
    if (!expectedNodes.has(node.id)) {
      throw new ResultValidationError(`result contains unexpected node ID ${node.id}`);
    }
  }

  const expectedEdges = new Map<EntityId, ResultEdgeTopology>();
  for (const edge of expected.edges) {
    if (expectedEdges.has(edge.id)) {
      throw new ResultValidationError(`input contains duplicate edge ID ${edge.id}`);
    }
    expectedEdges.set(edge.id, { from: edge.from.id, to: edge.to.id });
  }
  const actualEdges = validateActualEdgeTopology(actual, expectedEdges, allowedMissingEdges);
  for (const id of expectedEdges.keys()) {
    if (actualEdges.has(id)) continue;
    if (allowedMissingEdges?.has(id) === true) continue;
    throw new ResultValidationError(`result is missing edge ID ${id}`);
  }
}

/** The loop of `validateTopology` over the result's edges; returns their ids. */
function validateActualEdgeTopology(
  actual: Graph,
  expectedEdges: ReadonlyMap<EntityId, ResultEdgeTopology>,
  allowedMissingEdges: Set<EntityId> | undefined
): Set<EntityId> {
  const actualEdges = new Set<EntityId>();
  for (const edge of actual.edges) {
    if (actualEdges.has(edge.id)) {
      throw new ResultValidationError(`result contains duplicate edge ID ${edge.id}`);
    }
    actualEdges.add(edge.id);
    allowedMissingEdges?.delete(edge.id);
    const want = expectedEdges.get(edge.id);
    if (want === undefined) {
      throw new ResultValidationError(`result contains unexpected edge ID ${edge.id}`);
    }
    if (edge.from.id !== want.from || edge.to.id !== want.to) {
      throw new ResultValidationError(
        `edge ${edge.id} endpoints changed from ${want.from}->${want.to} to ${edge.from.id}->${edge.to.id}`
      );
    }
  }
  return actualEdges;
}

/**
 * Go's `validateCompletedGraph`: every node and edge is listed once, has its own id, and is
 * laid out; every edge runs between nodes of the graph.
 */
export function validateCompletedGraph(graph: Graph): void {
  const nodes = new Set<Node>();
  const nodeIds = new Set<EntityId>();
  for (const node of graph.nodes) {
    if (nodes.has(node)) throw new ResultValidationError(`node ${node.id} is repeated`);
    nodes.add(node);
    if (nodeIds.has(node.id)) {
      throw new ResultValidationError(`node ID ${node.id} is duplicated`);
    }
    nodeIds.add(node.id);
    validateResultNode(node);
  }

  const edges = new Set<Edge>();
  const edgeIds = new Set<EntityId>();
  for (const edge of graph.edges) {
    if (edges.has(edge)) throw new ResultValidationError(`edge ${edge.id} is repeated`);
    edges.add(edge);
    if (edgeIds.has(edge.id)) {
      throw new ResultValidationError(`edge ID ${edge.id} is duplicated`);
    }
    edgeIds.add(edge.id);
    if (!nodes.has(edge.from)) {
      throw new ResultValidationError(`edge ${edge.id} has a source outside the result graph`);
    }
    if (!nodes.has(edge.to)) {
      throw new ResultValidationError(`edge ${edge.id} has a destination outside the result graph`);
    }
    validateResultEdge(edge);
  }
}

/** Go's `validateResultNode`: a position, a size above zero and label sizes, all in range. */
function validateResultNode(node: Node): void {
  const { topLeft } = node;
  if (topLeft === undefined) throw new ResultValidationError(`node ${node.id} has no position`);
  const prefix = `node ${node.id}`;
  wrapped(prefix, () => validateResultCoordinate('node x', topLeft.x));
  wrapped(prefix, () => validateResultCoordinate('node y', topLeft.y));
  wrapped(prefix, () => validateResultDimension('node width', node.width, false));
  wrapped(prefix, () => validateResultDimension('node height', node.height, false));
  if (
    !isFiniteResultNumber(topLeft.x + node.width) ||
    !isFiniteResultNumber(topLeft.y + node.height)
  ) {
    throw new ResultValidationError(`node ${node.id} bounds overflow`);
  }
  const { label } = node;
  if (label !== undefined) {
    wrapped(prefix, () => validateResultDimension('node label width', label.width, true));
    wrapped(prefix, () => validateResultDimension('node label height', label.height, true));
  }
}

/** Go's `validateResultEdge`: a route of two points or more, a label percentage, label sizes. */
function validateResultEdge(edge: Edge): void {
  if (edge.points.length < 2) {
    throw new ResultValidationError(`edge ${edge.id} has an incomplete route`);
  }
  for (const [index, point] of edge.points.entries()) {
    const prefix = `edge ${edge.id} point ${index}`;
    wrapped(prefix, () => validateResultCoordinate('route x', point.x));
    wrapped(prefix, () => validateResultCoordinate('route y', point.y));
  }
  if (
    !isFiniteResultNumber(edge.labelPercentage) ||
    edge.labelPercentage < 0 ||
    edge.labelPercentage > 1
  ) {
    throw new ResultValidationError(
      `edge ${edge.id} has invalid label percentage ${formatGoFloat(edge.labelPercentage)}`
    );
  }
  const labels: { name: string; label: Label | undefined }[] = [
    { name: 'label', label: edge.label },
    { name: 'source arrowhead label', label: edge.sourceArrowheadLabel },
    { name: 'target arrowhead label', label: edge.targetArrowheadLabel },
  ];
  for (const { name, label } of labels) {
    if (label === undefined) continue;
    const prefix = `edge ${edge.id}`;
    wrapped(prefix, () => validateResultDimension(`${name} width`, label.width, true));
    wrapped(prefix, () => validateResultDimension(`${name} height`, label.height, true));
  }
}

/** Go's `validateResultCoordinate`. */
export function validateResultCoordinate(name: string, value: number): void {
  if (!isFiniteResultNumber(value) || Math.abs(value) > MAX_RESULT_COORDINATE) {
    throw new ResultValidationError(
      `${name} is outside the finite supported range: ${formatGoFloat(value)}`
    );
  }
}

/** Go's `validateResultDimension`. */
export function validateResultDimension(name: string, value: number, zeroAllowed: boolean): void {
  if (
    !isFiniteResultNumber(value) ||
    value < 0 ||
    (!zeroAllowed && value === 0) ||
    value > MAX_RESULT_COORDINATE
  ) {
    throw new ResultValidationError(
      `${name} is outside the supported range: ${formatGoFloat(value)}`
    );
  }
}

/** Go's `isFiniteResultNumber`. */
function isFiniteResultNumber(value: number): boolean {
  return !Number.isNaN(value) && value !== Infinity && value !== -Infinity;
}

/** Go's `fmt.Errorf("<prefix>: %w", err)` around one check. */
function wrapped(prefix: string, check: () => void): void {
  try {
    check();
  } catch (error) {
    if (error instanceof ResultValidationError) {
      throw new ResultValidationError(`${prefix}: ${error.message}`);
    }
    throw error;
  }
}

/**
 * Go's `%v` of a float64 (`strconv.FormatFloat(value, 'g', -1, 64)`): the shortest digits that
 * read back as the value, with an exponent of two digits or more when the decimal exponent is
 * below -4 or at least 6 (`1e+06`, `2e+09`).
 */
function formatGoFloat(value: number): string {
  if (Number.isNaN(value)) return 'NaN';
  if (value === Infinity) return '+Inf';
  if (value === -Infinity) return '-Inf';
  if (value === 0) return Object.is(value, -0) ? '-0' : '0';
  const [mantissa = '', exponentText = '0'] = value.toExponential().split('e');
  const exponent = Number(exponentText);
  if (exponent >= -4 && exponent < 6) return String(value);
  const digits = String(Math.abs(exponent)).padStart(2, '0');
  return `${mantissa}e${exponent < 0 ? '-' : '+'}${digits}`;
}

/**
 * Go's `d2fonts.FontSizes` (d2renderers/d2fonts/d2fonts_common.go): `FONT_SIZE_XS` 13,
 * `FONT_SIZE_S` 14, `FONT_SIZE_M` 16, `FONT_SIZE_L` 20, `FONT_SIZE_XL` 24, `FONT_SIZE_XXL` 28
 * and `FONT_SIZE_XXXL` 32: the font sizes a layout may give a node.
 */
const RESULT_FONT_SIZES: ReadonlySet<number> = new Set([13, 14, 16, 20, 24, 28, 32]);

/**
 * Go's `validateLayoutResultMetadata`: checks the immutable geometry semantics that a
 * completed layout attempt must preserve. Attempt-owned boxes, routes, font-size values,
 * mutable node-label geometry, edge-label positions, Near relationships, and derived layout
 * structures deliberately remain outside this comparison. Near relationships can be both
 * inferred and removed by hierarchy/cluster processing. Fixed-position and desired-size values
 * are bound as metadata, but whether the result satisfies those constraints is an
 * output-validity concern, not an immutable-metadata concern.
 */
export function validateLayoutResultMetadata(
  expected: Graph,
  actual: Graph,
  allowedMissingEdges: ReadonlySet<EntityId> | undefined
): void {
  if (expected.isRootHierarchy !== actual.isRootHierarchy) {
    throw new ResultValidationError('root hierarchy metadata changed');
  }
  if (!sameDirectionMetadata(expected, actual)) {
    throw new ResultValidationError('graph direction metadata changed');
  }

  const expectedNodes = new Map<EntityId, Node>();
  for (const node of expected.nodes) expectedNodes.set(node.id, node);
  for (const node of actual.nodes) {
    const input = expectedNodes.get(node.id);
    if (input === undefined) {
      throw new ResultValidationError(`result contains unexpected node ID ${node.id}`);
    }
    validateNodeStructureMetadata(input, node);
    validateNodeConstraintMetadata(input, node);
    validateNodeLabelMetadata(input, node);
  }

  const expectedEdges = new Map<EntityId, Edge>();
  for (const edge of expected.edges) expectedEdges.set(edge.id, edge);
  const actualEdges = new Set<EntityId>();
  for (const edge of actual.edges) {
    actualEdges.add(edge.id);
    const input = expectedEdges.get(edge.id);
    if (input === undefined) {
      throw new ResultValidationError(`result contains unexpected edge ID ${edge.id}`);
    }
    validateEdgeMetadata(input, edge);
  }
  for (const id of expectedEdges.keys()) {
    if (actualEdges.has(id)) continue;
    if (allowedMissingEdges?.has(id) === true) continue;
    throw new ResultValidationError(`result is missing edge ID ${id}`);
  }
}

/** The node checks of `validateLayoutResultMetadata` from the shape to the visibility. */
function validateNodeStructureMetadata(input: Node, node: Node): void {
  if (shapeType(input) !== shapeType(node)) {
    throw new ResultValidationError(
      `node ${node.id} shape changed from ${goQuote(shapeType(input))} to ${goQuote(shapeType(node))}`
    );
  }
  if (
    (input.container === undefined) !== (node.container === undefined) ||
    (input.container !== undefined && input.container.id !== node.container?.id)
  ) {
    throw new ResultValidationError(`node ${node.id} container ownership changed`);
  }
  // Go's `(*Node).NumColumns` reads the shape's number.
  if (input.shape.numColumns !== node.shape.numColumns) {
    throw new ResultValidationError(
      `node ${node.id} table column count changed from ${input.shape.numColumns} to ${node.shape.numColumns}`
    );
  }
  if (input.is3D !== node.is3D) {
    throw new ResultValidationError(`node ${node.id} 3D outline metadata changed`);
  }
  if (input.isMultiple !== node.isMultiple) {
    throw new ResultValidationError(`node ${node.id} multiple outline metadata changed`);
  }
  if (!sameOptionalValue(input.stepPaint, node.stepPaint, sameStepPaint)) {
    throw new ResultValidationError(`node ${node.id} step paint metadata changed`);
  }
  if (input.isInvisible !== node.isInvisible) {
    throw new ResultValidationError(`node ${node.id} visibility metadata changed`);
  }
}

/** The node checks from the fixed position to the forced hierarchy. */
function validateNodeConstraintMetadata(input: Node, node: Node): void {
  if (!sameOptionalValue(input.fixedTopLeft, node.fixedTopLeft, samePoint)) {
    throw new ResultValidationError(`node ${node.id} fixed position metadata changed`);
  }
  if (
    !sameOptionalValue(input.desiredWidth, node.desiredWidth) ||
    !sameOptionalValue(input.desiredHeight, node.desiredHeight)
  ) {
    throw new ResultValidationError(`node ${node.id} desired-size metadata changed`);
  }
  if (input.forceHierarchy !== node.forceHierarchy) {
    throw new ResultValidationError(`node ${node.id} forced-hierarchy metadata changed`);
  }
}

/** The node checks from the label to the font size. */
function validateNodeLabelMetadata(input: Node, node: Node): void {
  if (!sameLabelIdentity(input.label, node.label)) {
    throw new ResultValidationError(`node ${node.id} label identity changed`);
  }
  if (
    input.label !== undefined &&
    input.label.position !== UNSET &&
    input.label.position !== node.label?.position
  ) {
    throw new ResultValidationError(`node ${node.id} fixed label position changed`);
  }
  if ((input.icon === undefined) !== (node.icon === undefined)) {
    throw new ResultValidationError(`node ${node.id} icon presence changed`);
  }
  if (
    input.icon !== undefined &&
    input.icon.position !== UNSET &&
    input.icon.position !== node.icon?.position
  ) {
    throw new ResultValidationError(`node ${node.id} fixed icon position changed`);
  }
  if (!isValidResultFontSize(input.fontSize, node.fontSize)) {
    throw new ResultValidationError(
      `node ${node.id} font size is outside the layout output domain`
    );
  }
}

/** The edge checks of `validateLayoutResultMetadata`. */
function validateEdgeMetadata(input: Edge, edge: Edge): void {
  if (
    input.reversedForLayout !== edge.reversedForLayout ||
    input.sourceArrowhead !== edge.sourceArrowhead ||
    input.targetArrowhead !== edge.targetArrowhead
  ) {
    throw new ResultValidationError(`edge ${edge.id} arrowhead metadata changed`);
  }
  if (!sameImmutableLabel(input.sourceArrowheadLabel, edge.sourceArrowheadLabel)) {
    throw new ResultValidationError(`edge ${edge.id} source arrowhead label metadata changed`);
  }
  if (!sameImmutableLabel(input.targetArrowheadLabel, edge.targetArrowheadLabel)) {
    throw new ResultValidationError(`edge ${edge.id} target arrowhead label metadata changed`);
  }
  if (input.minWidth !== edge.minWidth || input.minHeight !== edge.minHeight) {
    throw new ResultValidationError(`edge ${edge.id} minimum geometry changed`);
  }
  if (
    !sameOptionalValue(input.fromTableColumnIndex, edge.fromTableColumnIndex) ||
    !sameOptionalValue(input.toTableColumnIndex, edge.toTableColumnIndex)
  ) {
    throw new ResultValidationError(`edge ${edge.id} table column attachment metadata changed`);
  }
  if (input.keepExplicit !== edge.keepExplicit) {
    throw new ResultValidationError(`edge ${edge.id} explicit-connection metadata mismatch`);
  }
  if (input.isInvisible !== edge.isInvisible) {
    throw new ResultValidationError(`edge ${edge.id} visibility metadata changed`);
  }
  if (!sameImmutableEdgeStyle(input.style, edge.style)) {
    throw new ResultValidationError(`edge ${edge.id} style metadata changed`);
  }
  if (!sameEdgeLabelMetadata(input.label, edge.label)) {
    throw new ResultValidationError(`edge ${edge.id} label identity or dimensions changed`);
  }
}

/** Go's `sameLabelIdentity`. */
function sameLabelIdentity(expected: Label | undefined, actual: Label | undefined): boolean {
  if (expected === undefined || actual === undefined) return expected === actual;
  return expected.text === actual.text;
}

/** Go's `sameEdgeLabelMetadata`. */
function sameEdgeLabelMetadata(expected: Label | undefined, actual: Label | undefined): boolean {
  if (expected === undefined || actual === undefined) return expected === actual;
  return (
    expected.text === actual.text &&
    expected.width === actual.width &&
    expected.height === actual.height
  );
}

/** Go's `sameImmutableLabel`. */
function sameImmutableLabel(expected: Label | undefined, actual: Label | undefined): boolean {
  if (expected === undefined || actual === undefined) return expected === actual;
  return (
    expected.text === actual.text &&
    expected.position === actual.position &&
    expected.width === actual.width &&
    expected.height === actual.height
  );
}

/**
 * Go's `sameImmutableEdgeStyle`. `EquivalentStyles` is intentionally a routing-specific
 * comparison and omits renderer fields. Layout validation has a stronger contract: every
 * attempt must return each carried input style unchanged, including fields such as
 * `borderRadius` that other layout stages may consume. `EDGE_STYLE_KEYS` lists the fields in
 * the order Go compares them.
 */
function sameImmutableEdgeStyle(expected: EdgeStyle, actual: EdgeStyle): boolean {
  for (const key of EDGE_STYLE_KEYS) {
    if (!sameOptionalValue(expected[key], actual[key])) return false;
  }
  return true;
}

/** Go's `sameOptionalValue`; `same` is Go's `==` on `T`, by default `===`. */
function sameOptionalValue<T>(
  expected: T | undefined,
  actual: T | undefined,
  same: (expected: T, actual: T) => boolean = (a, b) => a === b
): boolean {
  if (expected === undefined || actual === undefined) return expected === actual;
  return same(expected, actual);
}

/** Go's `==` on two `layoutgraph.StepPaint` values. */
function sameStepPaint(expected: StepPaint, actual: StepPaint): boolean {
  return (
    expected.order === actual.order &&
    expected.zIndex === actual.zIndex &&
    expected.opaque === actual.opaque
  );
}

/** Go's `isValidResultFontSize`: the input's size, or one of the sizes a layout may choose. */
function isValidResultFontSize(expected: number | undefined, actual: number | undefined): boolean {
  if (expected === undefined || actual === undefined) return expected === actual;
  return actual === expected || RESULT_FONT_SIZES.has(actual);
}

/** Go's `directionKey`: a node's id, or the root (Go's nil node). */
type DirectionKey = EntityId | 'root';

/**
 * Go's `sameDirectionMetadata`: both graphs give the same containers, by id, the same
 * direction. Throws when two nodes of one id have a direction in one graph.
 */
function sameDirectionMetadata(expected: Graph, actual: Graph): boolean {
  const expectedDirections = canonicalDirections(expected);
  const actualDirections = canonicalDirections(actual);
  if (expectedDirections.size !== actualDirections.size) return false;
  for (const [key, direction] of expectedDirections) {
    if (actualDirections.get(key) !== direction) return false;
  }
  return true;
}

/** Go's `canonical` closure of `sameDirectionMetadata`. */
function canonicalDirections(graph: Graph): Map<DirectionKey, Orientation> {
  const directions = new Map<DirectionKey, Orientation>();
  for (const [node, direction] of graph.directions) {
    const key: DirectionKey = node === undefined ? 'root' : node.id;
    if (directions.has(key)) {
      throw new ResultValidationError('graph direction metadata repeats a canonical key');
    }
    directions.set(key, direction);
  }
  return directions;
}

/** Go's `%q` of a shape type. The types are plain ASCII names, where JSON quotes as Go does. */
function goQuote(text: string): string {
  return JSON.stringify(text);
}
