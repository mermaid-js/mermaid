/**
 * The typed SVG writer (DESIGN §7.1, ADR-3): the only way to produce markup. One API,
 * two backings with byte-identical output: streaming into a string (default) and the
 * compact tree used when a `postRender` hook is registered.
 */
import { BLANK_REL, GRADIENT_FIXED, PLAIN_ATTRS, TEXT_HOLDERS } from './allowlist.ts';
import { checkName, checkTag, formatChecked, recordOf } from './encode.ts';
import { esc, escAttr, num } from './escape.ts';
import { isBuilt, pathBuilder, transforms, translate, type PathBuilder } from './path.ts';
import { checkColor, hash36, rootStyleAttr, styleScope } from './style.ts';
import { CompactTree, type SvgTree } from './tree.ts';
import type {
  AllowedTag,
  Attrs,
  EmbeddedSvg,
  GradientRef,
  LinearGradient,
  LinkTarget,
  SafeUrl,
  SvgGradient,
  ThemeStyleSheet,
} from './types.ts';

/** Checked hyperlink metadata attached to a label span or inline box. */
export interface LabelLink {
  readonly href: SafeUrl;
  readonly target?: LinkTarget;
  readonly title?: string;
}

/** One run of text with uniform emphasis. */
export interface LabelSpan {
  readonly text: string;
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
  readonly strike?: boolean;
  /** Extra checked attributes for this span's `<tspan>` (for example a theme font). */
  readonly attrs?: Attrs;
  /** `'box'` for an inline box ({@link LabelBoxSpan}); text spans leave it out. */
  readonly kind?: 'box';
  /**
   * Advance width in px. The label layout always sets it; the writer needs it only for a label
   * that holds a box, whose lines it then positions itself.
   */
  readonly width?: number;
  /** Hyperlink wrapping this span or inline box when drawn in SVG. */
  readonly link?: LabelLink;
}

/**
 * A detached piece of markup: an element, its attributes and its children. The writer replays
 * it through `open`/`leaf`/`text`/`close`, so it is held to the same allow-list (R-SEC-2).
 */
export interface SvgFragment {
  readonly tag: AllowedTag;
  readonly attrs?: Attrs;
  /** Child elements, and character data (only inside `text`/`tspan`/`title`/`desc`). */
  readonly children?: readonly (SvgFragment | string)[];
}

/**
 * A measured box that an extension supplies for a delimited span of label text (D177): typeset
 * math, icons. Lengths are px. `node` is drawn with the box's top-left corner at its origin.
 */
export interface InlineBox {
  readonly width: number;
  readonly height: number;
  /** Distance from the top of the box to its baseline, which sits on the line's baseline. */
  readonly baseline: number;
  readonly node: SvgFragment;
  /**
   * True when boxing the same label at a smaller `font.size` is guaranteed to be no wider and no
   * taller (e.g. unwrapped HTML labels), allowing layouts to search font sizes instead of stepping.
   */
  readonly monotone?: boolean;
}

/** An inline box in a label line. `text` is its source as written (`$$x^2$$`). */
export type LabelBoxSpan = LabelSpan & InlineBox & { readonly kind: 'box' };

/**
 * A measured label, as the label layout produces it. Lines are drawn centred on a point;
 * `baseline` is the distance from the top of a line box to its baseline (from the
 * measurer's ascent/descent), so no font-size heuristic is needed here.
 */
export interface LabelBox {
  readonly lines: readonly (readonly LabelSpan[])[];
  /** Height of one line box. */
  readonly lineHeight: number;
  /** Height of the whole label (normally `lines.length * lineHeight`). */
  readonly height: number;
  /** Distance from the top of a line box to its baseline. */
  readonly baseline: number;
  /**
   * Draw the lines left-aligned as one block (bullet lists): each line starts `indents[i]` from
   * the left edge of a box `width` wide centred on the point. Needs `width`.
   */
  readonly left?: boolean;
  /** Width of the widest line, its indent included. */
  readonly width?: number;
  /** Offset of each line from the left edge of the box. */
  readonly indents?: readonly number[];
  /**
   * Distance from the top of the label to each line's baseline, set when a box taller than the
   * font grows its line. Without it, line `i`'s baseline is `i * lineHeight + baseline`.
   */
  readonly baselines?: readonly number[];
  /** Called once when an inline label link is flattened inside an enclosing `<a>` (e.g. `click`). */
  readonly onNestedLink?: () => void;
}

