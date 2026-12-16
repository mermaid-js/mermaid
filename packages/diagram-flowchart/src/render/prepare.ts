// FlowModel → LayoutGraph: resolves group membership, collapsed subgraphs, class styles and edge
// defaults the way v12's FlowDB.getData did (via the reference implementation's
// src/diagrams/flowchart/graph.ts
// @ 3a2f075), and measures every label
// before layout (DESIGN §6.1).
import type { Dir, LayoutGraph, LayoutGroup } from '@mermaid-js/core/layout';
import { fromPx, pxProfile } from '@mermaid-js/core/layout/runtime';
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
import type { FlowRenderContext } from './context.ts';
import { curveResolver, curveRouting, LEAD, type CurveKind } from '@mermaid-js/shared/svg/route';
import { configCurve, FLOWCHART_CURVE } from './curve.ts';
import { dirOf, nesting, type Nesting } from './nesting.ts';
import { flowchartConfigDefaults } from '../generated/config-defaults.ts';
import { assetSize } from './assets.ts';
import { embedSize, embedSlot, embedTextSize, type EmbedSlot, type EmbedText } from './embed.ts';
import { canonicalShape, shapeDef, type ShapeSize, type Pads } from './shapes.ts';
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

/** Bitmask flags on {@link Prepared.flags} summarizing drawn nodes and edges for `paints()`. */
export const FLAG_PLAIN = 1;
export const FLAG_COLLAPSED = 2;
export const FLAG_FOLDED = 4;
export const FLAG_EMBED = 8;
export const FLAG_SOLID = 16;
export const FLAG_EDGE_LABEL = 32;

