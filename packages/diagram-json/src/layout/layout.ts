/**
 * The JSON diagram's layout (spec #1519, D793): measures every box and its rows, builds the
 * `LayoutGraph` and lays it out with `ctx.layout` (core's `layered` by default). A box is a
 * `LayoutNode`. A row whose value has a box of its own is joined to it by a `LayoutEdge` that
 * leaves from the row's port (D794) and ends at the middle of the child's header (#1522); a row
 * whose array fans out has one edge per item, all from its one port (#1523).
 */
import type { RenderContext } from '@mermaid-js/core';
import type { Dir, LayoutEdge, LayoutGraph, LayoutModel, Side } from '@mermaid-js/core/layout';
import { checkColor, type CheckedStyle, type SafeColor } from '@mermaid-js/core/svg';
import { Style } from '@mermaid-js/core/text';
import type { FontKey, MeasuredLabel, Measurer, StyleBits } from '@mermaid-js/core/text';
import { styleCache } from '@mermaid-js/shared/svg/document';
import { textStyle } from '@mermaid-js/shared/svg/graph';
import { jsonConfigDefaults } from '../generated/config-defaults.ts';
import type { JsonModel } from '../model.ts';
import { alignRanks } from './align.ts';
import { routeAliases, type AliasEdgeSpec } from './alias-route.ts';
import { jsonBoxes, type JsonBox, type JsonRow } from './boxes.ts';
import { cellMetrics, JSON_METRICS, type JsonBoxMetrics } from './metrics.ts';
import { wrapped } from './wrap.ts';

/** What the layout and the renderer read from the render context. */
export type JsonRenderContext = Pick<
  RenderContext,
  'config' | 'measurer' | 'theme' | 'layout' | 'idPrefix' | 'version' | 'warn'
> &
  Partial<Pick<RenderContext, 'units'>>;

/** A measured row, in the chosen layout units from the box's top-left corner. */
export interface RowView {
  readonly row: JsonRow;
  /** The key or the index; absent in a box with no key column. */
  readonly key?: MeasuredLabel;
  readonly value: MeasuredLabel;
  /** The colour of the swatch before the value: a hex colour that passes the colour check. */
  readonly swatch?: SafeColor;
  /**
   * How far the value's text starts after the value column's left edge: past the swatch, or the
   * text output's fold marker.
   */
  readonly offset: number;
  /** The row's top. */
  readonly y: number;
  readonly height: number;
  /**
   * The row's classes and style (#1525): set on a scalar's or an empty value's row that a
   * `class` or `style` names. Its text part is over the box's.
   */
  readonly style?: CheckedStyle;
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
  /** The box's classes and style, when a `class` or `style` names its value (#1525). */
  readonly style?: CheckedStyle;
}