/**
 * What an outline draws (D302): a node's shape, a part of one (a compartment, an underlay), a
 * divider line inside a node, a small mark (a dot, a cross), a group's frame, an edge line, or
 * the box of an edge label (D630).
 */
export type OutlineRole = 'node' | 'part' | 'divider' | 'mark' | 'group' | 'edge' | 'label';

/** The elements an outline can be. */
export type OutlineTag = 'rect' | 'circle' | 'ellipse' | 'polygon' | 'line' | 'path';

/**
 * Where an outline drawer writes its replacement: `<g>` groups and `<path>` leaves only. Core
 * checks every tag and attribute name, and that each `open` has its `close` within one `draw`.
 */
export interface OutlineSink {
  open(tag: 'g', attrs?: Attrs): void;
  leaf(tag: 'path', attrs?: Attrs): void;
  close(): void;
  /** A builder for `d` values, as `SvgWriter.path()`. */
  path(): PathBuilder;
}

/**
 * The drawer the writer calls for each outline: writes the replacement into `sink` and returns
 * true, or returns false for the plain leaf. The draw step installs the active extension's
 * drawer, already checked (`HookRun.outline`).
 */
export type OutlineDraw = (
  role: OutlineRole,
  tag: OutlineTag,
  attrs: Attrs,
  sink: OutlineSink
) => boolean;

export interface SvgWriter {
  open(tag: AllowedTag, attrs?: Attrs): void;
  close(): void;
  leaf(tag: AllowedTag, attrs?: Attrs): void;
  /**
   * A shape outline (D302): exactly `leaf(tag, attrs)` unless an extension's drawer is active,
   * which may draw it another way (hand-drawn). Arrowheads and text are not outlines; an edge
   * label's box is, as role `label` (D630).
   */
  outline(role: OutlineRole, tag: OutlineTag, attrs?: Attrs): void;
  /**
   * An edge line drawn plain in every look, for the types v12 never sketched (D301, D447):
   * exactly `leaf('path', attrs)`, never given to an outline drawer, yet found by the shared
   * edge-path step as `outline('edge', 'path', …)` is, so line hops apply to it (D537, #655).
   */
  plainEdge(attrs: Attrs): void;
  /** Character data, always escaped. Only `text`, `tspan`, `title` and `desc` hold text. */
  text(content: string): void;
  /** A measured label centred on (x, y), as `<text>`/`<tspan>`. */
  label(box: LabelBox, x: number, y: number, attrs?: Attrs): void;
  /** A builder for `d` values; numbers are formatted to two decimals. */
  path(): PathBuilder;
  /**
   * The `theme: 'auto'` style sheet, as a `<style>` child of the root `<svg>` (R-THEME-8).
   * `assertInert` accepts it only with `themeStyle: true`.
   */
  styleSheet(css: ThemeStyleSheet): void;
  /**
   * A user-space linear gradient (D391), as the paint for `fill` or `stroke`. The writer owns
   * the element: `finish()` writes it into the root's `<defs>` with the id
   * `<scope>-g-<hash of the ends and stops>`, once however often it is asked for in a render.
   */
  linearGradient(gradient: LinearGradient): GradientRef;
  /**
   * An embedded diagram's finished root `<svg>` (ADR-15), spliced in as one unit inside the
   * open element. It keeps its own `<style>`, `<defs>` and ids: `assertInert` checks each
   * nested root as a scope of its own.
   */
  embed(svg: EmbeddedSvg): void;
}

export interface WriterOptions {
  /**
   * The render's gradient (D182), `Theme.gradient()`. When an element's `fill` or `stroke`
   * is `url(#<id>)`, `finish()` writes it as the root's first child.
   */
  readonly gradient?: SvgGradient;
  /**
   * Internal: the active outline drawer (D302), which gets the writer itself as its sink. Only
   * the draw step sets it, with a drawer already guarded by `HookRun.outline` (the D302 sink
   * rules). Without one, `outline` is `leaf`.
   */
  readonly outline?: OutlineDraw;
  /**
   * The render's id prefix, read on the first `linearGradient()` call: its `styleScope` starts
   * every user-space gradient id (D391). `mermaid` when left out.
   */
  readonly idPrefix?: () => string;
  /** `false`: write no `data-ast` attribute (R-PARSE-8), whatever the caller passes. */
  readonly dataAst?: boolean;
}

const AST = 'data-ast';

/** `attrs` without `data-ast`, for a render that draws none. */
const withoutAst = (attrs: Attrs | undefined): Attrs | undefined =>
  attrs?.[AST] === undefined ? attrs : { ...attrs, [AST]: undefined };

