// Draws a laid-out JSON diagram through the SvgWriter (DESIGN §7, spec #1519, D793). One
// `g.json-box` per box, holding its outline, its header and one `g.json-row` per row, with the
// key and the value as `text.json-key` and `text.json-value json-<type>`. The box and each row
// carry the path of their value as `data-id` and its AST id as `data-ast` (R-PARSE-8). Every
// colour is a `json*` theme variable (D795, D152); the border's width, the corner radius and the
// drop shadow are the theme's own tokens. A box's border and header fill go by its depth. The
// edges are drawn first, under the boxes: `path.json-edge` in `g.json-edges`, a plain line with
// no arrowhead. A row whose value has a box of its own ends in its port, `circle.json-port`, on
// the side its edge leaves by: filled as its box is (D845), ringed in its box's border colour
// (#1522). Every shape is an outline (D302), so the hand-drawn plugin sketches it under `handDrawn` (D842): the box is a
// `node`, the header band a `part`, the header rule and the row separators `divider`s, the port a
// `mark` and the edge an `edge`. Without an active drawer an outline is the plain leaf, and the
// renderer never asks which look is on (D152). A `class` or `style` on a box sets its outline,
// its header rule and its port rings, and its text; on a row it draws the row's band,
// `path.json-row-bkg` (a `part`), and sets the row's text (#1525). The layout checked them. A
// folded row (#1527, D796) ends in the collapsed marker instead of its port: `g.json-collapsed`,
// three `circle.json-collapsed-dot` marks in `jsonCollapsedColor` at the row's right, after
// the summary. It is what tells a viewer, and `plugin-interactions`, that the row is folded.
import {
  checkStyle,
  translate,
  type Attrs,
  type OutlinePaint,
  type PathBuilder,
  type SvgWriter,
} from '@mermaid-js/core/svg';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import { openSvgRoot } from '@mermaid-js/shared/svg/document';
import { routePath } from '@mermaid-js/shared/svg/route';
import type { RowKind } from '../layout/boxes.ts';
import {
  aliasEdgeId,
  edgeId,
  prepareJson,
  type BoxView,
  type JsonLayout,
  type JsonRenderContext,
} from '../layout/layout.ts';
import { JSON_METRICS as M } from '../layout/metrics.ts';
import type { JsonModel } from '../model.ts';
import { DEPTH_SLOTS } from '../theme/depth.ts';

type ThemeOf = JsonRenderContext['theme'];
type Color = ReturnType<ThemeOf['color']>;

/** Dash pattern for YAML alias edges (D870), checked once via core's style checker. */
const ALIAS_DASH = checkStyle(['stroke-dasharray:6,4']).shape['stroke-dasharray'];

/** The theme variable that colours each kind of value. */
const VALUE_COLOR: Readonly<Record<RowKind, string>> = {
  string: 'jsonStringColor',
  number: 'jsonNumberColor',
  boolean: 'jsonBooleanColor',
  null: 'jsonNullColor',
  summary: 'jsonSummaryColor',
  empty: 'jsonSummaryColor',
  alias: 'jsonSummaryColor',
};

interface Paints {
  readonly font: ReturnType<ThemeOf['font']>;
  readonly fontSize: ReturnType<ThemeOf['length']>;
  readonly fill: Color;
  /** A box's border by its depth (D795). */
  readonly border: (depth: number) => Color;
  readonly borderWidth: ReturnType<ThemeOf['length']>;
  /** Half the border's width: how far the header's fill stays inside the outline. */
  readonly inset: number;
  readonly radius: number;
  /** The theme's drop shadow; none in the classic themes. */
  readonly shadow: ReturnType<ThemeOf['filter']> | undefined;
  /** A header's fill by its box's depth. */
  readonly headerFill: (depth: number) => Color;
  readonly headerText: Color;
  /** The edges' colour; undefined when nothing is joined. */
  readonly edge: Color | undefined;
  /** The collapsed marker's colour; undefined when no row is folded. */
  readonly collapsed: Color | undefined;
  readonly separator: Color;
  /** The outline of a colour swatch; undefined when none is drawn (nothing is declared then). */
  readonly swatchBorder: Color | undefined;
  readonly key: Color;
  /** A value's colour by its kind, read once each. */
  readonly value: (kind: RowKind) => Color;
}

