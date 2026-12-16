// FlowModel → LayoutGraph: resolves group membership, collapsed subgraphs, class styles and edge
// defaults the way v12's FlowDB.getData did (via the reference implementation's
// src/diagrams/flowchart/graph.ts
// @ 3a2f075), and measures every label
// before layout (DESIGN §6.1).
import type { Dir, LayoutGraph, LayoutGroup } from '@mermaid-js/core/layout';
import { fromPx, pxProfile } from '@mermaid-js/core/internal/layout-runtime';
import { layoutNode, withConfigPins } from '@mermaid-js/shared/layout/pin';
import {
  copyPlacement,
  graphSpacing,
  groupPadding,
  labelledEdge,
  sideways,
} from '@mermaid-js/shared/layout';
import type { CheckedStyle } from '@mermaid-js/core/svg';
import { pointTrim } from '@mermaid-js/shared/svg/arrowheads';
import { styleCache } from '@mermaid-js/shared/svg/document';
import {
  FOLDED_TYPE_SIZE,
  foldedCells,
  foldedSize,
  foldedTypeText,
} from '@mermaid-js/core/svg/folded';
import { textStyle } from '@mermaid-js/shared/svg/graph';
import {
  layoutLabel,
  type FontKey,
  type LabelOptions,
  type MeasuredLabel,
} from '@mermaid-js/core/text';
import type { FlowModel, FlowModelEdge, FlowVertex } from '../parser/index.ts';
import { configLengths, type ConfigLength } from './config-length.ts';
import type { FlowRenderContext, FlowWarning } from './context.ts';
import { curveResolver, curveRouting, LEAD, type CurveKind } from '@mermaid-js/shared/svg/route';
import { configCurve, FLOWCHART_CURVE } from './curve.ts';
import { dirOf, nesting, type Nesting } from './nesting.ts';
import { flowchartConfigDefaults } from '../generated/config-defaults.ts';
import { assetSize } from './assets.ts';
import { embedSize, embedSlot, embedTextSize, type EmbedSlot, type EmbedText } from './embed.ts';
import {
  canonicalShape,
  FLAG_COLLAPSED,
  FLAG_EDGE_LABEL,
  FLAG_EMBED,
  FLAG_FOLDED,
  FLAG_PLAIN,
  FLAG_SOLID,
  shapeDef,
  type ShapeSize,
  type Pads,
} from './shapes.ts';
import { themePads, type Frame, type Shape } from '@mermaid-js/shared/shapes/kit';
import { readLabel } from '@mermaid-js/core/text/markdown-warning';
import {
  groupTitlePositions,
  type GroupTitleOptions,
} from '@mermaid-js/shared/config/group-title-position';

/**
 * Where a subgraph's title sits (mermaid-js/mermaid#2977, D624, D899): its own
 * `id@{ titlePosition: … }`, then `flowchart.groupTitlePosition`, then the top-level key.
 */
const SUBGRAPH_TITLES: GroupTitleOptions = {
  type: 'flowchart',
  bottom: true,
  own: { key: 'titlePosition', noun: 'subgraph' },
};

export interface NodeView {
  id: string;
  ast: string;
  /** A subgraph drawn as a cluster. */
  group: boolean;
  shape: string;
  /** Resolved shape definition for {@link shape}. */
  shapeDef: Shape;
  /** Shape name {@link shapeDef} was resolved for (detects `postLayout` mutations). */
  shapeFor: string;
  label: MeasuredLabel;
  w: number;
  h: number;
  /** Label shift from the centre. */
  dy: number;
  /** Label shift sideways from the centre. */
  dx: number;
  /** The frame the shape's size gave, where its box does not fix it (the cloud's). */
  frame?: Frame | undefined;
  style: CheckedStyle;
  classes: string[];
  parent?: string;
  vertex?: FlowVertex;
  /** An embedded diagram block (ADR-15), drawn in its frame or folded (#670); absent otherwise. */
  block?: 'embed' | 'folded';
  /** An unfolded block: what it holds, `null` for a stand-in frame. */
  embed?: EmbedSlot;
  /** Text output: a block's inner diagram as text, absent when `mermaid` drew none. */
  embedText?: EmbedText;
  /** A folded block (#670): its inner type (empty when unknown) and that type's label. */
  fold?: { readonly type: string; label?: MeasuredLabel };
  /** Nesting depth of a cluster (0 at the top). */
  depth: number;
  /**
   * A subgraph's place in source order (pre-order over nesting, as v12 `declarationIndex`).
   * Subgraphs hidden inside a collapsed one still count, so collapsing does not shift the
   * palette cycle. The renderer turns it into a palette slot (#86).
   */
  order?: number;
}