const NO_ATTRS: Attrs = Object.freeze({});

/**
 * The stream writer's `PLAIN_ATTRS` in a null-prototype record: each holds its keyword list (`k`,
 * undefined when empty, six at most) and prefix (`p`, ` name="`). Made once at load.
 */
const PLAIN = Object.create(null) as Record<
  string,
  { readonly k?: readonly string[]; readonly p: string; readonly t: number } | undefined
>;
const ATTR_KIND: Readonly<Record<string, number>> = {
  d: 1,
  transform: 1,
  style: 2,
  stroke: 3,
  fill: 3,
  class: 4,
  'stroke-width': 4,
  filter: 4,
};
for (const [n, k] of PLAIN_ATTRS)
  PLAIN[n] = {
    k: k.size ? [...k] : undefined,
    p: ` ${n}="`,
    t: ATTR_KIND[n] ?? 0,
  };

/** `TEXT_HOLDERS`, for a check with one property load. */
const HOLDERS = recordOf(TEXT_HOLDERS);

/** `url(#id)`, the value an outline that refers to the gradient carries. */
const refOf = (g: SvgGradient | undefined): string | undefined =>
  g === undefined ? undefined : `url(#${g.id})`;

const FIXED = Object.entries(GRADIENT_FIXED)
  .map(([k, v]) => ` ${k}="${v}"`)
  .join('');

/** A `<linearGradient>`'s two stops, `from` at 0 and `to` at 1, and its end tag. */
const stopsAndEnd = (from: string, to: string) =>
  `<stop offset="0" stop-color="${escAttr(from)}"/><stop offset="1" stop-color="${escAttr(to)}"/></linearGradient>`;

/**
 * The render's user-space gradients (D391), keyed by their written ends and stops, so equal
 * ones share an id. A hash that two different gradients share is hashed again, so ids stay
 * unique within the render.
 */
class UserGradients {
  private readonly m = new Map<string, string>();
  private readonly t = new Set<string>();
  o = '';

  constructor(private readonly s: string) {}

  ref(g: LinearGradient): GradientRef {
    for (const c of [g.from, g.to])
      if (checkColor(c) !== c) throw new TypeError(`${JSON.stringify(c)} is not a stop colour`);
    const y = num(g.y ?? 0);
    const ends = ` x1="${num(g.x1)}" y1="${y}" x2="${num(g.x2)}" y2="${y}"`;
    const key = ends + g.from + ' ' + g.to;
    let id = this.m.get(key);
    if (id === undefined) {
      let k = key;
      while (this.t.has((id = `${this.s}-g-${hash36(k)}`))) k += ' ';
      this.m.set(key, id);
      this.t.add(id);
      this.o +=
        `<linearGradient id="${id}" gradientUnits="userSpaceOnUse"${ends}>` +
        stopsAndEnd(g.from, g.to);
    }
    return `url(#${id})` as GradientRef;
  }
}

/**
 * `svg` with the gradients' `<defs>` as the root's first child: the render's gradient (D182)
 * when an element refers to it, then the user-space ones (D391). Both backings escape `>` in
 * attribute values, so the first `>` ends the root's start tag.
 */
function withDefs(svg: string, g: SvgGradient | undefined, user: UserGradients | undefined) {
  if (g === undefined && !user) return svg;
  const end = svg.indexOf('>');
  if (end < 0 || svg[end - 1] === '/')
    throw new Error('SvgWriter: the gradient is referred to by an empty root');
  const defs =
    '<defs>' +
    (g ? `<linearGradient id="${escAttr(g.id)}"${FIXED}>` + stopsAndEnd(g.start, g.stop) : '') +
    (user?.o ?? '') +
    '</defs>';
  return svg.slice(0, end + 1) + defs + svg.slice(end + 1);
}

/** The writer's user-space gradients, made on the first `linearGradient()` call. */
const usersOf = (idPrefix: (() => string) | undefined) =>
  new UserGradients(styleScope(idPrefix ? idPrefix() : 'mermaid'));

function checkSheetParent(top: string | undefined, depth: number): void {
  if (top !== 'svg' || depth !== 1)
    throw new TypeError('A theme style sheet must be a child of the root <svg>');
}

export interface StreamSvgWriter extends SvgWriter {
  /** The markup written so far. Throws if an element is still open. */
  finish(): string;
  /** Internal: `[width, height]` from the root `<svg>`'s numeric `viewBox`, when captured. */
  readonly rootSize?: readonly [number, number];
}