/**
 * The colour of each depth in use from the family `name` (`jsonBorder<n>`), which reads
 * `palette` (D795). A depth past the palette's last colour starts again at its first, and so
 * does one past the family's last variable. With an empty palette every depth reads the first
 * variable, which is then the theme's one fallback colour.
 */
function byDepth(
  theme: ThemeOf,
  name: string,
  palette: 'borderColorArray' | 'bkgColorArray',
  depths: ReadonlySet<number>
): (depth: number) => Color {
  const slots = Math.min(theme.palette(palette).length || 1, DEPTH_SLOTS);
  const colors = new Map<number, Color>();
  for (const depth of depths) {
    const slot = depth % slots;
    if (!colors.has(slot)) colors.set(slot, theme.color(`${name}${slot}`));
  }
  return (depth) => colors.get(depth % slots)!;
}

/**
 * Every theme variable the body uses, looked up before the root is written, so the root
 * `style` declares exactly the aliases used (`theme.rootStyle()`).
 */
const rowConnects = (row: BoxView['rows'][number]['row']): boolean =>
  row.children !== undefined || row.aliases !== undefined;

function paints(theme: ThemeOf, boxes: readonly BoxView[]): Paints {
  const values = new Map<RowKind, Color>();
  const depths = new Set<number>();
  const headed = new Set<number>();
  let joined = false;
  let indexed = false;
  let folded = false;
  for (const { box } of boxes) {
    depths.add(box.depth);
    if (box.header !== undefined) headed.add(box.depth);
    folded ||= box.stub === true;
    for (const row of box.rows) {
      if (!values.has(row.kind)) values.set(row.kind, theme.color(VALUE_COLOR[row.kind]));
      joined ||= rowConnects(row);
      folded ||= row.folded === true;
      indexed ||= row.index === true;
    }
  }
  // An index is drawn in the summary colour, as `{n keys}` and `[n items]` are (D795).
  if (indexed && !values.has('summary')) values.set('summary', theme.color(VALUE_COLOR.summary));
  return {
    font: theme.font(),
    fontSize: theme.length('fontSize'),
    fill: theme.color('jsonBoxBkg'),
    border: byDepth(theme, 'jsonBorder', 'borderColorArray', depths),
    borderWidth: theme.length('strokeWidth'),
    inset: theme.number('strokeWidth') / 2,
    radius: theme.number('radius'),
    shadow: theme.value('dropShadow') === 'none' ? undefined : theme.filter('dropShadow'),
    headerFill: byDepth(theme, 'jsonHeaderBkg', 'bkgColorArray', headed),
    headerText: theme.color('jsonHeaderTextColor'),
    edge: joined ? theme.color('jsonEdgeColor') : undefined,
    collapsed: folded ? theme.color('jsonCollapsedColor') : undefined,
    separator: theme.color('jsonRowSeparator'),
    swatchBorder: boxes.some((b) => b.rows.some((r) => r.swatch))
      ? theme.color('jsonSwatchBorder')
      : undefined,
    key: theme.color('jsonKeyColor'),
    value: (kind) => values.get(kind)!,
  };
}

