// Draws a laid-out JSON diagram through the SvgWriter (DESIGN §7, spec #1519, D793). One
// `g.json-box` per box, holding its outline, its header and one `g.json-row` per row, with the
// key and the value as `text.json-key` and `text.json-value json-<type>`. The box and each row
// carry the path of their value as `data-id` and its AST id as `data-ast` (R-PARSE-8). Every
// colour is a `json*` theme variable (D795, D152); the border's width, the corner radius and the
// drop shadow are the theme's own tokens. The shapes are plain elements, not outlines (D301): v12
// has no JSON diagram, so nothing says it is sketched under `handDrawn`.
import { translate, type Attrs, type SvgWriter } from '@mermaid-js/core/svg';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import { openSvgRoot } from '@mermaid-js/shared/svg/document';
import type { RowKind } from '../layout/boxes.ts';
import {
  prepareJson,
  type BoxView,
  type JsonLayout,
  type JsonRenderContext,
  type RowView,
} from '../layout/layout.ts';
import { JSON_METRICS as M } from '../layout/metrics.ts';
import type { JsonModel } from '../model.ts';

type ThemeOf = JsonRenderContext['theme'];
type Color = ReturnType<ThemeOf['color']>;

/** The theme variable that colours each kind of value. */
const VALUE_COLOR: Readonly<Record<RowKind, string>> = {
  string: 'jsonStringColor',
  number: 'jsonNumberColor',
  boolean: 'jsonBooleanColor',
  null: 'jsonNullColor',
  summary: 'jsonSummaryColor',
  empty: 'jsonSummaryColor',
};

interface Paints {
  readonly font: ReturnType<ThemeOf['font']>;
  readonly fontSize: ReturnType<ThemeOf['length']>;
  readonly fill: Color;
  readonly border: Color;
  readonly borderWidth: ReturnType<ThemeOf['length']>;
  /** Half the border's width: how far the header's fill stays inside the outline. */
  readonly inset: number;
  readonly radius: number;
  /** The theme's drop shadow; none in the classic themes. */
  readonly shadow: ReturnType<ThemeOf['filter']> | undefined;
  readonly headerFill: Color;
  readonly headerText: Color;
  readonly separator: Color;
  readonly key: Color;
  /** A value's colour by its kind, read once each. */
  readonly value: (kind: RowKind) => Color;
}

/**
 * Every theme variable the body uses, looked up before the root is written, so the root
 * `style` declares exactly the aliases used (`theme.rootStyle()`).
 */
function paints(theme: ThemeOf, boxes: readonly BoxView[]): Paints {
  const values = new Map<RowKind, Color>();
  for (const box of boxes) {
    for (const { row } of box.rows) {
      if (!values.has(row.kind)) values.set(row.kind, theme.color(VALUE_COLOR[row.kind]));
    }
  }
  return {
    font: theme.font(),
    fontSize: theme.length('fontSize'),
    fill: theme.color('jsonBoxBkg'),
    border: theme.color('jsonBorder0'),
    borderWidth: theme.length('strokeWidth'),
    inset: theme.number('strokeWidth') / 2,
    radius: theme.number('radius'),
    shadow: theme.value('dropShadow') === 'none' ? undefined : theme.filter('dropShadow'),
    headerFill: theme.color('jsonHeaderBkg0'),
    headerText: theme.color('primaryTextColor'),
    separator: theme.color('jsonRowSeparator'),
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
    attrs: { 'font-family': paint.font, 'font-size': paint.fontSize },
  });
  if (boxes.length > 0) {
    w.open('g', { class: 'json-boxes' });
    for (const box of boxes) drawBox(w, layout, box, paint);
    w.close();
  }
  w.close();
}

function drawBox(w: SvgWriter, layout: JsonLayout, view: BoxView, paint: Paints): void {
  const placed = layout.nodes.get(view.id);
  if (!placed) return;
  const { box, width, height } = view;
  w.open('g', {
    class: 'json-box',
    'data-id': box.path,
    'data-ast': box.ast,
    // The box is drawn from its top-left corner.
    transform: translate(placed.x - width / 2, placed.y - height / 2),
  });
  w.leaf('rect', {
    class: 'json-box-outline',
    x: 0,
    y: 0,
    width,
    height,
    rx: paint.radius,
    ry: paint.radius,
    fill: paint.fill,
    stroke: paint.border,
    'stroke-width': paint.borderWidth,
    filter: paint.shadow,
  });
  if (view.header) drawHeader(w, view, paint);
  for (const [i, row] of view.rows.entries()) drawRow(w, view, row, i > 0, paint);
  w.close();
}

/** The header: its fill, inside the outline and round where the outline is, its rule and its text. */
function drawHeader(w: SvgWriter, view: BoxView, paint: Paints): void {
  const { width, headerHeight: bottom } = view;
  const { inset } = paint;
  const right = width - inset;
  const r = Math.max(0, Math.min(paint.radius - inset, bottom - inset, width / 2 - inset));
  const fill = w
    .path()
    .moveTo(inset, bottom)
    .lineTo(inset, inset + r);
  if (r > 0) fill.arcTo(r, r, 0, false, true, inset + r, inset);
  fill.lineTo(right - r, inset);
  if (r > 0) fill.arcTo(r, r, 0, false, true, right, inset + r);
  w.leaf('path', {
    class: 'json-header-bkg',
    d: fill.lineTo(right, bottom).close().done(),
    fill: paint.headerFill,
  });
  rule(w, 'json-header-rule', inset, right, bottom, { stroke: paint.border });
  text(w, view.header!, view.keyX, bottom / 2, {
    class: 'json-header',
    fill: paint.headerText,
    // The layout measured it at `M.headerWeight`.
    'font-weight': 'bold',
  });
}

/** A horizontal rule across the box at `y`. */
function rule(w: SvgWriter, cls: string, x1: number, x2: number, y: number, attrs: Attrs): void {
  w.leaf('path', {
    class: cls,
    d: w.path().moveTo(x1, y).lineTo(x2, y).done(),
    fill: 'none',
    'stroke-width': M.rule,
    ...attrs,
  });
}

function drawRow(w: SvgWriter, view: BoxView, row: RowView, ruled: boolean, paint: Paints): void {
  const { path, ast, kind, index } = row.row;
  w.open('g', { class: 'json-row', 'data-id': path, 'data-ast': ast });
  if (ruled) {
    rule(w, 'json-row-separator', paint.inset, view.width - paint.inset, row.y, {
      stroke: paint.separator,
    });
  }
  const y = row.y + row.height / 2;
  if (row.key) {
    text(w, row.key, view.keyX, y, {
      class: index ? 'json-key json-index' : 'json-key',
      fill: paint.key,
    });
  }
  text(w, row.value, view.valueX, y, {
    class: `json-value json-${kind}`,
    fill: paint.value(kind),
    // `null` is in italics (D795); the layout measured it so.
    'font-style': kind === 'null' ? 'italic' : undefined,
  });
  w.close();
}

/** Blanks an SVG reader would drop or merge: at either end, or two in a row. */
const KEPT_BLANKS = /^ | $| {2}/;

/**
 * One line of text, starting at `x` and centred on `y`. An empty one draws nothing. Blanks at
 * its ends and runs of blanks are data, so they are kept as written.
 */
function text(w: SvgWriter, label: MeasuredLabel, x: number, y: number, attrs: Attrs): void {
  const content = label.lines[0]?.[0]?.text ?? '';
  if (content === '') return;
  w.label(label, x + label.width / 2, y, {
    ...attrs,
    'xml:space': KEPT_BLANKS.test(content) ? 'preserve' : undefined,
  });
}