/** The checked style of each value a `class` or `style` names, by its AST id. */
interface StyleOf {
  /** A box's: `classDef default` first, as in flowchart (D830), then its classes and style. */
  readonly box: (ast: string) => CheckedStyle | undefined;
  /** A row's: only its classes and style; `default` is the boxes'. */
  readonly row: (ast: string) => CheckedStyle | undefined;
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

const valueLabel = (
  row: JsonRow,
  max: number,
  font: FontKey,
  measurer: Measurer,
  style: StyleBits
): MeasuredLabel => wrapped(row.lines ?? row.text, max, font, measurer, style);

/** The colour of a hex colour value that passes core's colour check; none for any other. */
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
function swatchOf(row: JsonRow): SafeColor | undefined {
  const text = row.swatchText ?? row.text;
  return row.kind === 'string' && HEX.test(text) ? checkColor(text) : undefined;
}

/** The style of a row in a box styled `boxStyle`: its own text part over the box's. */
function rowStyle(own: CheckedStyle | undefined, box: CheckedStyle | undefined) {
  if (!own || !box) return own;
  return { shape: own.shape, text: { ...box.text, ...own.text } };
}

/** What a box is measured with besides its font: the value width and the styles (#1525). */
interface Measure {
  readonly measurer: Measurer;
  readonly maxValueWidth: number;
  readonly styleOf: StyleOf;
  /** The AST ids of the values that are boxes. */
  readonly boxed: ReadonlySet<string>;
}

function measureBox(box: JsonBox, base: FontKey, m: Measure, M: JsonBoxMetrics): BoxView {
  const { measurer, maxValueWidth, styleOf, boxed } = m;
  const frame = M.frame ?? 0;
  const style = styleOf.box(box.ast);
  const [font, bits] = style ? textStyle(style, base) : [base, 0];
  const header =
    box.header === undefined
      ? undefined
      : line(box.header, { ...font, weight: M.headerWeight }, measurer, bits & Style.Italic);
  // A stub (D834) is its header and the collapsed marker: no rule, and room for the marker.
  const stub = box.stub === true && header !== undefined;
  const headerHeight = header
    ? frame + header.height + 2 * M.headerPadY + (stub ? 0 : (M.headerRule ?? 0))
    : 0;
  let keyWidth = 0;
  let valueWidth = 0;
  let y = header ? headerHeight : frame;
  const rows = box.rows.map((row): RowView => {
    // A class on a box does not reach the box's summary row in its parent (D793).
    const own = rowStyle(boxed.has(row.ast) ? undefined : styleOf.row(row.ast), style);
    const [rowFont, rowBits] = own ? textStyle(own, base) : [font, bits];
    const key = row.key === undefined ? undefined : line(row.key, rowFont, measurer, rowBits);
    const italic = row.kind === 'null' ? Style.Italic : 0;
    const value = valueLabel(row, maxValueWidth, rowFont, measurer, rowBits | italic);
    const swatch = swatchOf(row);
    // A folded row's marker (#1527) takes room before or after the summary, by the table.
    const fold = row.folded ? M.fold : { before: 0, after: 0 };
    const offset = (swatch ? M.swatch + M.swatchGap : 0) + fold.before;
    const height = Math.max(key?.height ?? 0, value.height, swatch ? M.swatch : 0) + 2 * M.rowPadY;
    keyWidth = Math.max(keyWidth, key?.width ?? 0);
    valueWidth = Math.max(valueWidth, offset + value.width + fold.after);
    const view = {
      row,
      ...(key ? { key } : {}),
      value,
      ...(swatch ? { swatch } : {}),
      offset,
      y,
      height,
      ...(own ? { style: own } : {}),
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
    width:
      Math.max(
        valueX + valueWidth,
        keyX + (header ? header.width + (stub ? M.fold.before + M.fold.after : 0) : 0)
      ) +
      M.padX +
      frame,
    height: y + frame,
    ...(style ? { style } : {}),
  };
}

/** The id of the edge into the box `child`: every box but the root has one. */
export const edgeId = (child: string): string => `edge:${child}`;

/** The id of an alias edge from row `rowAst` to box `target`. */
export const aliasEdgeId = (rowAst: string, target: string): string => `alias:${rowAst}:${target}`;

/**
 * Where an edge enters its child, by the direction (#1524): the middle of the header's side
 * that faces the parent in `LR` and `RL`, the middle of the top in `TB` and of the bottom in
 * `BT`. For an untitled root box targeted by an alias back-edge, enters the middle of the side.
 */
function targetPort(
  child: BoxView,
  direction: Dir
): { readonly offset: number; readonly side: Side } {
  if (direction === 'TB' || direction === 'BT') {
    return { offset: child.width / 2, side: direction === 'TB' ? 'top' : 'bottom' };
  }
  const offset = child.headerHeight > 0 ? child.headerHeight / 2 : child.height / 2;
  return { offset, side: direction === 'LR' ? 'left' : 'right' };
}

function pushRowEdges(
  box: BoxView,
  { row, y, height }: BoxView['rows'][number],
  byId: ReadonlyMap<string, BoxView>,
  direction: Dir,
  includeAliases: boolean,
  edges: LayoutEdge[]
): void {
  const offset = y + height / 2;
  const targets = row.children ?? (includeAliases ? row.aliases : undefined);
  if (!targets) return;
  const makeId = row.children ? edgeId : (id: string) => aliasEdgeId(row.ast, id);
  for (const id of targets) {
    const child = byId.get(id);
    if (child) edges.push(edge(makeId(child.id), box, child, offset, direction));
  }
}

/**
 * An edge from each row with boxes of its own to each of them; the items of an array that fans
 * out share their row's port. It leaves the row's middle on the side that faces the child, and
 * enters the child as {@link targetPort} says.
 */
function edgesOf(boxes: readonly BoxView[], direction: Dir, includeAliases = true): LayoutEdge[] {
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const edges: LayoutEdge[] = [];
  for (const box of boxes) {
    for (const rv of box.rows) pushRowEdges(box, rv, byId, direction, includeAliases, edges);
  }
  return edges;
}

/** The edge `id` from the row of `box` at `offset` to `child`. */
function edge(
  id: string,
  box: BoxView,
  child: BoxView,
  offset: number,
  direction: Dir
): LayoutEdge {
  return {
    id,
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
 * The checked style of each value a `class` or `style` names (#1525): its classes' declarations
 * in order, then its own, through core's style checks. A dropped declaration is a warning.
 * `classDef default` is under every box's, as in flowchart (D830), and no row's.
 */
function stylesOf(model: JsonModel, ctx: JsonRenderContext): StyleOf {
  const defs = new Map(model.classDefs.map((c) => [c.name, c.styles]));
  const warn = (w: Parameters<JsonRenderContext['warn']>[0]) => ctx.warn(w);
  const styled = new Map(model.styled.map((s) => [s.ast, s]));
  const rows = styleCache(defs, warn);
  const byDefault = defs.has('default');
  const boxes = byDefault ? styleCache(defs, warn, ['default']) : rows;
  return {
    box: (ast) => {
      const s = styled.get(ast);
      if (!s && !byDefault) return undefined;
      return boxes(s?.classes ?? [], s?.styles ?? []);
    },
    row: (ast) => {
      const s = styled.get(ast);
      return s && rows(s.classes, s.styles);
    },
  };
}

/**
 * Measures the model's boxes and builds the graph. `M` is the px table, or the cell table in the chosen unit profile.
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
  const views = jsonBoxes(model, ctx.config.json?.collapseDepth);
  const boxed = new Set(views.map((b) => b.ast));
  const measure = { measurer, maxValueWidth, styleOf: stylesOf(model, ctx), boxed };
  const boxes = views.map((box) => measureBox(box, font, measure, M));
  const graph: LayoutGraph = {
    direction: model.direction,
    nodes: boxes.map((b) => ({ id: b.id, width: b.width, height: b.height })),
    edges: edgesOf(boxes, model.direction, M.grid === undefined),
    groups: [],
    spacing: { ...M.spacing },
    diagramPadding: M.diagramPadding,
    routing: 'stepped',
    ...(M.grid === undefined ? {} : { grid: M.grid }),
    ...(M.engine === undefined ? {} : { metrics: M.engine }),
  };
  return { boxes, graph };
}

function boxHasSingleTarget(box: BoxView): boolean {
  const targets = new Set<string>();
  for (const { row } of box.rows) {
    for (const id of row.children ?? row.aliases ?? []) targets.add(id);
  }
  return targets.size === 1;
}

function pushRowAliasSpecs(
  box: BoxView,
  { row, y, height }: BoxView['rows'][number],
  byId: ReadonlyMap<string, BoxView>,
  direction: Dir,
  singleTargetOfBox: boolean,
  specs: AliasEdgeSpec[]
): void {
  const targets = row.aliases;
  if (!targets?.length) return;
  const sourceOffset = y + height / 2;
  for (const id of targets) {
    const targetBox = byId.get(id);
    if (!targetBox) continue;
    const tp = targetPort(targetBox, direction);
    specs.push({
      id: aliasEdgeId(row.ast, targetBox.id),
      source: box.id,
      target: targetBox.id,
      sourceOffset,
      targetSide: tp.side,
      targetOffset: tp.offset,
      rowTargets: targets,
      singleTargetOfBox,
    });
  }
}

function aliasSpecsOf(boxes: readonly BoxView[], direction: Dir): AliasEdgeSpec[] {
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const specs: AliasEdgeSpec[] = [];
  for (const box of boxes) {
    const single = boxHasSingleTarget(box);
    for (const rv of box.rows) pushRowAliasSpecs(box, rv, byId, direction, single, specs);
  }
  return specs;
}

/**
 * Measures the model and lays it out, in px unless `metrics` says otherwise, the boxes of a rank
 * aligned on their incoming side (#1539), and routes any alias back-edges or self-cycles cleanly
 * around boxes (#1632).
 */
export function layoutJson(
  model: JsonModel,
  ctx: JsonRenderContext,
  metrics: JsonBoxMetrics = ctx.units?.id === 'cell' ? cellMetrics(ctx.units) : JSON_METRICS
): JsonLayout {
  const json = prepareJson(model, ctx, metrics);
  const aligned = alignRanks(ctx.layout(json.graph), json.graph.edges);
  const routed =
    metrics.grid === undefined
      ? routeAliases(
          aligned,
          aliasSpecsOf(json.boxes, model.direction),
          json.graph.diagramPadding ?? 0
        )
      : aligned;
  return { ...routed, json };
}