/** Writes the whole `<svg>` document for a laid-out JSON diagram. */
export function renderJson(
  model: JsonModel,
  layout: JsonLayout,
  ctx: JsonRenderContext,
  w: SvgWriter
): void {
  const { boxes } = layout.json ?? prepareJson(model, ctx);
  const paint = paints(ctx.theme, boxes);
  openSvgRoot(w, ctx, {
    name: 'json',
    viewBox: layout,
    maxWidth: ctx.config.json?.useMaxWidth !== false,
    title: model.accTitle,
    desc: model.accDescr,
    // As written, like the document's own text.
    decoded: true,
    attrs: { 'font-family': paint.font, 'font-size': paint.fontSize },
  });
  if (paint.edge) drawEdges(w, layout, boxes, paint.edge);
  if (boxes.length > 0) {
    w.open('g', { class: 'json-boxes' });
    for (const box of boxes) drawBox(w, layout, box, paint);
    w.close();
  }
  w.close();
}

/** The edges, in the order of the boxes they reach: straight legs with square corners. */
function drawEdges(
  w: SvgWriter,
  layout: JsonLayout,
  boxes: readonly BoxView[],
  stroke: Color
): void {
  w.open('g', { class: 'json-edges' });
  for (const { id } of boxes) {
    drawEdge(w, layout, edgeId(id), 'json-edge', stroke);
  }
  for (const box of boxes) {
    for (const { row } of box.rows) {
      for (const target of row.aliases ?? []) {
        drawEdge(
          w,
          layout,
          aliasEdgeId(row.ast, target),
          'json-edge json-alias',
          stroke,
          ALIAS_DASH
        );
      }
    }
  }
  w.close();
}

function drawEdge(
  w: SvgWriter,
  layout: JsonLayout,
  id: string,
  cls: string,
  stroke: Color,
  dash?: Attrs['stroke-dasharray']
): void {
  const route = layout.edges.get(id);
  if (!route || route.points.length < 2) return;
  w.outline('edge', 'path', {
    class: cls,
    d: routePath(w, route.points, route.curve ?? 'step', 0, 0, route.radius).d,
    fill: 'none',
    stroke,
    'stroke-width': M.edge,
    'stroke-dasharray': dash,
    'stroke-linejoin': 'round',
  });
}

function drawBox(w: SvgWriter, layout: JsonLayout, view: BoxView, paint: Paints): void {
  const placed = layout.nodes.get(view.id);
  if (!placed) return;
  const { box, width, height } = view;
  const shape = view.style?.shape;
  // A class's stroke is the border, the header rule and the port rings (D795).
  const border: OutlinePaint = shape?.stroke ?? paint.border(box.depth);
  w.open('g', {
    class: 'json-box',
    'data-id': box.path,
    'data-ast': box.ast,
    // The box is drawn from its top-left corner.
    transform: translate(placed.x - width / 2, placed.y - height / 2),
  });
  w.outline('node', 'rect', {
    class: 'json-box-outline',
    x: 0,
    y: 0,
    width,
    height,
    rx: paint.radius,
    ry: paint.radius,
    fill: paint.fill,
    stroke: border,
    'stroke-width': paint.borderWidth,
    filter: paint.shadow,
    ...shape,
  });
  if (view.header) drawHeader(w, view, border, paint);
  if (box.stub) drawCollapsed(w, width, headerMiddle(view), paint.collapsed!);
  for (const [i, row] of view.rows.entries()) {
    w.open('g', { class: 'json-row', 'data-id': row.row.path, 'data-ast': row.row.ast });
    drawRow(w, view, i, paint);
    drawPort(w, layout, view, i, border, paint);
    w.close();
  }
  w.close();
}

function portEdgeId(row: BoxView['rows'][number]['row'], layout: JsonLayout): string | undefined {
  const child = row.children?.find((id) => layout.nodes.has(id));
  if (child !== undefined) return edgeId(child);
  const alias = row.aliases?.find((id) => layout.nodes.has(id));
  return alias !== undefined ? aliasEdgeId(row.ast, alias) : undefined;
}

