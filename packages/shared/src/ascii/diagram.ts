/**
 * What the diagrams' text renderers share (DESIGN §6.3): the cells of a box and of a route,
 * the line and its tees, labels, the title, and the `ASCII_DROPPED` warning. Every `diagram-*`
 * ASCII path used to carry a copy; where the copies differed, the difference is a parameter.
 */
import type { TextRenderContext, Warning } from '@mermaid-js/core';
import { losesLabelStyle, titleMarker } from './styles.ts';
import type { CheckedStyle } from '@mermaid-js/core/svg';
import type { Point } from '@mermaid-js/core/layout';
import { labelSource, layoutLabel, type MeasuredLabel, Style } from '@mermaid-js/core/text';
import { readLabel, type MarkdownWarningContext } from '@mermaid-js/core/text/markdown-warning';
import {
  armOf,
  ascii as asciiSet,
  asciiOptions,
  type Canvas,
  type CellBudget,
  type CellRect,
  cellMeasurer,
  cellWidth,
  type Dir,
  DOWN,
  drawText,
  DX,
  DY,
  glyphFor,
  type GlyphSet,
  graphemes,
  junction,
  LEFT,
  opposite,
  RIGHT,
  sideOf,
  type Sides,
  type Stroke,
  unicode,
  UP,
} from '@mermaid-js/core/ascii';

/** Whether the route still joins the cells immediately outside its two ports. */
export function joinsPorts(points: readonly Point[], source: Point, target: Point): boolean {
  const first = points[0];
  const last = points.at(-1);
  return (
    first?.x === source.x && first.y === source.y && last?.x === target.x && last.y === target.y
  );
}

