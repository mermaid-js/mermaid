/**
 * The JSON diagram's layout (spec #1519, D793): measures every box and its rows, builds the
 * `LayoutGraph` and lays it out with `ctx.layout` (core's `layered` by default). A box is a
 * `LayoutNode`. A row whose value has a box of its own is joined to it by a `LayoutEdge` that
 * leaves from the row's port (D794) and ends at the middle of the child's header (#1522); a row
 * whose array fans out has one edge per item, all from its one port (#1523).
 */
import type { RenderContext } from '@mermaid-js/core';
import type { Dir, EdgePort, LayoutEdge, LayoutGraph, LayoutModel } from '@mermaid-js/core/layout';
import { checkColor, type SafeColor } from '@mermaid-js/core/svg';
import { Style } from '@mermaid-js/core/text';
import type { FontKey, MeasuredLabel, Measurer, StyleBits } from '@mermaid-js/core/text';
import { jsonConfigDefaults } from '../generated/config-defaults.ts';
import type { JsonModel } from '../model.ts';
import { alignRanks } from './align.ts';
import { jsonBoxes, type JsonBox, type JsonRow } from './boxes.ts';
import { JSON_METRICS, type JsonBoxMetrics } from './metrics.ts';
import { wrapped } from './wrap.ts';

/** What the layout and the renderer read from the render context. */
export type JsonRenderContext = Pick<
  RenderContext,
  'config' | 'measurer' | 'theme' | 'layout' | 'idPrefix' | 'version'
>;

/** A measured row. Lengths are px, from the box's top-left corner. */
export interface RowView {
  readonly row: JsonRow;
  /** The key or the index; absent in a box with no key column. */
  readonly key?: MeasuredLabel;
  readonly value: MeasuredLabel;
  /** The colour of the swatch before the value: a hex colour that passes the colour check. */
  readonly swatch?: SafeColor;
  /** How far the value's text starts after the value column's left edge: past the swatch. */
  readonly offset: number;
  /** The row's top. */
  readonly y: number;
  readonly height: number;
}

/** A measured box. */
export interface BoxView {
  /** The box's node id in the layout: its AST id. */
  readonly id: string;
  readonly box: JsonBox;
  readonly header?: MeasuredLabel;
  /** The header's height; 0 without one. */
  readonly headerHeight: number;
  /** Where the key column starts, and the value column. */
  readonly keyX: number;
  readonly valueX: number;
  readonly rows: readonly RowView[];
  readonly width: number;
  readonly height: number;
}

/** The measured views and the graph made from them. */
export interface JsonPrepared {
  readonly boxes: readonly BoxView[];
  readonly graph: LayoutGraph;
}

/** The JSON layout: the engine's `LayoutModel`, plus the measured views when they are fresh. */
export interface JsonLayout extends LayoutModel {
  /** Set by {@link layoutJson}; a `postLayout` hook that builds a new model drops it. */
  readonly json?: JsonPrepared;
}

/** One line of text as a label, drawn exactly as given (see `wrapped`). */
const line = (
  text: string,
  font: FontKey,
  measurer: Measurer,
  style: StyleBits = 0
): MeasuredLabel => wrapped(text, Infinity, font, measurer, style);

/** The colour of a hex colour value that passes core's colour check; none for any other. */
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
function swatchOf(row: JsonRow): SafeColor | undefined {
  return row.kind === 'string' && HEX.test(row.text) ? checkColor(row.text) : undefined;
}

function measureBox(
  box: JsonBox,
  font: FontKey,
  measurer: Measurer,
  maxValueWidth: number,
  M: JsonBoxMetrics
): BoxView {
  const frame = M.frame ?? 0;
  const header =
    box.header === undefined
      ? undefined
      : line(box.header, { ...font, weight: M.headerWeight }, measurer);
  const headerHeight = header ? frame + header.height + 2 * M.headerPadY + (M.headerRule ?? 0) : 0;
  let keyWidth = 0;
  let valueWidth = 0;
  let y = header ? headerHeight : frame;
  const rows = box.rows.map((row): RowView => {
    const key = row.key === undefined ? undefined : line(row.key, font, measurer);
    const style = row.kind === 'null' ? Style.Italic : 0;
    const value = wrapped(row.text, maxValueWidth, font, measurer, style);
    const swatch = swatchOf(row);
    const offset = swatch ? M.swatch + M.swatchGap : 0;
    const height = Math.max(key?.height ?? 0, value.height, swatch ? M.swatch : 0) + 2 * M.rowPadY;
    keyWidth = Math.max(keyWidth, key?.width ?? 0);
    valueWidth = Math.max(valueWidth, offset + value.width);
    const view = {
      row,
      ...(key ? { key } : {}),
      value,
      ...(swatch ? { swatch } : {}),
      offset,
      y,
      height,
    };
    y += height;
    return view;
  });
  const keyed = rows.some((r) => r.key !== undefined);
  const keyX = frame + M.padX;
  const valueX = keyX + (keyed ? keyWidth + M.columnGap : 0);
  return {
    id: box.ast,
    box,
    ...(header ? { header } : {}),
    headerHeight,
    keyX,
    valueX,
    rows,
    width: Math.max(valueX + valueWidth, keyX + (header?.width ?? 0)) + M.padX + frame,
    height: y + frame,
  };
}