export interface TreeSvgWriter extends SvgWriter {
  /** The tree the writer has built, for `postRender` hooks to edit. */
  readonly tree: SvgTree;
  /** Serialises the (possibly edited) tree. Throws if an element is still open. */
  finish(): string;
}

function textDecoration(span: LabelSpan): Attrs['text-decoration'] {
  if (span.underline) return span.strike ? 'underline line-through' : 'underline';
  return span.strike ? 'line-through' : span.attrs?.['text-decoration'];
}

const isPlainSpan = (span: LabelSpan): boolean =>
  !span.bold && !span.italic && !span.underline && !span.strike && !span.attrs;

function spanAttrs(span: LabelSpan, pos: Attrs | undefined): Attrs | undefined {
  if (isPlainSpan(span)) return pos;
  return {
    ...pos,
    ...span.attrs,
    'font-weight': span.bold ? 'bold' : span.attrs?.['font-weight'],
    'font-style': span.italic ? 'italic' : span.attrs?.['font-style'],
    'text-decoration': textDecoration(span),
  };
}

const isBox = (span: LabelSpan): span is LabelBoxSpan => span.kind === 'box';

function openLink(w: SvgWriter, link: LabelLink, underline: boolean): void {
  w.open('a', {
    href: link.href,
    target: link.target,
    'text-decoration': underline ? 'underline' : undefined,
    cursor: 'pointer',
  });
  if (link.title) {
    w.open('title');
    w.text(link.title);
    w.close();
  }
}

/** Switches the open inline `<a>` to match `link`, returning the now-open link. */
function switchLink(
  w: SvgWriter,
  open: LabelLink | undefined,
  link: LabelLink | undefined
): LabelLink | undefined {
  if (
    open === link ||
    (open &&
      link &&
      open.href === link.href &&
      open.target === link.target &&
      open.title === link.title)
  )
    return open;
  if (open) w.close();
  if (link) openLink(w, link, true);
  return link;
}

function writeChildren(
  w: SvgWriter,
  children: readonly (SvgFragment | string)[],
  flattenA: boolean,
  inText: boolean
): boolean {
  let nested = false;
  for (const child of children) {
    if (typeof child === 'string') w.text(child);
    else if (writeFragmentInner(w, child, flattenA, inText)) nested = true;
  }
  return nested;
}

const LINK_ATTRS = new Set(['href', 'target', 'rel', 'cursor']);

function openFlattened(w: SvgWriter, attrs: Attrs | undefined, inText: boolean): boolean {
  let kept: Record<string, unknown> | undefined;
  for (const k in attrs) {
    const v = attrs[k as keyof Attrs];
    if (v !== undefined && !LINK_ATTRS.has(k)) (kept ??= {})[k] = v;
  }
  if (!kept) return false;
  w.open(inText ? 'tspan' : 'g', kept as Attrs);
  return true;
}

function writeFragmentInner(
  w: SvgWriter,
  node: SvgFragment,
  flattenA: boolean,
  inText = false
): boolean {
  const drop = flattenA && node.tag === 'a';
  const children = node.children;
  if (!children?.length) {
    if (!drop) w.leaf(node.tag, node.attrs);
    return drop;
  }
  const wrapped = drop
    ? openFlattened(w, node.attrs, inText)
    : (w.open(node.tag, node.attrs), true);
  const nested = writeChildren(w, children, flattenA, inText || TEXT_HOLDERS.has(node.tag));
  if (wrapped) w.close();
  return drop || nested;
}

/** Replays `node` into `w` through `open`/`leaf`/`text`/`close`, so the allow-list holds. */
export function writeFragment(w: SvgWriter, node: SvgFragment): void {
  writeFragmentInner(w, node, false);
}

function lineWidth(line: readonly LabelSpan[]): number {
  let width = 0;
  for (const span of line) width += span.width ?? 0;
  return width;
}

const leftEdge = (box: LabelBox, cx: number): number | undefined =>
  box.left === true && box.width !== undefined ? cx - box.width / 2 : undefined;

const indentAt = (box: LabelBox, i: number): number => box.indents?.[i] ?? 0;

const anchorOf = (left: number | undefined): 'middle' | 'start' =>
  left === undefined ? 'middle' : 'start';

interface LineLinkState {
  anchor: LabelLink | undefined;
  nested: boolean;
}

interface BoxedRunState extends LineLinkState {
  open: boolean;
  textAttrs: Attrs;
  readonly attrs: Attrs | undefined;
  readonly inAnchor: boolean;
}