/** The end of row `i`: its port, or its collapsed marker when it is folded (#1527). */
function drawPort(
  w: SvgWriter,
  layout: JsonLayout,
  view: BoxView,
  i: number,
  border: OutlinePaint,
  paint: Paints
): void {
  const row = view.rows[i]!;
  const cy = row.y + row.height / 2;
  if (row.row.folded) return drawCollapsed(w, view.width, cy, paint.collapsed!);
  // One dot, however many edges leave the row.
  const eid = portEdgeId(row.row, layout);
  if (eid === undefined) return;
  w.outline('mark', 'circle', {
    class: 'json-port',
    // On the side the edge leaves by: the right one, unless the layout took the left.
    cx: layout.edges.get(eid)?.ports.source === 'left' ? 0 : view.width,
    cy,
    r: M.portRadius,
    fill: paint.fill,
    stroke: border,
    'stroke-width': M.portRing,
  });
}

/** The collapsed marker (D795, D796): three dots in a row, ending the box's padding from its right. */
function drawCollapsed(w: SvgWriter, width: number, cy: number, fill: Color): void {
  const r = M.dot / 2;
  const last = width - M.padX - r;
  w.open('g', { class: 'json-collapsed' });
  for (let k = 2; k >= 0; k--) {
    w.outline('mark', 'circle', {
      class: 'json-collapsed-dot',
      cx: last - k * (M.dot + M.dotGap),
      cy,
      r,
      fill,
    });
  }
  w.close();
}

/**
 * A band across the box from `top` to `bottom`, inside the outline: round at the top or the
 * bottom, by the radius `r` gives, where it meets the outline's round corners.
 */
function band(
  w: SvgWriter,
  left: number,
  right: number,
  top: number,
  bottom: number,
  r: { readonly top: number; readonly bottom: number }
): PathBuilder {
  const { top: rTop, bottom: rBottom } = r;
  const p = w
    .path()
    .moveTo(left, bottom - rBottom)
    .lineTo(left, top + rTop);
  if (rTop > 0) p.arcTo(rTop, rTop, 0, false, true, left + rTop, top);
  p.lineTo(right - rTop, top);
  if (rTop > 0) p.arcTo(rTop, rTop, 0, false, true, right, top + rTop);
  p.lineTo(right, bottom - rBottom);
  if (rBottom > 0) {
    p.arcTo(rBottom, rBottom, 0, false, true, right - rBottom, bottom);
    p.lineTo(left + rBottom, bottom);
    p.arcTo(rBottom, rBottom, 0, false, true, left, bottom - rBottom);
  }
  return p.close();
}

/** The radius of a band's corners inside the outline, at most half its height. */
const bandRadius = (view: BoxView, paint: Paints, height: number): number =>
  Math.max(0, Math.min(paint.radius - paint.inset, height, view.width / 2 - paint.inset));

/** The middle of a stub's header, where its marker is. */
const headerMiddle = (view: BoxView): number => view.headerHeight / 2;

/** The header: its fill, inside the outline and round where the outline is, its rule and its text. */
function drawHeader(w: SvgWriter, view: BoxView, border: OutlinePaint, paint: Paints): void {
  const { width, headerHeight: bottom } = view;
  const { inset } = paint;
  const right = width - inset;
  const r = bandRadius(view, paint, bottom - inset);
  w.outline('part', 'path', {
    class: 'json-header-bkg',
    d: band(w, inset, right, inset, bottom, { top: r, bottom: view.box.stub ? r : 0 }).done(),
    fill: paint.headerFill(view.box.depth),
  });
  if (!view.box.stub) rule(w, 'json-header-rule', inset, right, bottom, { stroke: border });
  text(w, view.header!, view.keyX, bottom / 2, {
    class: 'json-header',
    fill: paint.headerText,
    // The layout measured it at `M.headerWeight`.
    'font-weight': 'bold',
    ...view.style?.text,
  });
}

/**
 * The band of the row `i` that a class or style names (#1525): its fill and stroke, over the
 * rule above it and under its text. It stays inside the outline and clear of the rules above
 * and below, so its whole stroke shows, and is round where it meets the outline's corners.
 */