export interface NodeView {
  id: string;
  ast: string;
  /** A subgraph drawn as a cluster. */
  group: boolean;
  shape: string;
  /** Resolved shape definition for {@link shape}. */
  shapeDef: Shape;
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
function titleMarginTop(ctx: FlowRenderContext, cells: boolean): number {
  // The resolver checks no value types: a directive can set it to anything.
  const margin: unknown = ctx.config.flowchart?.subGraphTitleMargin;
  // The `swimlane` layout (a render with `ctx.layoutPart`) places its titles its own way.
  const swimlane = typeof ctx.layoutPart === 'function';
  if (cells || swimlane || margin === undefined) return 0;
  if (typeof margin !== 'object' || margin === null || Array.isArray(margin)) {
    const path = 'flowchart.subGraphTitleMargin';
    ctx.warn({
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
  return configLengths({ [key]: top }, { [key]: 0 }, (w) => ctx.warn(w))(key) ?? 0;
}

function vertexShape(v: FlowVertex): string {
  if (v.img) return 'img';
  return v.icon ? 'icon' : canonicalShape(v.type);
}

const ARROWS_NONE: readonly [string, string] = ['none', 'none'];
const ARROWS_POINT: readonly [string, string] = ['none', 'arrow_point'];
const ARROWS_CIRCLE: readonly [string, string] = ['none', 'arrow_circle'];
const ARROWS_CROSS: readonly [string, string] = ['none', 'arrow_cross'];

function arrows(type: string, stroke: string): readonly [string, string] {
  if (stroke === 'invisible' || type === 'arrow_open') return ARROWS_NONE;
  if (type === 'arrow_point') return ARROWS_POINT;
  if (type === 'arrow_circle') return ARROWS_CIRCLE;
  if (type === 'arrow_cross') return ARROWS_CROSS;
  if (type.startsWith('double_')) {
    const single = type.slice('double_'.length);
    return [single, single];
  }
  return ARROWS_POINT;
}

const EMPTY_CLASSES: ReadonlyMap<string, readonly string[]> = new Map();
const EDGE_LABEL_HOW: Pick<LabelOptions, 'role'> = { role: 'edge' };
const GROUP_LABEL_HOW: Pick<LabelOptions, 'role'> = { role: 'group' };

/** Everything the views and the graph are measured with. */
interface Measure {
  readonly ctx: FlowRenderContext;
  readonly font: FontKey;
  readonly pads: Pads;
  readonly wrap: number;
  readonly minWidth: number;
  /** `flowchart.subGraphTitleMargin.top` in px: the room a title at the top gets above it. */
  readonly titleMargin: number;
  /** Character cells: every node is a text-form box (DESIGN §6.3). */
  readonly cells: boolean;
  /** Shared empty label and unstyled checked style for fast reuse. */
  readonly empty: MeasuredLabel;
  readonly unstyled: CheckedStyle;
  readonly canReuseEmpty: boolean;
  readonly label: (
    text: string,
    markdown: boolean,
    f: FontKey,
    max: number,
    bits?: number,
    how?: Pick<LabelOptions, 'role' | 'minWidth'>
  ) => MeasuredLabel;
  /**
   * The curve for the given names, strongest first, then the global `curve`, then `rounded`
   * (D733). An unknown name warns once per render (D602).
   */
  readonly curveOf: (...own: readonly (string | undefined)[]) => CurveKind;
  readonly styleOf: (classes: readonly string[], own?: readonly string[]) => CheckedStyle;
}

/**
 * Measures the model and builds the graph the layout engine gets. Every length comes from the
 * unit profile (D77, R-ARCH-3): px config values are divided by `pxPerUnit`, and the builder's
 * own lengths are `units.builder`. With the px profile the graph is today's, byte for byte.
 */
export function prepare(model: FlowModel, ctx: FlowRenderContext): Prepared {
  const { theme, measurer, inline } = ctx;
  const units = ctx.units ?? pxProfile;
  const flow = ctx.config.flowchart ?? {};
  const font: FontKey = {
    family: theme.value('fontFamily'),
    size: theme.number('fontSize'),
    weight: 400,
  };
  // flowchart.padding: the classic themes' padding variables are multiples of it (D152).
  const length = configLengths(flow, flowchartConfigDefaults, (w) => ctx.warn(w));
  const pad = length('padding') ?? flowchartConfigDefaults.padding!;
  // This is the only place the builder looks at which profile it has.
  const cells = units.id === 'cell';
  const styleOf = styleCache(
    model.classes.length === 0
      ? EMPTY_CLASSES
      : new Map(model.classes.map((c) => [c.id, c.styles])),
    ctx.warn
  );
  const label: Measure['label'] = (text, markdown, f, max, bits = 0, how) => {
    const source = readLabel(text, { markdown }, ctx);
    const unwrapped = source.markup === 'markdown' && ctx.config.markdownAutoWrap === false;
    return layoutLabel(source.text, f, unwrapped ? Infinity : max, measurer, {
      markup: source.markup,
      style: bits,
      inline,
      role: how?.role ?? 'node',
      minWidth: how?.minWidth,
      keepWords: !cells,
    });
  };
  const m: Measure = {
    ctx,
    font,
    pads: themePads(ctx.theme, pad),
    wrap: fromPx(units, length('wrappingWidth') ?? 0, 'x') || units.builder.wrapWidth,
    minWidth: length('minNodeWidth') ?? 0,
    titleMargin: titleMarginTop(ctx, cells),
    cells,
    empty: label('', false, font, 0),
    unstyled: styleOf([]),
    canReuseEmpty: !inline?.boxer,
    label,
    curveOf: curveResolver(ctx.config.curve, FLOWCHART_CURVE, (w) => ctx.warn(w)),
    styleOf,
  };
  const rootDir = dirOf(model.direction) ?? 'TB';
  const nest = nesting(model, rootDir);
  const { views, groups, nodes, flags: nodeFlags } = nodeViews(model, nest, m);
  const curve = m.curveOf(model.defaultInterpolate, configCurve(model, m.ctx.config));
  const { edges, hasLabel } = edgeViews(model, nest.collapsedInto, views, m, curve);
  const flags = nodeFlags | (hasLabel ? FLAG_EDGE_LABEL : 0);
  const graph = withConfigPins(
    layoutGraph(model, rootDir, nest, { groups, nodes, edges, curve }, m, length),
    ctx.config,
    (w) => ctx.warn(w)
  );
  return { graph, groups, nodes, edges, views, pads: m.pads, flags, titleTop: m.titleMargin / 2 };
}

/** The classes every vertex's style starts from. */
const NODE_CLASSES = ['default', 'node'] as const;

function addSubgraphViews(
  model: FlowModel,
  nest: Nesting,
  m: Measure,
  out: { views: Map<string, NodeView>; groups: NodeView[]; nodes: NodeView[] }
): number {
  const { collapsedInto } = nest;
  const hasCollapsed = collapsedInto.size > 0;
  let flags = 0;
  for (const sg of model.subgraphs) {
    if (hasCollapsed && collapsedInto.has(sg.id)) continue;
    const collapsed = nest.isCollapsed(sg.id);
    const shape = collapsed ? 'collapsedGroup' : 'rect';
    const view: NodeView = {
      id: sg.id,
      ast: sg.ast,
      group: !collapsed,
      shape,
      shapeDef: shapeDef(shape),
      label: m.empty,
      w: 0,
      h: 0,
      dy: 0,
      dx: 0,
      style: sg.classes.length === 0 ? m.unstyled : m.styleOf(sg.classes),
      classes: sg.classes,
      parent: nest.parentOf.get(sg.id),
      depth: nest.depthOf(sg.id),
      order: nest.order.get(sg.id),
    };
    out.views.set(sg.id, view);
    if (collapsed) {
      flags |= FLAG_COLLAPSED;
      out.nodes.push(view);
    } else out.groups.push(view);
  }
  return flags;
}

function attachBlock(view: NodeView, v: FlowVertex, m: Measure): number {
  if (v.folded) {
    view.block = 'folded';
    view.fold = { type: m.ctx.foldedType?.(v.id) ?? '' };
    return FLAG_FOLDED;
  }
  if (v.type === 'embed') {
    view.block = 'embed';
    view.embed = embedSlot(m.ctx, v.id);
    const text = m.cells ? m.ctx.embedText?.(v.id) : undefined;
    if (text) view.embedText = text;
    return FLAG_EMBED;
  }
  return 0;
}

function makeVertexView(
  v: FlowVertex,
  nest: Nesting,
  hasSubgraphs: boolean,
  style: CheckedStyle,
  m: Measure
): { view: NodeView; flags: number } {
  const shape = vertexShape(v);
  const sDef = shapeDef(shape);
  const view: NodeView = {
    id: v.id,
    ast: v.ast,
    group: false,
    shape,
    shapeDef: sDef,
    label: m.empty,
    w: 0,
    h: 0,
    dy: 0,
    dx: 0,
    style,
    classes: v.classes,
    parent: hasSubgraphs ? nest.parentOf.get(v.id) : undefined,
    vertex: v,
    depth: hasSubgraphs ? nest.depthOf(v.id) : 0,
  };
  let flags = (sDef.plain ? FLAG_PLAIN : 0) | (sDef.solid ? FLAG_SOLID : 0);
  if (v.folded || v.type === 'embed') flags |= attachBlock(view, v, m);
  return { view, flags };
}

function vertexStyleOf(v: FlowVertex, m: Measure): CheckedStyle {
  const classes = v.classes.length === 0 ? NODE_CLASSES : [...NODE_CLASSES, ...v.classes];
  return m.styleOf(classes, v.styles);
}

function addVertexViews(
  model: FlowModel,
  nest: Nesting,
  m: Measure,
  out: { views: Map<string, NodeView>; nodes: NodeView[] }
): number {
  const { collapsedInto } = nest;
  const hasCollapsed = collapsedInto.size > 0;
  const hasSubgraphs = model.subgraphs.length > 0;
  let defaultNodeStyle: CheckedStyle | undefined;
  let flags = 0;
  for (const v of model.vertices) {
    if (hasCollapsed && collapsedInto.has(v.id)) continue;
    const noOwn = v.classes.length === 0 && v.styles.length === 0;
    const existing = hasSubgraphs ? out.views.get(v.id) : undefined;
    if (existing) {
      // A vertex named like a subgraph styles the subgraph (v12).
      existing.classes = v.classes;
      existing.style = noOwn ? m.unstyled : m.styleOf(v.classes, v.styles);
      continue;
    }
    const style = noOwn ? (defaultNodeStyle ??= m.styleOf(NODE_CLASSES)) : vertexStyleOf(v, m);
    const created = makeVertexView(v, nest, hasSubgraphs, style, m);
    flags |= created.flags;
    out.views.set(v.id, created.view);
    out.nodes.push(created.view);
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
    model.subgraphs.length > 0 ? addSubgraphViews(model, nest, m, { views, groups, nodes }) : 0;
  flags |= addVertexViews(model, nest, m, { views, nodes });
  for (const view of nodes) {
    const v = view.vertex;
    if (v) {
      measureNode(view, v.text, v.labelType === 'markdown', m, v);
      turnBar(view, nest, m.cells);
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
      GROUP_LABEL_HOW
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
  how?: Pick<LabelOptions, 'role' | 'minWidth'>
): MeasuredLabel {
  if (style === m.unstyled) {
    return text === '' && m.canReuseEmpty ? m.empty : m.label(text, markdown, m.font, max, 0, how);
  }
  const [f, bits] = textStyle(style, m.font);
  return m.label(text, markdown, f, max, bits, how);
}

/** A size's label shift sideways, none when it has no `dx`. */
const labelDx = (s: { dx?: number }): number => s.dx ?? 0;

/** v12 widens vertex labels to minNodeWidth; round shapes and collapsed subgraphs keep theirs. */
const keepsWidth = (shape: string): boolean =>
  shape === 'circle' || shape === 'dbl-circ' || shape === 'collapsedGroup';

/**
 * The width `measureNode` widens the node's shape to around its label, or `undefined` when it does
 * not. A whole-label provider is told it, so content sized against the label (an HTML image at
 * `width: 100%`) fills it, as in v12 (D930).
 */
function widenedTo(view: NodeView, m: Measure, v?: FlowVertex): number | undefined {
  // A folded block (`view.fold`) is a `view.block` too.
  if (m.cells || view.block || v?.img || v?.icon || m.minWidth <= 0) return undefined;
  return view.shapeDef.noLabel !== true && !keepsWidth(view.shape) ? m.minWidth : undefined;
}

/** A text-form box: the label, its padding and a border cell on each side. */
function measureCells(view: NodeView, m: Measure, f: FontKey): void {
  const { fold } = view;
  const lw = view.label.width;
  const pad = (m.ctx.units ?? pxProfile).builder.nodePad;
  view.dy = 0;
  if (fold) {
    // The title rows, a divider and the type, centred: as wide as the wider of the two.
    fold.label = m.label(fold.type, false, f, Infinity);
    const rows = view.label.lines.length;
    ({ width: view.w, height: view.h } = foldedCells({ width: lw, rows }, fold.label, pad));
    return;
  }
  if (view.embedText) {
    const rows = lw > 0 ? view.label.lines.length : 0;
    ({ w: view.w, h: view.h } = embedTextSize(view.embedText, { width: lw, rows }, pad));
    return;
  }
  view.w = lw + 2 * (pad.x + 1);
  view.h = view.label.lines.length + 2 * (pad.y + 1);
}

function nodeSizeOf(
  view: NodeView,
  has: boolean,
  f: FontKey,
  m: Measure,
  v?: FlowVertex
): ShapeSize {
  const lw = view.label.width;
  const lh = view.label.height;
  if (view.fold) {
    view.fold.label = m.label(
      foldedTypeText(view.fold.type),
      false,
      { ...f, size: FOLDED_TYPE_SIZE },
      Infinity
    );
    const { width, height } = foldedSize(view.label, view.fold.label, view.fold.type.length);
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
  const styled = view.style !== m.unstyled;
  const [f, bits] = styled ? textStyle(view.style, m.font) : [m.font, 0];
  const has = view.shapeDef.noLabel !== true;
  // A folded block without a title shows its id, as a collapsed subgraph does.
  const title = view.fold && !text ? view.id : text;
  // A block's title stays on one line: the strip is as wide as the inner diagram allows.
  const wrap = view.block ? Infinity : m.wrap;
  const shown = has || v?.img || v?.icon ? title : '';
  const minWidth = widenedTo(view, m, v);
  view.label =
    shown === '' && !styled && m.canReuseEmpty
      ? m.empty
      : m.label(shown, markdown, f, wrap, bits, minWidth === undefined ? undefined : { minWidth });
  if (m.cells) {
    measureCells(view, m, f);
    return;
  }
  const s = nodeSizeOf(view, has, f, m, v);
  view.w = s.w;
  view.h = s.h;
  view.dy = s.dy;
  view.dx = labelDx(s);
  view.frame = s.frame;
}

/** A fork or join bar lies across the flow: 10 × 70 where it runs sideways (v12, D604). */
function turnBar(view: NodeView, nest: Nesting, cells: boolean): void {
  if (view.shape === 'fork' && !cells && sideways(nest.flowDir(view.id)))
    [view.w, view.h] = [view.h, view.w];
}

function edgeOwnDecls(
  defaultDecls: readonly string[] | undefined,
  own: readonly string[] | undefined
): readonly string[] | undefined {
  if (!defaultDecls?.length) return own;
  if (!own?.length) return defaultDecls;
  return [...defaultDecls, ...own];
}

function edgeStyleOf(
  e: FlowModelEdge,
  defaultDecls: readonly string[] | undefined,
  defaultStyle: CheckedStyle | undefined,
  m: Measure
): CheckedStyle {
  if (e.classes.length === 0 && !e.style?.length) return defaultStyle ?? m.unstyled;
  return m.styleOf(e.classes, edgeOwnDecls(defaultDecls, e.style));
}

function uniqueEdgeId(base: string, ids: Set<string>): string {
  let id = base;
  for (let n = 2; ids.has(id); n++) id = `${base}#${n}`;
  ids.add(id);
  return id;
}

interface EdgeBuildState {
  readonly ids: Set<string>;
  readonly edgeWrap: number;
  readonly defaultDecls: readonly string[] | undefined;
  readonly defaultCurve: CurveKind;
  readonly m: Measure;
  defaultEdgeStyle: CheckedStyle | undefined;
  hasLabel: boolean;
}

function makeEdgeView(
  e: FlowModelEdge,
  sourceView: NodeView,
  targetView: NodeView,
  s: EdgeBuildState
): EdgeView {
  const id = uniqueEdgeId(e.id, s.ids);
  const [start, end] = arrows(e.type, e.stroke);
  if (s.defaultEdgeStyle === undefined && s.defaultDecls?.length)
    s.defaultEdgeStyle = s.m.styleOf([], s.defaultDecls);
  const style = edgeStyleOf(e, s.defaultDecls, s.defaultEdgeStyle, s.m);
  const label = measureStyledLabel(
    e.text,
    e.labelType === 'markdown',
    style,
    s.edgeWrap,
    s.m,
    EDGE_LABEL_HOW
  );
  if (label.width > 0) s.hasLabel = true;
  return {
    edge: e,
    id,
    source: sourceView.id,
    target: targetView.id,
    sourceView,
    targetView,
    label,
    style,
    start,
    end,
    // The edge's own curve, then the diagram's: a swimlane-beta's `swimlane.curve`, then
    // `flowchart.curve` (D761), then the global `curve`.
    curve: e.interpolate === undefined ? s.defaultCurve : s.m.curveOf(e.interpolate),
  };
}

/** One view per drawn edge; edges into a collapsed subgraph end at it, and a loop it hides goes. */
function edgeViews(
  model: FlowModel,
  collapsedInto: ReadonlyMap<string, string>,
  views: ReadonlyMap<string, NodeView>,
  m: Measure,
  defaultCurve: CurveKind
): { edges: EdgeView[]; hasLabel: boolean } {
  const edges: EdgeView[] = [];
  const hasCollapsed = collapsedInto.size > 0;
  const state: EdgeBuildState = {
    ids: new Set(),
    edgeWrap: (m.ctx.units ?? pxProfile).builder.edgeWrap,
    defaultDecls: model.defaultStyle,
    defaultCurve,
    m,
    defaultEdgeStyle: undefined,
    hasLabel: false,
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
    edges.push(makeEdgeView(e, sourceView, targetView, state));
  }
  return { edges, hasLabel: state.hasLabel };
}

/** The graph the layout engine gets, every length from the unit profile. */
function layoutGraph(
  model: FlowModel,
  rootDir: Dir,
  nest: Nesting,
  {
    groups,
    nodes,
    edges,
    curve,
  }: Pick<Prepared, 'groups' | 'nodes' | 'edges'> & { curve: CurveKind },
  m: Measure,
  length: ConfigLength
): LayoutGraph {
  const units = m.ctx.units ?? pxProfile;
  const b = units.builder;
  // Config numbers may arrive as strings from front matter, as v12 accepted them. They are px:
  // node spacing runs across the flow and rank spacing along it.
  const fromConfig = (key: string, fallback: number, axis: 'x' | 'y', min: number): number => {
    const px = length(key);
    return px === undefined ? fallback : fromPx(units, px, axis, min);
  };
  // Node spacing runs across the flow and rank spacing along it.
  // D601: a literal rank gap stays literal, but never below an arrowhead and its lead, so the
  // edge between two subframes stays visible (#399).
  const { theme } = m.ctx;
  const rootSideways = sideways(rootDir);
  const head = pointTrim(theme.number('arrowheadGap'), theme.number('arrowheadLength')) + LEAD;
  const spacing = graphSpacing(
    units,
    rootDir,
    length,
    fromPx(units, head, rootSideways ? 'x' : 'y')
  );
  // Text output keeps the title on the top border (D82), so it reads no position and warns of none.
  const titleAt = m.cells
    ? () => undefined
    : groupTitlePositions(m.ctx.config, SUBGRAPH_TITLES, (w) => m.ctx.warn(w));
  const hasSubgraphs = model.subgraphs.length > 0;
  const graph: LayoutGraph = {
    direction: rootDir,
    nodes: nodes.map((n) =>
      layoutNode(
        n,
        // A text-form box leaves the span to the engine's `corner` metric.
        !m.cells && n.shape !== 'img' && n.shape !== 'icon'
          ? Math.max(
              0,
              n.shapeDef.span?.(
                n.w,
                n.h,
                hasSubgraphs ? sideways(nest.flowDir(n.id)) : rootSideways
              ) ?? 0
            )
          : undefined,
        m.cells ? undefined : n.vertex?.pin,
        n.vertex?.metadata
      )
    ),
    groups: groups.map((g): LayoutGroup => {
      const sg = nest.subgraphs.get(g.id);
      const titled = g.label.height > 0;
      // Text output keeps the title on the top border (D82).
      const at =
        titled && !m.cells
          ? titleAt({
              value: sg?.metadata?.titlePosition,
              id: g.id,
              ast: g.ast,
            })
          : undefined;
      const padding = groupPadding(b, titled);
      const group: LayoutGroup = {
        id: g.id,
        padding,
      };
      // A position, or for `auto` the ladder mark that `ctx.layout` reads (D899).
      Object.assign(group, at);
      if (titled) group.title = { width: g.label.width, height: g.label.height };
      // `subGraphTitleMargin.top` (D936): `ctx.layout` makes the title box this much taller once
      // the title's place is known, and not for a title at the bottom (`auto` included). The
      // renderer draws the text at the box's foot.
      if (titled && m.titleMargin > 0) group.titleRoom = fromPx(units, m.titleMargin, 'y');
      if (g.parent !== undefined) group.parent = g.parent;
      copyPlacement(group, sg?.metadata);
      const d = dirOf(sg?.dir);
      if (d) group.direction = d;
      // `@{ algorithm }` is for the layout engine to read (an ELK plugin); layered ignores it.
      const algorithm = sg?.metadata?.algorithm;
      if (typeof algorithm === 'string') group.algorithm = algorithm;
      return group;
    }),
    edges: edges.map((e) => {
      const edge = labelledEdge(b, e.id, e.source, e.target, e.label, e.edge.length ?? 1);
      // The engine takes a head at the target alone as given; others say where theirs are (D682).
      const source = e.start !== 'none';
      const target = e.end !== 'none';
      if (source || !target) edge.heads = { source, target };
      return edge;
    }),
    ...spacing,
    // Text output trims the empty margin, so in cells a margin would only eat into
    // `availableWidth` (`ascii.maxWidth`, D84): the profile's own (0) applies.
    diagramPadding:
      units.grid === undefined
        ? fromConfig('diagramPadding', b.diagramPadding, 'x', 0)
        : b.diagramPadding,
    // On the grid routes are always square (D78): curves have no text form (D82).
    routing: units.grid === undefined ? curveRouting(curve) : 'stepped',
    headRoom: b.headRoom,
    metrics: units.engine,
  };
  if (units.grid !== undefined) graph.grid = units.grid;
  return graph;
}