function writeLinkedTspan(
  w: SvgWriter,
  span: LabelSpan,
  pos: Attrs | undefined,
  inAnchor: boolean,
  state: LineLinkState
): void {
  if (inAnchor) state.nested ||= span.link !== undefined;
  else state.anchor = switchLink(w, state.anchor, span.link);
  w.open('tspan', spanAttrs(span, pos));
  w.text(span.text);
  w.close();
}

function writeInlineBox(
  w: SvgWriter,
  x: number,
  y: number,
  span: LabelBoxSpan,
  { class: cls, fill, style, 'data-id': id, cursor, transform }: Attrs = NO_ATTRS,
  inAnchor: boolean
): boolean {
  const at = translate(x, y);
  w.open('g', {
    class: cls,
    fill,
    style,
    'data-id': id,
    cursor,
    transform: transform === undefined ? at : transforms(transform, at),
  });
  const linked = span.link !== undefined && !inAnchor;
  if (linked) openLink(w, span.link, false);
  const inner = writeFragmentInner(w, span.node, linked || inAnchor);
  if (linked) w.close();
  w.close();
  return inner || (span.link !== undefined && inAnchor);
}

function writeTextLine(
  w: SvgWriter,
  line: readonly LabelSpan[],
  x: number,
  y: number,
  inAnchor: boolean
): boolean {
  if (line.length === 0) {
    w.open('tspan', { x, y });
    w.text(' ');
    w.close();
    return false;
  }
  const state: LineLinkState = { anchor: undefined, nested: false };
  for (let j = 0; j < line.length; j++) {
    writeLinkedTspan(w, line[j] as LabelSpan, j === 0 ? { x, y } : undefined, inAnchor, state);
  }
  if (state.anchor) w.close();
  return state.nested;
}

function writeBoxedLine(
  w: SvgWriter,
  line: readonly LabelSpan[],
  x0: number,
  y: number,
  state: BoxedRunState
): void {
  let x = x0;
  let placed = false;
  state.anchor = undefined;
  for (const span of line) {
    if (isBox(span)) {
      state.anchor = switchLink(w, state.anchor, undefined);
      if (state.open) {
        w.close();
        state.open = false;
      }
      state.nested =
        writeInlineBox(w, x, y - span.baseline, span, state.attrs, state.inAnchor) || state.nested;
      placed = false;
      x += span.width;
      continue;
    }
    if (!state.open) {
      w.open('text', state.textAttrs);
      state.textAttrs = { ...state.textAttrs, id: undefined, [AST]: undefined };
      state.open = true;
    }
    writeLinkedTspan(w, span, placed ? undefined : { x, y }, state.inAnchor, state);
    placed = true;
    x += span.width ?? 0;
  }
  if (state.anchor) w.close();
}

/**
 * A label with inline boxes: every line is placed from its measured widths, with
 * `text-anchor: start`, so the text after a box starts where the box ends. Text runs and inline
 * `<g>` boxes are interleaved in DOM reading order (#9293) so assistive technology announces
 * surrounding text and inline formulas, icons or images in sequence; consecutive text runs
 * without an intervening box share one `<text>`, and each box is translated to its top-left
 * corner with its baseline on the line's, carrying the label's paint, interaction ID and cursor.
 */
function writeBoxed(
  w: SvgWriter,
  box: LabelBox,
  cx: number,
  cy: number,
  attrs: Attrs | undefined,
  inAnchor: boolean
): void {
  const top = cy - box.height / 2;
  const left = leftEdge(box, cx);
  const baselines = box.baselines;
  const state: BoxedRunState = {
    anchor: undefined,
    nested: false,
    open: false,
    textAttrs: { ...attrs, 'text-anchor': 'start', 'xml:space': 'preserve' },
    attrs,
    inAnchor,
  };
  for (let i = 0; i < box.lines.length; i++) {
    const line = box.lines[i] as readonly LabelSpan[];
    const y = top + (baselines ? (baselines[i] as number) : i * box.lineHeight + box.baseline);
    const x = left === undefined ? cx - lineWidth(line) / 2 : left + indentAt(box, i);
    writeBoxedLine(w, line, x, y, state);
  }
  if (state.open) w.close();
  if (state.nested) box.onNestedLink?.();
}

const plainSingle = (only: LabelSpan | undefined, inAnchor: boolean): only is LabelSpan =>
  only !== undefined && !isBox(only) && isPlainSpan(only) && (!only.link || inAnchor);

const canFastSingle = (attrs: Attrs | undefined): boolean =>
  !attrs || (!('x' in attrs) && !('y' in attrs) && !('text-anchor' in attrs));