export interface EdgeView {
  edge: FlowModelEdge;
  /** Layout edge id (the model id, made unique). */
  id: string;
  source: string;
  target: string;
  /** Resolved endpoint views, avoiding repeated `views.get` lookups during rendering. */
  sourceView: NodeView;
  targetView: NodeView;
  label: MeasuredLabel;
  style: CheckedStyle;
  start: string;
  end: string;
  curve: CurveKind;
}

export interface Prepared {
  graph: LayoutGraph;
  /** Clusters, outermost first. */
  groups: NodeView[];
  nodes: NodeView[];
  edges: EdgeView[];
  /** Every subgraph and vertex view by id, clusters included. */
  views: ReadonlyMap<string, NodeView>;
  pads: Pads;
  /** Precomputed feature flags (see `FLAG_*`) for `paints()`. */
  flags: number;
  /**
   * How far down the renderer moves a title at the top of its frame, in px: half of
   * `flowchart.subGraphTitleMargin.top`. `ctx.layout` makes a top title's box taller by `top`
   * (`LayoutGroup.titleRoom`), and the text goes to its foot, `top` below where it is drawn
   * without the key (D936).
   */
  titleTop: number;
}

/**
 * `flowchart.subGraphTitleMargin.top` in px (D936, mermaid-js/mermaid#9222): a title at the top of
 * its frame is drawn this much lower, and the frame grows by as much above its contents. `bottom`
 * changed nothing in v12.4.1, so it is not read. Text output keeps the title on the top border
 * (D82), and the `swimlane` layout places its titles its own way.
 */
function titleMarginTop(
  ctx: FlowRenderContext,
  cells: boolean,
  warn: (w: FlowWarning) => void
): number {
  // The resolver checks no value types: a directive can set it to anything.
  const margin: unknown = ctx.config.flowchart?.subGraphTitleMargin;
  // The `swimlane` layout (a render with `ctx.layoutPart`) places its titles its own way.
  const swimlane = typeof ctx.layoutPart === 'function';
  if (cells || swimlane || margin === undefined) return 0;
  if (typeof margin !== 'object' || margin === null || Array.isArray(margin)) {
    const path = 'flowchart.subGraphTitleMargin';
    warn({
      code: 'FLOWCHART_CONFIG_IGNORED',
      message: `Ignored ${path}: it is not an object such as { top: 20 }; using 0`,
      path,
    });
    return 0;
  }
  // Read as the key `subGraphTitleMargin.top`, so a warning names its whole path.
  const top = (margin as Readonly<Record<string, unknown>>).top;
  if (top === undefined) return 0;
  if (typeof top === 'number' && top >= 0 && top < 1e4) return top;
  const key = 'subGraphTitleMargin.top';
  return configLengths({ [key]: top }, { [key]: 0 }, warn)(key) ?? 0;
}

const ARROWS_NONE: readonly [string, string] = ['none', 'none'];
const ARROWS_POINT: readonly [string, string] = ['none', 'arrow_point'];