function drawBand(w: SvgWriter, view: BoxView, i: number, paint: Paints): void {
  const row = view.rows[i]!;
  const shape = row.style!.shape;
  const { inset } = paint;
  const half = (parseFloat(String(shape['stroke-width'] ?? M.rule)) || M.rule) / 2;
  const first = i === 0 && !view.header;
  const last = i === view.rows.length - 1;
  const top = row.y + (first ? inset : M.rule / 2) + half;
  const bottom = row.y + row.height - (last ? inset : M.rule / 2) - half;
  const r = Math.max(0, bandRadius(view, paint, row.height / 2) - half);
  w.outline('part', 'path', {
    class: 'json-row-bkg',
    d: band(w, inset + half, view.width - inset - half, top, bottom, {
      top: first ? r : 0,
      bottom: last ? r : 0,
    }).done(),
    fill: 'none',
    stroke: 'none',
    'stroke-width': M.rule,
    ...shape,
  });
}

/** A horizontal rule across the box at `y`. */
function rule(w: SvgWriter, cls: string, x1: number, x2: number, y: number, attrs: Attrs): void {
  w.outline('divider', 'path', {
    class: cls,
    d: w.path().moveTo(x1, y).lineTo(x2, y).done(),
    fill: 'none',
    'stroke-width': M.rule,
    ...attrs,
  });
}

const rowValueClass = (row: BoxView['rows'][number]['row']): string =>
  row.alias && row.kind !== 'alias'
    ? `json-value json-${row.kind} json-alias`
    : `json-value json-${row.kind}`;

/** A row's rule, key and value, inside its group. */
function drawRow(w: SvgWriter, view: BoxView, i: number, paint: Paints): void {
  const row = view.rows[i]!;
  const { kind, index } = row.row;
  if (i > 0) {
    rule(w, 'json-row-separator', paint.inset, view.width - paint.inset, row.y, {
      stroke: paint.separator,
    });
  }
  if (row.style && Object.keys(row.style.shape).length > 0) drawBand(w, view, i, paint);
  const y = row.y + row.height / 2;
  // The row's own text style is over its box's; the layout measured the text in it.
  const styled = (row.style ?? view.style)?.text;
  if (row.key) {
    text(w, row.key, view.keyX, y, {
      class: index ? 'json-key json-index' : 'json-key',
      fill: index ? paint.value('summary') : paint.key,
      ...styled,
    });
  }
  if (row.swatch) {
    w.outline('mark', 'rect', {
      class: 'json-swatch',
      x: view.valueX,
      y: y - M.swatch / 2,
      width: M.swatch,
      height: M.swatch,
      rx: M.swatchRadius,
      ry: M.swatchRadius,
      fill: row.swatch,
      stroke: paint.swatchBorder,
      'stroke-width': M.rule,
    });
  }
  text(w, row.value, view.valueX + row.offset, y, {
    class: rowValueClass(row.row),
    fill: paint.value(kind),
    // `null` is in italics (D795); the layout measured it so.
    'font-style': kind === 'null' ? 'italic' : undefined,
    ...styled,
  });
}

/** Blanks an SVG reader would drop or merge: at either end, or two in a row. */
const KEPT_BLANKS = /^ | $| {2}/;

/**
 * One line of text, starting at `x` and centred on `y`. An empty one draws nothing. Blanks at
 * its ends and runs of blanks are data, so they are kept as written.
 */
function text(w: SvgWriter, label: MeasuredLabel, x: number, y: number, attrs: Attrs): void {
  const contents = label.lines.map((l) => l[0]?.text ?? '');
  if (contents.every((c) => c === '')) return;
  w.label(label, x + label.width / 2, y, {
    ...attrs,
    'xml:space': contents.some((c) => KEPT_BLANKS.test(c)) ? 'preserve' : undefined,
  });
}