const canFastMulti = (attrs: Attrs | undefined): boolean =>
  !attrs || (!('text-anchor' in attrs) && !('xml:space' in attrs));

function isPlainLines(lines: readonly (readonly LabelSpan[])[]): boolean {
  for (const line of lines)
    if (line.length > 0 && (line.length !== 1 || !plainSingle(line[0], false))) return false;
  return true;
}

// Written through the primitives; `Stream` has its own plain multi-line path (`writePlainMulti`),
// checked byte-for-byte against `Tree` by the backings corpus (`backings.spec.ts`).
function writeLabel(
  w: SvgWriter,
  box: LabelBox,
  cx: number,
  cy: number,
  attrs: Attrs | undefined,
  inAnchor: boolean
): void {
  const lines = box.lines;
  if (lines.length === 0) return;
  const only = lines.length === 1 && lines[0]!.length === 1 ? lines[0]![0] : undefined;
  if (plainSingle(only, inAnchor)) {
    const left = leftEdge(box, cx);
    if (only.link) box.onNestedLink?.();
    w.open('text', {
      ...attrs,
      x: left === undefined ? cx : left + indentAt(box, 0),
      y: cy - box.height / 2 + box.baseline,
      'text-anchor': anchorOf(left),
    });
    w.text(only.text);
    w.close();
    return;
  }
  if (lines.some((line) => line.some(isBox))) return writeBoxed(w, box, cx, cy, attrs, inAnchor);
  const left = leftEdge(box, cx);
  const top = cy - box.height / 2;
  w.open('text', { ...attrs, 'text-anchor': anchorOf(left), 'xml:space': 'preserve' });
  let nested = false;
  for (let i = 0; i < lines.length; i++) {
    const x = left === undefined ? cx : left + indentAt(box, i);
    const y = top + i * box.lineHeight + box.baseline;
    if (writeTextLine(w, lines[i] as readonly LabelSpan[], x, y, inAnchor)) nested = true;
  }
  w.close();
  if (nested) box.onNestedLink?.();
}

function cacheCleanAttr(s: Stream, raw: string): string {
  if (raw === s.s0 || raw === s.s1 || raw === s.s2 || raw === s.s3 || raw === s.s4) return raw;
  const e = escAttr(raw);
  if (e === raw) {
    s.s4 = s.s3;
    s.s3 = s.s2;
    s.s2 = s.s1;
    s.s1 = s.s0;
    s.s0 = raw;
  }
  return e;
}

function streamStringAttr(
  s: Stream,
  known: { readonly k?: readonly string[]; readonly t: number } | undefined,
  raw: string
): string {
  const t = known ? known.t : 0;
  if (t === 3) {
    if (raw === 'none') return raw;
    if (s.r !== undefined && raw === s.r) s.rf = true;
    return cacheCleanAttr(s, raw);
  }
  if (t === 4) return cacheCleanAttr(s, raw);
  if (t === 1) return isBuilt(raw) ? raw : escAttr(raw);
  if (t === 2) return rootStyleAttr(raw) || escAttr(raw);
  return known?.k?.includes(raw) ? raw : escAttr(raw);
}

function captureRootSize(s: Stream, raw: unknown): void {
  if (!Array.isArray(raw) || raw.length !== 4) return;
  const vb = raw as readonly number[];
  if (vb[2]! >= 0 && vb[3]! >= 0 && vb.every((n) => (n | 0) === n))
    s.rootSize = [vb[2]! + 0, vb[3]! + 0];
}

function streamAttrChunk(s: Stream, tag: string, name: string, raw: unknown): string {
  const known = PLAIN[name];
  if (known === undefined) checkName(tag, name);
  let val: string;
  if (typeof raw === 'string') val = streamStringAttr(s, known, raw);
  else if (typeof raw === 'number') val = num(raw);
  else {
    val = formatChecked(name, raw);
    if (name === 'viewBox' && tag === 'svg' && s.o === '') captureRootSize(s, raw);
  }
  return (known !== undefined ? known.p : ` ${name}="`) + val + '"';
}

function streamAttrs(s: Stream, tag: string, attrs: Attrs): string {
  let out = '';
  const blank = tag === 'a' && attrs.target === '_blank';
  const dataAst = s.da;
  let rel = false;
  for (const name in attrs) {
    const raw = (attrs as Record<string, unknown>)[name];
    if (raw === undefined || (!dataAst && name === AST)) continue;
    if (blank && name === 'rel') {
      rel = true;
      out += ` rel="${BLANK_REL}"`;
    } else out += streamAttrChunk(s, tag, name, raw);
  }
  if (blank && !rel) out += ` rel="${BLANK_REL}"`;
  return out;
}