function arrows(type: string, stroke: string): readonly [string, string] {
  if (stroke === 'invisible' || type === 'arrow_open') return ARROWS_NONE;
  if (type.startsWith('double_')) {
    const single = type.slice('double_'.length);
    return [single, single];
  }
  return type === 'arrow_circle' || type === 'arrow_cross' ? ['none', type] : ARROWS_POINT;
}

const EMPTY_CLASSES: ReadonlyMap<string, readonly string[]> = new Map();
const MD_SOURCE_OPT = { markdown: true } as const;
const SPACE = 0x20;
// Union of label-source's RE_READ (`\n) and markdown-warning's RE_MAY_WARN (*_<]).
const RE_FAST = /[`\\\n*_<\]]/;

type ThemeMetrics = readonly [number, Pads, FontKey];
// Keyed on a resolved theme's own `value` closure (immutable per ThemeParts): avoids repeating
// theme variable lookups per render and keeps `font` identity for the measurer's 1-slot cache.
const THEME_METRICS = new WeakMap<object, ThemeMetrics>();

function themeMetrics(theme: FlowRenderContext['theme'], pad: number): ThemeMetrics {
  const k = Object.hasOwn(theme, 'value')
    ? (theme as { readonly value: (name: string) => string }).value
    : undefined;
  let e = k && THEME_METRICS.get(k);
  if (e?.[0] !== pad) {
    e = [
      pad,
      themePads(theme, pad),
      { family: theme.value('fontFamily'), size: theme.number('fontSize'), weight: 400 },
    ];
    if (k) THEME_METRICS.set(k, e);
  }
  return e;
}

/** Label option slot: 0 plain node, 1 widened node, 2 edge, 3 group. */
type LabelSlot = 0 | 1 | 2 | 3;

/** Everything the views and the graph are measured with. */
interface Measure {
  readonly ctx: FlowRenderContext;
  readonly font: FontKey;
  readonly pads: Pads;
  readonly wrap: number;
  readonly minWidth: number;
  /** `flowchart.subGraphTitleMargin.top` in px: the room a title at the top gets above it. */
  readonly titleRoom: number;
  /** Character cells: every node is a text-form box (DESIGN §6.3). */
  readonly cells: boolean;
  readonly defClass: boolean;
  /** Shared empty label and unstyled checked style for fast reuse. */
  readonly empty: MeasuredLabel;
  readonly plain: CheckedStyle;
  readonly reuseEmpty: boolean;
  readonly label: (
    text: string,
    markdown: boolean,
    f: FontKey,
    max: number,
    bits?: number,
    slot?: LabelSlot
  ) => MeasuredLabel;
  /**
   * The curve for the given names, strongest first, then the global `curve`, then `rounded`
   * (D733). An unknown name warns once per render (D602).
   */
  readonly curve: (...own: readonly (string | undefined)[]) => CurveKind;
  readonly style: (classes: readonly string[], own?: readonly string[]) => CheckedStyle;
}

/**
 * Measures the model and builds the graph the layout engine gets. Every length comes from the
 * unit profile (D77, R-ARCH-3): px config values are divided by `pxPerUnit`, and the builder's
 * own lengths are `units.builder`. With the px profile the graph is today's, byte for byte.
 */
export function prepare(model: FlowModel, ctx: FlowRenderContext): Prepared {
  const { theme, measurer, inline } = ctx;
  const warn = (w: FlowWarning): void => ctx.warn(w);
  const units = ctx.units ?? pxProfile;
  const flow = ctx.config.flowchart ?? {};
  // flowchart.padding: the classic themes' padding variables are multiples of it (D152).
  const length = configLengths(flow, flowchartConfigDefaults, warn);
  const pad = length('padding') ?? flowchartConfigDefaults.padding!;
  const [, pads, font] = themeMetrics(theme, pad);
  // This is the only place the builder looks at which profile it has.
  const cells = units.id === 'cell';
  const classMap =
    model.classes.length === 0
      ? EMPTY_CLASSES
      : new Map(model.classes.map((c) => [c.id, c.styles]));
  const styleOf = styleCache(classMap, ctx.warn);
  const wrap = fromPx(units, length('wrappingWidth') ?? 0, 'x') || units.builder.wrapWidth;
  const minWidth = length('minNodeWidth') ?? 0;
  const opt = (role: 'node' | 'edge' | 'group', mw?: number): LabelOptions => ({
    inline,
    role,
    minWidth: mw,
    keepWords: !cells,
  });
  const slots: readonly LabelOptions[] = [
    opt('node'),
    opt('node', minWidth || undefined),
    opt('edge'),
    opt('group'),
  ];
  const plainFast = !ctx.config.markdownAlwaysOn;
  const label: Measure['label'] = (text, markdown, f, max, bits = 0, slot = 0) => {
    const base = slots[slot]!;
    if (
      plainFast &&
      !markdown &&
      bits === 0 &&
      text.charCodeAt(text.length - 1) > SPACE &&
      !RE_FAST.test(text)
    )
      return layoutLabel(text, f, max, measurer, base);
    const source = readLabel(text, markdown ? MD_SOURCE_OPT : undefined, ctx);
    const unwrapped = source.markup === 'markdown' && ctx.config.markdownAutoWrap === false;
    const opts =
      bits === 0 && source.markup === 'plain'
        ? base
        : { ...base, markup: source.markup, style: bits };
    return layoutLabel(source.text, f, unwrapped ? Infinity : max, measurer, opts);
  };
  const reuseEmpty = !inline?.boxer;
  const m: Measure = {
    ctx,
    font,
    pads,
    wrap,
    minWidth,
    titleRoom: titleMarginTop(ctx, cells, warn),
    cells,
    defClass: classMap.size > 0 && (classMap.has('default') || classMap.has('node')),
    empty: reuseEmpty ? layoutLabel('', font, 0, measurer) : label('', false, font, 0),
    plain: styleOf([]),
    reuseEmpty,
    label,
    curve: curveResolver(ctx.config.curve, FLOWCHART_CURVE, warn),
    style: styleOf,
  };
  const rootDir = dirOf(model.direction) ?? 'TB';
  const nest = nesting(model, rootDir);
  const { views, groups, nodes, flags: nodeFlags } = nodeViews(model, nest, m);
  const { edges, hasLabel, defaultCurve } = edgeViews(model, nest.collapsedInto, views, m);
  const flags = nodeFlags | (hasLabel ? FLAG_EDGE_LABEL : 0);
  const graph = withConfigPins(
    layoutGraph(rootDir, nest, { model, groups, nodes, edges, defaultCurve }, m, length, warn),
    ctx.config,
    warn
  );
  return { graph, groups, nodes, edges, views, pads: m.pads, flags, titleTop: m.titleRoom / 2 };
}

/** The classes every vertex's style starts from. */
const NODE_CLASSES = ['default', 'node'] as const;

function baseView(
  item: { readonly id: string; readonly ast: string; readonly classes: string[] },
  group: boolean,
  shape: string,
  style: CheckedStyle,
  nest: Nesting,
  m: Measure
): NodeView {
  const { id, ast, classes } = item;
  const hasParents = nest.parentOf.size > 0;
  return {
    id,
    ast,
    group,
    shape,
    shapeDef: shapeDef(shape),
    shapeFor: shape,
    label: m.empty,
    w: 0,
    h: 0,
    dy: 0,
    dx: 0,
    style,
    classes,
    parent: hasParents ? nest.parentOf.get(id) : undefined,
    depth: hasParents ? nest.depthOf(id) : 0,
  };
}

function addSubgraphViews(
  model: FlowModel,
  nest: Nesting,
  m: Measure,
  views: Map<string, NodeView>,
  groups: NodeView[],
  nodes: NodeView[]
): number {
  const { collapsedInto } = nest;
  const hasCollapsed = collapsedInto.size > 0;
  let flags = 0;
  for (const sg of model.subgraphs) {
    if (hasCollapsed && collapsedInto.has(sg.id)) continue;
    const collapsed = nest.isCollapsed(sg.id);
    const view = baseView(
      sg,
      !collapsed,
      collapsed ? 'collapsedGroup' : 'rect',
      sg.classes.length === 0 ? m.plain : m.style(sg.classes),
      nest,
      m
    );
    view.order = nest.order.get(sg.id);
    views.set(sg.id, view);
    if (collapsed) {
      flags |= FLAG_COLLAPSED;
      nodes.push(view);
    } else groups.push(view);
  }
  return flags;
}

function vertexStyleOf(v: FlowVertex, m: Measure): CheckedStyle {
  if (!m.defClass) return m.style(v.classes, v.styles);
  const classes = v.classes.length === 0 ? NODE_CLASSES : [...NODE_CLASSES, ...v.classes];
  return m.style(classes, v.styles);
}

function vertexShape(v: FlowVertex): string {
  if (v.img) return 'img';
  return v.icon ? 'icon' : canonicalShape(v.type);
}

function vertexFlags(view: NodeView, v: FlowVertex, m: Measure): number {
  const sDef = view.shapeDef;
  let flags = (sDef.plain ? FLAG_PLAIN : 0) | (sDef.solid ? FLAG_SOLID : 0);
  if (v.folded) {
    view.block = 'folded';
    view.fold = { type: m.ctx.foldedType?.(v.id) ?? '' };
    flags |= FLAG_FOLDED;
  } else if (v.type === 'embed') {
    view.block = 'embed';
    view.embed = embedSlot(m.ctx, v.id);
    const text = m.cells ? m.ctx.embedText?.(v.id) : undefined;
    if (text) view.embedText = text;
    flags |= FLAG_EMBED;
  }
  return flags;
}

function addVertexViews(
  model: FlowModel,
  nest: Nesting,
  m: Measure,
  views: Map<string, NodeView>,
  nodes: NodeView[]
): number {
  const { collapsedInto } = nest;
  const hasCollapsed = collapsedInto.size > 0;
  const hasSubgraphs = model.subgraphs.length > 0;
  let defaultNodeStyle: CheckedStyle | undefined = m.defClass ? undefined : m.plain;
  let flags = 0;
  for (const v of model.vertices) {
    if (hasCollapsed && collapsedInto.has(v.id)) continue;
    const noOwn = v.classes.length === 0 && v.styles.length === 0;
    const existing = hasSubgraphs ? views.get(v.id) : undefined;
    if (existing) {
      // A vertex named like a subgraph styles the subgraph (v12).
      existing.classes = v.classes;
      existing.style = noOwn ? m.plain : m.style(v.classes, v.styles);
      continue;
    }
    const style = noOwn ? (defaultNodeStyle ??= m.style(NODE_CLASSES)) : vertexStyleOf(v, m);
    const view = baseView(v, false, vertexShape(v), style, nest, m);
    view.vertex = v;
    flags |= vertexFlags(view, v, m);
    views.set(v.id, view);
    nodes.push(view);
  }
  return flags;
}

/** One view per drawn subgraph and vertex, measured; clusters sorted outermost first. */
function nodeViews(
  model: FlowModel,
  nest: Nesting,
  m: Measure
): Pick<Prepared, 'views' | 'groups' | 'nodes' | 'flags'> {
  const views = new Map<string, NodeView>();
  const groups: NodeView[] = [];
  const nodes: NodeView[] = [];
  let flags =
    model.subgraphs.length > 0 ? addSubgraphViews(model, nest, m, views, groups, nodes) : 0;
  flags |= addVertexViews(model, nest, m, views, nodes);
  for (const view of nodes) {
    const v = view.vertex;
    if (v) {
      measureNode(view, v.text, v.labelType === 'markdown', m, v);
      if (view.shape === 'fork' && !m.cells && sideways(nest.flowDir(view.id)))
        [view.w, view.h] = [view.h, view.w];
    } else {
      const sg = nest.subgraphs.get(view.id);
      if (sg) measureNode(view, sg.title, sg.labelType === 'markdown', m);
    }
  }
  // A subgraph's title, a swimlane's lane title included, is read by the label handler as every
  // other flowchart label (#1368).
  for (const view of groups) {
    const sg = nest.subgraphs.get(view.id)!;
    view.label = measureStyledLabel(
      sg.title,
      sg.labelType === 'markdown',
      view.style,
      Infinity,
      m,
      3
    );
  }
  if (groups.length > 1) groups.sort((g, h) => g.depth - h.depth);
  return { views, groups, nodes, flags };
}

function measureStyledLabel(
  text: string,
  markdown: boolean,
  style: CheckedStyle,
  max: number,
  m: Measure,
  slot: LabelSlot
): MeasuredLabel {
  if (style === m.plain) {
    return text === '' && m.reuseEmpty ? m.empty : m.label(text, markdown, m.font, max, 0, slot);
  }
  const [f, bits] = textStyle(style, m.font);
  return m.label(text, markdown, f, max, bits, slot);
}

/** v12 widens vertex labels to minNodeWidth; round shapes and collapsed subgraphs keep theirs. */
const keepsWidth = (shape: string): boolean =>
  shape === 'circle' || shape === 'dbl-circ' || shape === 'collapsedGroup';

/**
 * The label option slot for `measureNode`: `1` (widened to `minWidth`) when the shape widens
 * around its label so a whole-label provider sizes against it as in v12 (D930), else `0`.
 */
function nodeLabelSlot(view: NodeView, m: Measure, v?: FlowVertex): LabelSlot {
  // A folded block (`view.fold`) is a `view.block` too.
  if (m.cells || view.block || v?.img || v?.icon || m.minWidth <= 0) return 0;
  return view.shapeDef.noLabel !== true && !keepsWidth(view.shape) ? 1 : 0;
}

/** A text-form box: the label, its padding and a border cell on each side. */
function measureCells(view: NodeView, m: Measure, f: FontKey): void {
  const { fold, label } = view;
  const lw = label.width;
  const rows = label.lines.length;
  const pad = (m.ctx.units ?? pxProfile).builder.nodePad;
  view.dy = 0;
  if (fold) {
    // The title rows, a divider and the type, centred: as wide as the wider of the two.
    fold.label = m.label(fold.type, false, f, Infinity);
    ({ width: view.w, height: view.h } = foldedCells({ width: lw, rows }, fold.label, pad));
    return;
  }
  if (view.embedText) {
    ({ w: view.w, h: view.h } = embedTextSize(
      view.embedText,
      { width: lw, rows: lw > 0 ? rows : 0 },
      pad
    ));
    return;
  }
  view.w = lw + 2 * (pad.x + 1);
  view.h = rows + 2 * (pad.y + 1);
}

function nodeSizeOf(
  view: NodeView,
  has: boolean,
  f: FontKey,
  m: Measure,
  v?: FlowVertex
): ShapeSize {
  const { width: lw, height: lh } = view.label;
  const { fold } = view;
  if (fold) {
    fold.label = m.label(
      foldedTypeText(fold.type),
      false,
      { ...f, size: FOLDED_TYPE_SIZE },
      Infinity
    );
    const { width, height } = foldedSize(view.label, fold.label, fold.type.length);
    return { w: width, h: height, dy: 0 };
  }
  if (view.block) return embedSize(view.embed, lw, lh);
  if (v?.img || v?.icon) return assetSize(v, lw, lh, m.pads.pad);
  const w = lw > 0 && has && !keepsWidth(view.shape) ? Math.max(lw, m.minWidth) : lw;
  return view.shapeDef.size(w, lh, m.pads);
}

function measureNode(
  view: NodeView,
  text: string,
  markdown: boolean,
  m: Measure,
  v?: FlowVertex
): void {
  const styled = view.style !== m.plain;
  let f = m.font;
  let bits = 0;
  if (styled) [f, bits] = textStyle(view.style, m.font);
  const has = view.shapeDef.noLabel !== true;
  // A folded block without a title shows its id, as a collapsed subgraph does.
  const title = view.fold && !text ? view.id : text;
  // A block's title stays on one line: the strip is as wide as the inner diagram allows.
  const wrap = view.block ? Infinity : m.wrap;
  const shown = has || v?.img || v?.icon ? title : '';
  view.label =
    shown === '' && !styled && m.reuseEmpty
      ? m.empty
      : m.label(shown, markdown, f, wrap, bits, nodeLabelSlot(view, m, v));
  if (m.cells) {
    measureCells(view, m, f);
    return;
  }
  const s = nodeSizeOf(view, has, f, m, v);
  view.w = s.w;
  view.h = s.h;
  view.dy = s.dy;
  view.dx = s.dx ?? 0;
  view.frame = s.frame;
}

function uniqueEdgeId(base: string, ids: Set<string>): string {
  const prev = ids.size;
  ids.add(base);
  if (ids.size !== prev) return base;
  let id = `${base}#2`;
  for (let n = 3; ids.has(id); n++) id = `${base}#${n}`;
  ids.add(id);
  return id;
}