/** A box by its centre and size. */
export interface Centred {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The cells of a box from its centre and size (the grid model's convention, `LayoutGraph.grid`). */
export function cellRect(b: Centred): CellRect {
  const x = Math.round(b.x - b.width / 2 + 0.5);
  const y = Math.round(b.y - b.height / 2 + 0.5);
  return {
    x,
    y,
    width: Math.round(b.x + b.width / 2 - 0.5) - x + 1,
    height: Math.round(b.y + b.height / 2 - 0.5) - y + 1,
  };
}

/** The direction from `a` to `b`, two cells on one row or column. */
export function dirOf(a: Point, b: Point): Dir {
  if (b.x !== a.x) return b.x > a.x ? RIGHT : LEFT;
  return b.y > a.y ? DOWN : UP;
}

/** The cells a corner polyline passes, in order. */
export function cellsOf(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  points.forEach((p, i) => {
    if (i === 0) return void out.push(p);
    const prev = points[i - 1]!;
    const d = dirOf(prev, p);
    const n = Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y);
    for (let k = 1; k <= n; k++) out.push({ x: prev.x + DX[d] * k, y: prev.y + DY[d] * k });
  });
  return out;
}

/**
 * Draws a line over `cells`, its ends reaching `intoSource` and `intoTarget`. `line.dotted`
 * draws its straight runs with those glyphs; `line.weight` 2 is a thick line.
 */
export function drawLineCells(
  canvas: Canvas,
  glyphs: GlyphSet,
  cells: readonly Point[],
  intoSource: Dir,
  intoTarget: Dir,
  line: { readonly dotted?: Stroke | undefined; readonly weight?: 1 | 2 } = {}
): void {
  const owners = canvas.ownership;
  const automatic = owners && owners.owner === owners.defaultOwner;
  if (automatic) owners.owner = { role: 'connector' };
  const { dotted, weight = 1 } = line;
  const last = cells.length - 1;
  cells.forEach((c, i) => {
    let arms = 0;
    const arm = (d: Dir): void => void (arms |= armOf(d, weight));
    if (i > 0) arm(dirOf(c, cells[i - 1]!));
    if (i < last) arm(dirOf(c, cells[i + 1]!));
    if (i === 0) arm(intoSource);
    if (i === last) arm(intoTarget);
    let glyph = glyphFor(arms, glyphs);
    if (dotted && arms === (armOf(LEFT, weight) | armOf(RIGHT, weight))) glyph = dotted.h;
    if (dotted && arms === (armOf(UP, weight) | armOf(DOWN, weight))) glyph = dotted.v;
    if (glyph) canvas.draw(c.x, c.y, glyph);
  });
  if (automatic) owners.owner = owners.defaultOwner;
}

/**
 * A rule across box `r` on row `y`, its ends merged into the box's sides (`├───┤`): under a
 * header or a title. What is already drawn on the row merges too (a divider crosses it).
 */
export function drawRule(canvas: Canvas, glyphs: GlyphSet, r: CellRect, y: number): void {
  const right = r.x + r.width - 1;
  for (let x = r.x; x <= right; x++) {
    const arms = (x > r.x ? armOf(LEFT, 1) : 0) | (x < right ? armOf(RIGHT, 1) : 0);
    canvas.draw(x, y, glyphFor(arms, glyphs)!);
  }
}

/**
 * A tee where a line leaves a box: on the border cell `end.into` of `end.cell`. With `merge`
 * (the Unicode set) a one-armed stub towards the edge is merged into the border; else, or when
 * nothing merges, the plain tee of `tees`.
 */
export function tee(
  canvas: Canvas,
  tees: Sides,
  merge: boolean,
  end: { readonly cell: Point; readonly into: Dir },
  weight: 1 | 2 = 1
): void {
  const x = end.cell.x + DX[end.into];
  const y = end.cell.y + DY[end.into];
  const out = opposite(end.into);
  const fallback = sideOf(tees, out);
  if (!merge) return void canvas.set(x, y, fallback);
  const stub = glyphFor(armOf(out, weight), unicode)!;
  const merged = junction(canvas.get(x, y), stub);
  canvas.set(x, y, merged === stub ? fallback : merged);
}

/** The text of line `line` of a measured label, its runs joined; empty past its last line. */
export const textOf = (label: MeasuredLabel, line = 0): string =>
  (label.lines[line] ?? []).map((r) => r.text).join('');

/**
 * Writes a label in a box `width` wide at `x`: each line centred, a list left-aligned as one
 * block. `bullet` replaces a list item's own marker (ASCII has no `•`).
 */
export function writeLabel(
  canvas: Canvas,
  label: MeasuredLabel,
  x: number,
  y: number,
  width: number,
  bullet?: string
): void {
  label.lines.forEach((_, i) => {
    let text = textOf(label, i);
    // Only a list item's own marker: a bullet written in the text stays as written.
    if (bullet !== undefined && label.left) text = text.replace(/^(\s*)[•◦]/, `$1${bullet}`);
    const left = x + Math.floor((width - label.width) / 2) + (label.indents[i] ?? 0);
    const centred = x + Math.floor((width - (label.widths[i] ?? 0)) / 2);
    drawText(canvas, label.left ? left : centred, y + i, text);
  });
}

/** `text` in at most `width` cells, cut with `mark` when it is longer. */
export function cut(text: string, width: number, mark: string, emptyAtZero = false): string {
  if (cellWidth(text) <= width) return text;
  if (emptyAtZero && width <= 0) return '';
  let out = '';
  let used = 0;
  for (const g of graphemes(text)) {
    if (used + g.width > width - 1) break;
    out += g.text;
    used += g.width;
  }
  return out + mark;
}

/** Wrap at whitespace or after a zero-width space, which stays in the drawn line (D646). */
function wrapTitle(text: string, width: number): string[] {
  if (cellWidth(text) <= width) return [text];
  const lines: string[] = [];
  let line = '';
  let used = 0;
  let space = '';
  for (const word of text.match(/\s+|[^\s\u200b]+\u200b?|\u200b/gu) ?? []) {
    if (!word.trim()) {
      if (line) space = ' ';
      continue;
    }
    const cells = cellWidth(word);
    if (used > 0 && used + space.length + cells > width) {
      lines.push(line);
      line = '';
      used = 0;
      space = '';
    }
    line += space + word;
    used += space.length + cells;
    space = '';
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * A drawing (a canvas, or its text) without its empty margin: the blank rows at the ends and
 * the common left margin dropped. `top` and `left` are how many rows and columns that took.
 */
export function trimmed(drawn: Canvas | string): { text: string; top: number; left: number } {
  let lines = String(drawn).split('\n');
  let top = 0;
  while (lines.length > 0 && lines[0] === '') {
    lines.shift();
    top++;
  }
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  let margin = Infinity;
  for (const line of lines) if (line) margin = Math.min(margin, line.search(/[^ ]/));
  const left = margin > 0 && Number.isFinite(margin) ? margin : 0;
  if (left > 0) lines = lines.map((l) => l.slice(left));
  return { text: lines.join('\n'), top, left };
}

const TITLE_FONT = { family: 'monospace', size: 1, weight: 400 } as const;

/**
 * The front-matter title's lines as the drawing shows them: read by the label rule (#1368,
 * #1406) with the render's config, so a markdown string's markers (every title's, under
 * `markdownAlwaysOn`) and the tags are gone and a written `\n` breaks the line.
 */
export function measureTextTitle(
  title: string | undefined,
  ctx?: MarkdownWarningContext
): MeasuredLabel | undefined {
  const text = title?.trim();
  if (!text) return undefined;
  const source = ctx ? readLabel(text, undefined, ctx) : labelSource(text);
  return layoutLabel(source.text, TITLE_FONT, Infinity, cellMeasurer, source);
}

/** Measure a heading once and group its formatting loss with this diagram's own warnings (D82).
 * A front-matter title has no AST id. Embedded diagrams report their own warnings separately. */
export function prepareTextTitle(
  title: string | undefined,
  ctx?: MarkdownWarningContext & Pick<TextRenderContext, 'styleCells'>,
  warnings: readonly Warning[] = []
): MeasuredLabel | undefined {
  for (const warning of warnings) ctx?.warn(warning);
  const measured = measureTextTitle(title, ctx);
  const lost = losesLabelStyle(measured, Boolean(ctx?.styleCells));
  if (lost && !warnings.some((w) => w.code === 'ASCII_DROPPED' && w.feature === 'emphasis'))
    ctx?.warn(asciiDropped('emphasis', [], 'support for some inline label styles'));
  return measured;
}

export type TitleMarker = (source: string, left: number, row: number) => void;

// Leading combining marks and controls have no cell to join. U+200B survives even on a
// line of its own (D646). Trim only trailing ASCII spaces, as Canvas.toString does.
function titleRow(line: string): { text: string; cells: number } {
  let text = '';
  let cells = 0;
  let end = 0;
  for (const cluster of graphemes(line)) {
    if (!cells && !cluster.width && cluster.text !== '\u200b') continue;
    text += cluster.text;
    cells += cluster.width;
    if (cluster.text !== ' ') end = text.length;
  }
  return { text: text.slice(0, end), cells };
}

/**
 * Title lines wrapped to `Math.max(width, maxWidth)` when `maxWidth` is given, each centred
 * over `width` cells on its own line.
 */
export function centredTitleLines(
  rawLines: readonly string[],
  width: number,
  maxWidth?: number,
  mark?: TitleMarker,
  budget?: CellBudget
): string[] {
  const wrapped = rawLines.flatMap((line) =>
    maxWidth === undefined ? [line] : wrapTitle(line, Math.max(width, maxWidth))
  );
  // The widest title line must not set the storage width of the other rows.
  const rows: string[] = [];
  wrapped.forEach((line, i) => {
    const row = titleRow(line);
    const start = row.text && row.cells ? Math.max(0, Math.floor((width - row.cells) / 2)) : 0;
    budget?.reserve(Math.max(1, start + row.cells));
    mark?.(line, start, i);
    if (!row.text && !row.cells) return;
    while (rows.length < i) rows.push('');
    rows.push(' '.repeat(start) + row.text);
  });
  return rows.length ? rows : [''];
}

export function textHeading(
  title: MeasuredLabel | undefined,
  body: readonly string[],
  maxWidth?: number,
  mark?: TitleMarker,
  budget?: CellBudget
): string[] {
  if (!title) return [];
  const width = body.reduce((max, line) => Math.max(max, cellWidth(line)), 0);
  const lines = title.lines.map((line) => line.map((run) => run.text).join('')).filter(Boolean);
  return centredTitleLines(lines, width, maxWidth, mark, budget);
}

/**
 * The drawing as text: blank rows at the ends and the common left margin dropped, the title
 * centred over it on the first lines. `ctx`, the render context, gives the label rule its config
 * and the title's `MARKDOWN_NOT_READ` warning its way out; without it the title is read in the
 * default mode.
 */
export function finish(
  canvas: Canvas,
  title: string | MeasuredLabel | undefined,
  maxWidth?: number,
  ctx?: MarkdownWarningContext & Pick<TextRenderContext, 'styleCells'>,
  titleStyle?: CheckedStyle
): string {
  const { text: body, top, left } = trimmed(canvas);
  const lines = body === '' ? [] : body.split('\n');
  const measured = typeof title === 'string' ? prepareTextTitle(title, ctx) : title;
  const mark = titleMarker(ctx?.styleCells, measured, 0, titleStyle);
  const heading = textHeading(measured, lines, maxWidth, mark);
  lines.unshift(...heading);
  canvas.ownership?.finish(left, top, heading, Boolean(mark));
  return lines.join('\n');
}

/** Accessibility metadata is available to SVG consumers and has no visible text cells. */
export function warnTextAccessibility(
  model: { accTitle: string; accDescr: string },
  ctx: Pick<TextRenderContext, 'ast' | 'warn'>
): void {
  if (!model.accTitle && !model.accDescr) return;
  const dropped = droppedFeatures(
    { accessibility: 'accTitle and accDescr' },
    { accessibility: ['AccTitle', 'AccDescr'] }
  );
  dropped.add('accessibility');
  for (const warning of dropped.warnings(ctx.ast)) ctx.warn(warning);
}

/** Whether a label has bold or italic runs, which text output cannot show. */
export const emphasised = (label: MeasuredLabel | undefined): boolean =>
  label?.lines.some((line) =>
    line.some((run) => (run.style & (Style.Bold | Style.Italic)) !== 0)
  ) ?? false;

/** Whether a checked style sets anything. */
export const styled = (s: { readonly shape: object; readonly text: object }): boolean =>
  Object.keys(s.shape).length > 0 || Object.keys(s.text).length > 0;

/** The ids of every node of an AST, by node type, in document order. */
export function statements(
  ast:
    | { readonly type: string; readonly id: string; readonly children?: readonly unknown[] }
    | undefined,
  out: Map<string, string[]>
): void {
  if (!ast) return;
  const list = out.get(ast.type);
  if (list) list.push(ast.id);
  else out.set(ast.type, [ast.id]);
  for (const child of ast.children ?? [])
    statements(child as Parameters<typeof statements>[0], out);
}

/** One feature kind (of a diagram's kinds `F`) that text output dropped (D82). */
export interface AsciiDroppedWarning<F extends string> extends Warning {
  readonly code: 'ASCII_DROPPED';
  readonly feature: F;
  readonly astIds: readonly string[];
}

/** Edges the repair router found no free lane for (D78). */
export interface AsciiRouteWarning extends Warning {
  readonly code: 'ASCII_ROUTE';
  readonly astIds: readonly string[];
}

/** One `ASCII_DROPPED` warning (D82): text output has no `what`. `keys` names what, in brackets. */
export function asciiDropped<F extends string>(
  feature: F,
  astIds: readonly string[],
  what: string,
  keys = ''
): AsciiDroppedWarning<F> {
  return {
    code: 'ASCII_DROPPED',
    feature,
    astIds,
    message: `Text output has no ${what}${keys}; dropped.`,
  };
}

/** The glyph set of the configured `ascii.charset`. */
export const glyphSetOf = (config: Parameters<typeof asciiOptions>[0]): GlyphSet =>
  asciiOptions(config).charset === 'ascii' ? asciiSet : unicode;

/**
 * The `ASCII_ROUTE` warning (D78) for the stretches the repair router found no free lane for,
 * or undefined when there are none. `noun` names the edges; `astIds` gives an edge's AST ids
 * (the edge id itself by default).
 */
export function asciiRoute(
  unresolved: readonly { readonly edge: string }[],
  noun: string,
  astIds: (edge: string) => string | readonly string[] = (edge) => edge
): AsciiRouteWarning | undefined {
  if (unresolved.length === 0) return undefined;
  const edges = [...new Set(unresolved.map((c) => c.edge))];
  return {
    code: 'ASCII_ROUTE',
    astIds: edges.flatMap(astIds),
    message: `No free lane for ${noun} ${edges.join(', ')}; their lines touch other lines or text.`,
  };
}

// The `ASCII_DROPPED` collector that a diagram's `asciiWarnings` fills: the diagram probes its
// own features, and the statements behind each kind are added from the AST.

/** What {@link droppedFeatures} collects into. */
export interface DroppedFeatures<F extends string> {
  /** Text output drops `feature`; `id`, when given, is the AST id of what uses it. */
  readonly add: (feature: F, id?: string) => void;
  /**
   * One `ASCII_DROPPED` warning per kind found, in the order of the `what` table, with the
   * ids of `ast`'s statements of that kind after the ids added. A statement alone is enough:
   * a `classDef` nothing uses still has no text form. `keys` names what a kind dropped.
   */
  warnings(
    ast: Parameters<typeof statements>[0],
    keys?: Readonly<Partial<Record<F, string>>>
  ): AsciiDroppedWarning<F>[];
}

/**
 * A collector of the features one drawing uses that text output drops. `what` says what each
 * kind is, as its warning names it; `statementKinds` the AST node types behind each kind.
 */
export function droppedFeatures<F extends string>(
  what: Readonly<Record<F, string>>,
  statementKinds: Readonly<Partial<Record<F, readonly string[]>>>
): DroppedFeatures<F> {
  const found = new Map<F, Set<string>>();
  const add = (feature: F, id?: string): void => {
    let ids = found.get(feature);
    if (!ids) found.set(feature, (ids = new Set()));
    if (id) ids.add(id);
  };
  return {
    add,
    warnings(ast, keys) {
      const stmts = new Map<string, string[]>();
      statements(ast, stmts);
      const out: AsciiDroppedWarning<F>[] = [];
      for (const feature of Object.keys(what) as F[]) {
        for (const kind of statementKinds[feature] ?? [])
          for (const id of stmts.get(kind) ?? []) add(feature, id);
        const ids = found.get(feature);
        if (ids) out.push(asciiDropped(feature, [...ids], what[feature], keys?.[feature]));
      }
      return out;
    },
  };
}