function streamFlush(s: Stream): void {
  if (s.p) {
    s.o += '>';
    s.p = false;
  }
}

function streamBegin(s: Stream, tag: AllowedTag, attrs: Attrs | undefined, close: string): void {
  checkTag(tag);
  const a = attrs ? streamAttrs(s, tag, attrs) : '';
  const lead = s.p ? '><' : '<';
  s.p = close === '';
  s.o += lead + tag + a + close;
}

function writePlainSingle(
  s: Stream,
  only: LabelSpan,
  box: LabelBox,
  x: number,
  y: number,
  attrs: Attrs | undefined
): void {
  const left = leftEdge(box, x);
  if (only.link) box.onNestedLink?.();
  const a = attrs ? streamAttrs(s, 'text', attrs) : '';
  const lx = num(left === undefined ? x : left + indentAt(box, 0));
  const ly = num(y - box.height / 2 + box.baseline);
  const t = esc(only.text);
  streamFlush(s);
  s.o += `<text${a} x="${lx}" y="${ly}" text-anchor="${anchorOf(left)}"${t === '' ? '/>' : `>${t}</text>`}`;
}

function writePlainMulti(
  s: Stream,
  lines: readonly (readonly LabelSpan[])[],
  box: LabelBox,
  x: number,
  y: number,
  attrs: Attrs | undefined
): void {
  const left = leftEdge(box, x);
  const a = attrs ? streamAttrs(s, 'text', attrs) : '';
  const top = y - box.height / 2;
  const bx = left === undefined ? num(x) : '';
  let body = '';
  for (let i = 0; i < lines.length; i++) {
    const lx = left === undefined ? bx : num(left + indentAt(box, i));
    const ly = num(top + i * box.lineHeight + box.baseline);
    const line = lines[i]!;
    const text = line.length === 0 ? ' ' : esc(line[0]!.text);
    body += `<tspan x="${lx}" y="${ly}"` + (text === '' ? '/>' : `>${text}</tspan>`);
  }
  streamFlush(s);
  s.o += `<text${a} text-anchor="${anchorOf(left)}" xml:space="preserve">${body}</text>`;
}

class Stream implements StreamSvgWriter {
  o = '';
  private readonly k: string[] = [];
  private a = 0;
  p = false;
  readonly r: string | undefined;
  rf = false;
  private u: UserGradients | undefined;
  s0 = '';
  s1 = '';
  s2 = '';
  s3 = '';
  s4 = '';
  rootSize: readonly [number, number] | undefined;

  constructor(
    private readonly g: SvgGradient | undefined,
    private readonly d: OutlineDraw | undefined,
    private readonly id: (() => string) | undefined,
    readonly da: boolean
  ) {
    this.r = refOf(g);
  }

  linearGradient(g: LinearGradient): GradientRef {
    return (this.u ??= usersOf(this.id)).ref(g);
  }

  open(tag: AllowedTag, attrs?: Attrs): void {
    streamBegin(this, tag, attrs, '');
    this.k.push(tag);
    if (tag === 'a') this.a++;
  }

  close(): void {
    const tag = this.k.pop();
    if (tag === undefined) throw new Error('SvgWriter.close() without a matching open()');
    if (tag === 'a') this.a--;
    if (this.p) {
      this.o += '/>';
      this.p = false;
    } else {
      this.o += '</' + tag + '>';
    }
  }

  leaf(tag: AllowedTag, attrs?: Attrs): void {
    streamBegin(this, tag, attrs, '/>');
  }

  outline(role: OutlineRole, tag: OutlineTag, attrs?: Attrs): void {
    if (!this.d?.(role, tag, attrs ?? NO_ATTRS, this)) streamBegin(this, tag, attrs, '/>');
  }

  plainEdge(attrs: Attrs): void {
    streamBegin(this, 'path', attrs, '/>');
  }

  text(content: string): void {
    const top = this.k[this.k.length - 1];
    if (top === undefined || !HOLDERS[top])
      throw new TypeError(`<${top ?? 'document'}> cannot hold text`);
    const e = esc(content);
    if (e === '') return;
    streamFlush(this);
    this.o += e;
  }