/** One view per drawn edge; edges into a collapsed subgraph end at it, and a loop it hides goes. */
function edgeViews(
  model: FlowModel,
  collapsedInto: ReadonlyMap<string, string>,
  views: ReadonlyMap<string, NodeView>,
  m: Measure
): { edges: EdgeView[]; hasLabel: boolean; defaultCurve: CurveKind | undefined } {
  const edges: EdgeView[] = [];
  const hasCollapsed = collapsedInto.size > 0;
  const ids = new Set<string>();
  const edgeWrap = (m.ctx.units ?? pxProfile).builder.edgeWrap;
  const defaultDecls = model.defaultStyle;
  let defaultStyle: CheckedStyle | undefined;
  let defaultCurve: CurveKind | undefined;
  let hasLabel = false;
  const make = (e: FlowModelEdge, sourceView: NodeView, targetView: NodeView): EdgeView => {
    const ar = arrows(e.type, e.stroke);
    let style: CheckedStyle;
    if (e.classes.length === 0 && !e.style?.length) {
      style = defaultDecls?.length ? (defaultStyle ??= m.style([], defaultDecls)) : m.plain;
    } else {
      let decls = e.style;
      if (defaultDecls?.length) decls = decls?.length ? [...defaultDecls, ...decls] : defaultDecls;
      style = m.style(e.classes, decls);
    }
    const label = measureStyledLabel(e.text, e.labelType === 'markdown', style, edgeWrap, m, 2);
    if (label.width > 0) hasLabel = true;
    return {
      edge: e,
      id: uniqueEdgeId(e.id, ids),
      source: sourceView.id,
      target: targetView.id,
      sourceView,
      targetView,
      label,
      style,
      start: ar[0],
      end: ar[1],
      curve:
        e.interpolate === undefined
          ? (defaultCurve ??= m.curve(model.defaultInterpolate, configCurve(model, m.ctx.config)))
          : m.curve(e.interpolate),
    };
  };
  for (const e of model.edges) {
    const source = hasCollapsed ? (collapsedInto.get(e.start) ?? e.start) : e.start;
    const target = hasCollapsed ? (collapsedInto.get(e.end) ?? e.end) : e.end;
    const sourceView = views.get(source);
    const targetView = views.get(target);
    if (!sourceView || !targetView) continue;
    if (
      hasCollapsed &&
      source === target &&
      (collapsedInto.has(e.start) || collapsedInto.has(e.end))
    )
      continue;
    edges.push(make(e, sourceView, targetView));
  }
  return { edges, hasLabel, defaultCurve };
}