/** The id of the edge into the box `child`: every box but the root has one. */
export const edgeId = (child: string): string => `edge:${child}`;

/**
 * Where an edge enters its child, by the direction (#1524): the middle of the header's side
 * that faces the parent in `LR` and `RL`, the middle of the top in `TB` and of the bottom in
 * `BT`.
 */
function targetPort(child: BoxView, direction: Dir): EdgePort {
  if (direction === 'TB' || direction === 'BT') {
    return { offset: child.width / 2, side: direction === 'TB' ? 'top' : 'bottom' };
  }
  return { offset: child.headerHeight / 2, side: direction === 'LR' ? 'left' : 'right' };
}

/**
 * An edge from each row with boxes of its own to each of them; the items of an array that fans
 * out share their row's port. It leaves the row's middle on the side that faces the child, and
 * enters the child as {@link targetPort} says.
 */
function edgesOf(boxes: readonly BoxView[], direction: Dir): LayoutEdge[] {
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const edges: LayoutEdge[] = [];
  for (const box of boxes) {
    for (const { row, y, height } of box.rows) {
      for (const id of row.children ?? []) {
        const child = byId.get(id);
        if (child) edges.push(edge(box, child, y + height / 2, direction));
      }
    }
  }
  return edges;
}

/** The edge from the row of `box` at `offset` to `child`. */
function edge(box: BoxView, child: BoxView, offset: number, direction: Dir): LayoutEdge {
  return {
    id: edgeId(child.id),
    source: box.id,
    target: child.id,
    minLen: 1,
    // No arrowhead (D795), so the line is not shortened at either end.
    heads: { source: false, target: false },
    ports: {
      source: { offset, side: 'facing' },
      target: targetPort(child, direction),
    },
  };
}

/**
 * Measures the model's boxes and builds the graph. `metrics` are the px table, or the text
 * output's cell table (`ascii/metrics.ts`), which the SVG chunk never loads.
 */
export function prepareJson(
  model: JsonModel,
  ctx: JsonRenderContext,
  M: JsonBoxMetrics = JSON_METRICS
): JsonPrepared {
  const { theme, measurer } = ctx;
  const font: FontKey = {
    family: theme.value('fontFamily'),
    size: theme.number('fontSize'),
    weight: 400,
  };
  // `json.maxValueWidth` is px: in cells it is that many px over a cell's width.
  const maxValueWidth =
    (ctx.config.json?.maxValueWidth ?? jsonConfigDefaults.maxValueWidth!) / (M.pxPerUnit ?? 1);
  const boxes = jsonBoxes(model).map((box) => measureBox(box, font, measurer, maxValueWidth, M));
  const graph: LayoutGraph = {
    direction: model.direction,
    nodes: boxes.map((b) => ({ id: b.id, width: b.width, height: b.height })),
    edges: edgesOf(boxes, model.direction),
    groups: [],
    spacing: { ...M.spacing },
    diagramPadding: M.diagramPadding,
    routing: 'stepped',
    ...(M.grid === undefined ? {} : { grid: M.grid }),
    ...(M.engine === undefined ? {} : { metrics: M.engine }),
  };
  return { boxes, graph };
}

/**
 * Measures the model and lays it out, in px unless `metrics` says otherwise, the boxes of a rank
 * aligned on their incoming side (#1539).
 */
export function layoutJson(
  model: JsonModel,
  ctx: JsonRenderContext,
  metrics?: JsonBoxMetrics
): JsonLayout {
  const json = prepareJson(model, ctx, metrics);
  return { ...alignRanks(ctx.layout(json.graph), json.graph.edges), json };
}