  label(box: LabelBox, x: number, y: number, attrs?: Attrs): void {
    const lines = box.lines;
    const n = lines.length;
    if (n === 0) return;
    const inAnchor = this.a > 0;
    const only = n === 1 && lines[0]!.length === 1 ? lines[0]![0] : undefined;
    if (plainSingle(only, inAnchor) && canFastSingle(attrs)) {
      writePlainSingle(this, only, box, x, y, attrs);
      return;
    }
    if (n > 1 && canFastMulti(attrs) && isPlainLines(lines)) {
      writePlainMulti(this, lines, box, x, y, attrs);
      return;
    }
    writeLabel(this, box, x, y, attrs, inAnchor);
  }

  path(): PathBuilder {
    return pathBuilder();
  }

  styleSheet(css: ThemeStyleSheet): void {
    checkSheetParent(this.k[this.k.length - 1], this.k.length);
    streamFlush(this);
    this.o += '<style>' + esc(css) + '</style>';
  }

  embed(svg: EmbeddedSvg): void {
    if (this.k.length === 0) throw new TypeError('An embedded <svg> must be inside the root');
    streamFlush(this);
    this.o += svg;
  }

  finish(): string {
    if (this.k.length > 0)
      throw new Error(`SvgWriter.finish() with <${this.k[this.k.length - 1]}> still open`);
    return withDefs(this.o, this.rf ? this.g : undefined, this.u);
  }
}

class Tree implements TreeSvgWriter {
  private readonly c = new CompactTree();
  private readonly k: number[] = [0];
  private u: UserGradients | undefined;

  constructor(
    private readonly g: SvgGradient | undefined,
    private readonly d: OutlineDraw | undefined,
    private readonly id: (() => string) | undefined,
    private readonly da: boolean
  ) {}

  linearGradient(g: LinearGradient): GradientRef {
    return (this.u ??= usersOf(this.id)).ref(g);
  }

  get tree(): SvgTree {
    return this.c;
  }

  private get cur(): number {
    return this.k[this.k.length - 1] as number;
  }

  open(tag: AllowedTag, attrs?: Attrs): void {
    const own = this.da ? attrs : withoutAst(attrs);
    this.k.push(this.c.appendElement(this.cur, tag, own));
  }

  close(): void {
    if (this.k.length === 1) throw new Error('SvgWriter.close() without a matching open()');
    this.k.pop();
  }

  leaf(tag: AllowedTag, attrs?: Attrs): void {
    this.c.appendElement(this.cur, tag, this.da ? attrs : withoutAst(attrs));
  }

  plainEdge(attrs: Attrs): void {
    this.leaf('path', attrs);
  }

  outline(role: OutlineRole, tag: OutlineTag, attrs?: Attrs): void {
    if (!this.d?.(role, tag, attrs ?? NO_ATTRS, this)) this.leaf(tag, attrs);
  }

  text(content: string): void {
    this.c.appendTextNode(this.cur, content);
  }

  label(box: LabelBox, x: number, y: number, attrs?: Attrs): void {
    writeLabel(
      this,
      box,
      x,
      y,
      attrs,
      this.k.some((id) => this.c.tagOf(id) === 'a')
    );
  }

  path(): PathBuilder {
    return pathBuilder();
  }

  styleSheet(css: ThemeStyleSheet): void {
    checkSheetParent(this.c.tagOf(this.cur), this.k.length - 1);
    this.c.appendStyleSheet(this.cur, css);
  }

  embed(svg: EmbeddedSvg): void {
    if (this.k.length === 1) throw new TypeError('An embedded <svg> must be inside the root');
    this.c.appendRaw(this.cur, svg);
  }

  finish(): string {
    if (this.k.length > 1) throw new Error('SvgWriter.finish() with an element still open');
    const svg = this.c.serialize();
    // Read from the tree as the hooks left it, so a reference they add or remove counts.
    const ref = refOf(this.g);
    const t = this.c;
    const referred =
      ref !== undefined &&
      t.find((n) => t.getAttr(n, 'stroke') === ref || t.getAttr(n, 'fill') === ref).length > 0;
    return withDefs(svg, referred ? this.g : undefined, this.u);
  }
}

/** The default backing: writes straight into a string buffer. */
export function streamWriter(options?: WriterOptions): StreamSvgWriter {
  return new Stream(
    options?.gradient,
    options?.outline,
    options?.idPrefix,
    options?.dataAst !== false
  );
}

/** The tree backing, for when a `postRender` hook is registered. */
export function treeWriter(options?: WriterOptions): TreeSvgWriter {
  return new Tree(
    options?.gradient,
    options?.outline,
    options?.idPrefix,
    options?.dataAst !== false
  );
}