/** The graph the layout engine gets, every length from the unit profile. */
function layoutGraph(
  rootDir: Dir,
  nest: Nesting,
  {
    model,
    groups,
    nodes,
    edges,
    defaultCurve,
  }: Pick<Prepared, 'groups' | 'nodes' | 'edges'> & {
    model: FlowModel;
    defaultCurve: CurveKind | undefined;
  },
  m: Measure,
  length: ConfigLength,
  warn: (w: FlowWarning) => void
): LayoutGraph {
  const units = m.ctx.units ?? pxProfile;
  const b = units.builder;
  const { theme, config } = m.ctx;
  const rootSideways = sideways(rootDir);
  const head = pointTrim(theme.number('arrowheadGap'), theme.number('arrowheadLength')) + LEAD;
  const spacing = graphSpacing(
    units,
    rootDir,
    length,
    fromPx(units, head, rootSideways ? 'x' : 'y')
  );
  const curve = defaultCurve ?? m.curve(model.defaultInterpolate, configCurve(model, config));
  const titleAt =
    !m.cells &&
    (groups.length > 0 ||
      config.flowchart?.groupTitlePosition !== undefined ||
      config.groupTitlePosition !== undefined)
      ? groupTitlePositions(config, SUBGRAPH_TITLES, warn)
      : undefined;
  const hasSubgraphs = nest.subgraphs.size > 0;
  const onGrid = units.grid !== undefined;
  const spanOf = (n: NodeView): number | undefined => {
    if (m.cells || n.shape === 'img' || n.shape === 'icon') return undefined;
    if (!n.shapeDef.span) return 0;
    return Math.max(
      0,
      n.shapeDef.span(n.w, n.h, hasSubgraphs ? sideways(nest.flowDir(n.id)) : rootSideways)
    );
  };
  const layoutGroups: LayoutGroup[] =
    groups.length === 0
      ? []
      : groups.map((g): LayoutGroup => {
          const sg = nest.subgraphs.get(g.id);
          const titled = g.label.height > 0;
          const group: LayoutGroup = { id: g.id, padding: groupPadding(b, titled) };
          if (titled) {
            if (titleAt)
              Object.assign(
                group,
                titleAt({ value: sg?.metadata?.titlePosition, id: g.id, ast: g.ast })
              );
            group.title = { width: g.label.width, height: g.label.height };
            if (m.titleRoom > 0) group.titleRoom = fromPx(units, m.titleRoom, 'y');
          }
          if (g.parent !== undefined) group.parent = g.parent;
          copyPlacement(group, sg?.metadata);
          const d = dirOf(sg?.dir);
          if (d) group.direction = d;
          const algorithm = sg?.metadata?.algorithm;
          if (typeof algorithm === 'string') group.algorithm = algorithm;
          return group;
        });
  const padPx = onGrid ? undefined : length('diagramPadding');
  const graph: LayoutGraph = {
    direction: rootDir,
    nodes: nodes.map((n) =>
      layoutNode(n, spanOf(n), m.cells ? undefined : n.vertex?.pin, n.vertex?.metadata)
    ),
    groups: layoutGroups,
    edges: edges.map((e) => {
      const edge = labelledEdge(b, e.id, e.source, e.target, e.label, e.edge.length ?? 1);
      const source = e.start !== 'none';
      const target = e.end !== 'none';
      if (source || !target) edge.heads = { source, target };
      return edge;
    }),
    ...spacing,
    // Text output trims the empty margin, so in cells a margin would only eat into
    // `availableWidth` (`ascii.maxWidth`, D84): the profile's own (0) applies.
    diagramPadding: padPx === undefined ? b.diagramPadding : fromPx(units, padPx, 'x', 0),
    // On the grid routes are always square (D78): curves have no text form (D82).
    routing: onGrid ? 'stepped' : curveRouting(curve),
    headRoom: b.headRoom,
    metrics: units.engine,
  };
  if (onGrid) graph.grid = units.grid;
  return graph;
}
