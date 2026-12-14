/**
 * `@mermaid-js/shared/layout/pin`: an author's pin as `LayoutNode.pin` (D784). The only code that
 * knows what the syntax's `x` and `y` mean; every diagram that reads pins calls it.
 */
import type { LayoutGraph, LayoutNode, Size } from '@mermaid-js/core/layout';
import { copyPlacement } from './placement.ts';

/**
 * A pin as an author writes it (`A@{ x: 40, y: 120 }`), in diagram pixels: absolute for a node
 * outside every group, relative to the group for a node inside one (D791).
 */
export interface PinValues {
  readonly x: number;
  readonly y: number;
}

/**
 * Whether `x` and `y` name the node's top-left corner (true) or its centre (false). D784 keeps
 * the corner, as D2 and TALA do, until it is settled before beta.
 */
export const PIN_IS_CORNER = true;

/**
 * The pinned centre (`LayoutNode.pin`) of a node of measured `size` pinned at `values`. With
 * `corner` (default {@link PIN_IS_CORNER}) the values are the box's top-left corner.
 */
export function pinFor(
  values: PinValues,
  size: Size,
  corner: boolean = PIN_IS_CORNER
): { x: number; y: number } {
  return corner
    ? { x: values.x + size.width / 2, y: values.y + size.height / 2 }
    : { x: values.x, y: values.y };
}

/** A node of the graph, with optional `parent`, edge `span`, author `pin`, and grid placement `metadata`. */
export function layoutNode(
  n: {
    readonly id: string;
    readonly w: number;
    readonly h: number;
    readonly shape: string;
    readonly parent?: string;
  },
  span?: number,
  pin?: PinValues,
  metadata?: Readonly<Record<string, unknown>>
): LayoutNode {
  const node: LayoutNode = { id: n.id, width: n.w, height: n.h, shape: n.shape };
  if (n.parent !== undefined) node.parent = n.parent;
  if (pin !== undefined) node.pin = pinFor(pin, node);
  if (span !== undefined) node.span = span;
  copyPlacement(node, metadata);
  return node;
}

/** What `readPin` found in a node's shape data. */
export interface PinRead {
  readonly values?: PinValues;
  /** Why `x` and `y` are not a pin; absent when they are one, or when neither is written. */
  readonly problem?: string;
}

/** D2's range for `top` and `left` (`maxResultCoordinate`, as TALA's adapter checks them). */
const integer = (v: unknown): v is number => Number.isInteger(v) && Math.abs(v as number) <= 1e9;

/**
 * The pin of a node's shape data (`A@{ x: 40, y: 120 }`) or of a `tala.pins` entry: both `x`
 * and `y`, each an integer of at most 1,000,000,000 either way, as D2 checks `top` and `left`. Anything else, a half pin included, is a
 * `problem` for the caller to report; the node is then not pinned.
 */
export function readPin(data: unknown): PinRead {
  // `Object(data)`: anything that is not an object has neither `x` nor `y`.
  const d = Object(data) as Record<string, unknown>;
  if (d.x === undefined && d.y === undefined) return {};
  if (integer(d.x) && integer(d.y)) return { values: { x: d.x, y: d.y } };
  return {
    problem: 'x and y must both be integers from -1e9 to 1e9',
  };
}

/** Where a pin problem is reported to: a diagram's `ctx.warn`. */
export type PinWarn = (warning: { code: string; message: string }) => void;

/**
 * `graph` with the pins of `config.tala.pins` (D784, not on the cell grid), keyed by node id, set as `pin` on the
 * nodes that have none: a pin from the diagram's own syntax wins. `idsOf` gives the
 * `LayoutNode.id`s an author's id may be, for a diagram that does not use it as it is. An id that is no node is
 * `PIN_UNKNOWN_NODE`, an entry that is no pin `PIN_INVALID`; both are skipped.
 */
export function withConfigPins(
  graph: LayoutGraph,
  config: object,
  warn: PinWarn,
  idsOf: (key: string) => readonly string[] = (key) => [key]
): LayoutGraph {
  const pins = (config as { tala?: { pins?: unknown } }).tala?.pins;
  // On the cell grid (text output) the pixels mean nothing, and the layout ignores pins.
  if (pins === undefined || graph.grid !== undefined) return graph;
  if (typeof pins !== 'object' || pins === null || Array.isArray(pins)) {
    warn({ code: 'PIN_INVALID', message: 'tala.pins must be a map of { x, y }.' });
    return graph;
  }
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const pinned = new Map<LayoutNode, { x: number; y: number }>();
  for (const [id, entry] of Object.entries(pins as Record<string, unknown>)) {
    const node = idsOf(id)
      .map((i) => byId.get(i))
      .find(Boolean);
    const { values } = readPin(entry);
    if (node === undefined) {
      warn({ code: 'PIN_UNKNOWN_NODE', message: `tala.pins names "${id}", which is not a node.` });
    } else if (values === undefined) {
      warn({ code: 'PIN_INVALID', message: `tala.pins "${id}" needs integer x and y.` });
    } else if (node.pin === undefined) pinned.set(node, pinFor(values, node));
  }
  return pinned.size === 0
    ? graph
    : {
        ...graph,
        nodes: graph.nodes.map((n) => (pinned.has(n) ? { ...n, pin: pinned.get(n)! } : n)),
      };
}
