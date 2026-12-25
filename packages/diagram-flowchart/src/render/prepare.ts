// FlowModel → LayoutGraph: resolves group membership, collapsed subgraphs, class styles and edge
// defaults the way v12's FlowDB.getData did (via the reference implementation's
// src/diagrams/flowchart/graph.ts
// @ 3a2f075), and measures every label
// before layout (DESIGN §6.1).
import type { Dir, LayoutGraph, LayoutGroup, Side } from '@mermaid-js/core/layout';
import { fromPx, pxProfile } from '@mermaid-js/core/layout';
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
import type { FlowModel, FlowModelEdge, FlowNote, FlowVertex } from '../parser/index.ts';
import { configLengths, type ConfigLength } from './config-length.ts';
import type { FlowRenderContext } from './context.ts';
import { curveResolver, curveRouting, LEAD, type CurveKind } from '@mermaid-js/shared/svg/route';
import { configCurve, FLOWCHART_CURVE } from './curve.ts';
import { dirOf, nesting, type Nesting } from './nesting.ts';
import { flowchartConfigDefaults } from '../generated/config-defaults.ts';
import { assetSize } from './assets.ts';
import { embedSize, embedSlot, embedTextSize, type EmbedSlot, type EmbedText } from './embed.ts';
import { measureStepBadgeHalfWidth, STEP_BADGE_FONT_SIZE } from './step.ts';
import {
  canonicalShape,
  shapeHasLabel,
  shapeSize,
  shapeSpan,
  type ShapeSize,
  type Pads,
} from './shapes.ts';
import { themePads, type Frame } from '@mermaid-js/shared/shapes/kit';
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
  note?: FlowNote;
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
  label: MeasuredLabel;
  style: CheckedStyle;
  start: string;
  end: string;
  curve: CurveKind;
  /** The note's id, on the dashed line to its target, which no statement of its own wrote. */
  note?: string;
  /** Pre-layout half-width of the step number badge when `stepNumbers` is enabled (R-ARCH-3). */
  stepBadgeHalfWidth?: number;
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
  const key = 'subGraphTitleMargin.top';
  const top = (margin as Readonly<Record<string, unknown>>).top;
  return configLengths({ [key]: top }, { [key]: 0 }, (w) => ctx.warn(w))(key) ?? 0;
}

function vertexShape(v: FlowVertex): string {
  if (v.img) return 'img';
  return v.icon ? 'icon' : canonicalShape(v.type);
}

function arrows(type: string, stroke: string): [string, string] {
  if (stroke === 'invisible' || type === 'arrow_open') return ['none', 'none'];
  if (type.startsWith('double_')) {
    const single = type.slice('double_'.length);
    return [single, single];
  }
  return ['none', type === 'arrow_circle' || type === 'arrow_cross' ? type : 'arrow_point'];
}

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
  const m: Measure = {
    ctx,
    font,
    pads: themePads(ctx.theme, pad),
    wrap: fromPx(units, length('wrappingWidth') ?? 0, 'x') || units.builder.wrapWidth,
    minWidth: length('minNodeWidth') ?? 0,
    titleMargin: titleMarginTop(ctx, cells),
    cells,
    // Read by core's label handler (#1368), which also warns of markdown outside a markdown
    // string. `markdownAutoWrap: false` breaks a markdown label only where its source does (v12).
    // v12's HTML labels kept a long word whole (D852, #1547); in cells it is split to fit its box.
    label: (text, markdown, f, max, bits = 0, { role = 'node', minWidth } = {}) => {
      const source = readLabel(text, { markdown }, ctx);
      const unwrapped = source.markup === 'markdown' && ctx.config.markdownAutoWrap === false;
      return layoutLabel(source.text, f, unwrapped ? Infinity : max, measurer, {
        ...source,
        style: bits,
        inline,
        role,
        minWidth,
        keepWords: !cells,
      });
    },
    curveOf: curveResolver(ctx.config.curve, FLOWCHART_CURVE, (w) => ctx.warn(w)),
    styleOf: styleCache(new Map(model.classes.map((c) => [c.id, c.styles])), ctx.warn),
  };
  const rootDir = dirOf(model.direction) ?? 'TB';
  const nest = nesting(model, rootDir);
  const { views, groups, nodes } = nodeViews(model, nest, m);
  const edges = edgeViews(model, nest.collapsedInto, views, m);
  addNotes(model, nest, { views, nodes, edges }, m);
  const graph = withConfigPins(
    layoutGraph(model, rootDir, nest, { groups, nodes, edges }, m, length),
    ctx.config,
    (w) => ctx.warn(w)
  );
  return { graph, groups, nodes, edges, views, pads: m.pads, titleTop: m.titleMargin / 2 };
}

/** The classes every vertex's style starts from. */
const NODE_CLASSES = ['default', 'node'] as const;

/** One view per drawn subgraph and vertex, measured; clusters sorted outermost first. */
function nodeViews(
  model: FlowModel,
  nest: Nesting,
  m: Measure
): Pick<Prepared, 'groups' | 'nodes'> & { views: Map<string, NodeView> } {
  const { collapsedInto, subgraphs } = nest;
  const views = new Map<string, NodeView>();
  const groups: NodeView[] = [];
  const nodes: NodeView[] = [];
  // Every view is measured and styled below; until then it holds the empty label and the style
  // of no declarations, looked up once (it gives no warning).
  const empty = m.label('', false, m.font, 0);
  const unstyled = m.styleOf([]);
  const blank = (id: string, ast: string, group: boolean, shape: string): NodeView => ({
    id,
    ast,
    group,
    shape,
    label: empty,
    w: 0,
    h: 0,
    dy: 0,
    dx: 0,
    style: unstyled,
    classes: [],
    parent: nest.parentOf.get(id),
    depth: nest.depthOf(id),
  });

  for (const sg of model.subgraphs) {
    if (collapsedInto.has(sg.id)) continue;
    const collapsed = nest.isCollapsed(sg.id);
    const view = blank(sg.id, sg.ast, !collapsed, collapsed ? 'collapsedGroup' : 'rect');
    view.classes = sg.classes;
    view.style = m.styleOf(sg.classes);
    view.order = nest.order.get(sg.id);
    views.set(sg.id, view);
    if (collapsed) nodes.push(view);
    else groups.push(view);
  }
  for (const v of model.vertices) {
    if (collapsedInto.has(v.id)) continue;
    const existing = views.get(v.id);
    if (existing) {
      // A vertex named like a subgraph styles the subgraph (v12).
      existing.classes = v.classes;
      existing.style = m.styleOf(v.classes, v.styles);
      continue;
    }
    const view = blank(v.id, v.ast, false, vertexShape(v));
    view.vertex = v;
    if (v.folded) {
      view.block = 'folded';
      view.fold = { type: m.ctx.foldedType?.(v.id) ?? '' };
    } else if (v.type === 'embed') {
      view.block = 'embed';
      view.embed = embedSlot(m.ctx, v.id);
      const text = m.cells ? m.ctx.embedText?.(v.id) : undefined;
      if (text) view.embedText = text;
    }
    view.classes = v.classes;
    view.style = m.styleOf(
      v.classes.length === 0 ? NODE_CLASSES : [...NODE_CLASSES, ...v.classes],
      v.styles
    );
    views.set(v.id, view);
    nodes.push(view);
  }
  for (const view of nodes) {
    const sg = subgraphs.get(view.id);
    const v = view.vertex;
    if (sg) measureNode(view, sg.title, sg.labelType === 'markdown', m);
    else if (v) {
      measureNode(view, v.text, v.labelType === 'markdown', m, v);
      turnBar(view, nest, m.cells);
    }
  }
  // A subgraph's title, a swimlane's lane title included, is read by the label handler as every
  // other flowchart label (#1368).
  for (const view of groups) {
    const sg = subgraphs.get(view.id)!;
    const [f, bits] = textStyle(view.style, m.font);
    view.label = m.label(sg.title, sg.labelType === 'markdown', f, Infinity, bits, {
      role: 'group',
    });
  }
  groups.sort((g, h) => g.depth - h.depth);
  return { views, groups, nodes };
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
  if (m.cells || view.block || view.note || v?.img || v?.icon || m.minWidth <= 0) return undefined;
  return shapeHasLabel(view.shape) && !keepsWidth(view.shape) ? m.minWidth : undefined;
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

function measureNode(
  view: NodeView,
  text: string,
  markdown: boolean,
  m: Measure,
  v?: FlowVertex
): void {
  const [f, bits] = textStyle(view.style, m.font);
  const has = shapeHasLabel(view.shape);
  const { block, fold } = view;
  // A folded block without a title shows its id, as a collapsed subgraph does.
  const title = fold && !text ? view.id : text;
  // A block's title stays on one line: the strip is as wide as the inner diagram allows.
  const wrap = block ? Infinity : m.wrap;
  view.label = m.label(has || v?.img || v?.icon ? title : '', markdown, f, wrap, bits, {
    minWidth: widenedTo(view, m, v),
  });
  if (m.cells) {
    measureCells(view, m, f);
    return;
  }
  const lw = view.label.width;
  const lh = view.label.height;
  let s: ShapeSize;
  if (fold) {
    fold.label = m.label(
      foldedTypeText(fold.type),
      false,
      { ...f, size: FOLDED_TYPE_SIZE },
      Infinity
    );
    const { width, height } = foldedSize(view.label, fold.label, fold.type.length);
    s = { w: width, h: height, dy: 0 };
  } else if (block) s = embedSize(view.embed, lw, lh);
  else if (v?.img || v?.icon) s = assetSize(v, lw, lh, m.pads.pad);
  else
    s = shapeSize(
      view.shape,
      lw > 0 && has && !view.note && !keepsWidth(view.shape) ? Math.max(lw, m.minWidth) : lw,
      lh,
      m.pads
    );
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

function stepBadgeFont(m: Measure): FontKey | undefined {
  return m.ctx.config.flowchart?.stepNumbers
    ? { family: m.font.family, size: STEP_BADGE_FONT_SIZE, weight: 400 }
    : undefined;
}

/** One view per drawn edge; edges into a collapsed subgraph end at it, and a loop it hides goes. */
function edgeViews(
  model: FlowModel,
  collapsedInto: ReadonlyMap<string, string>,
  views: ReadonlyMap<string, NodeView>,
  m: Measure
): EdgeView[] {
  const edgeWrap = (m.ctx.units ?? pxProfile).builder.edgeWrap;
  const badgeFont = stepBadgeFont(m);
  const edges: EdgeView[] = [];
  const ids = new Set<string>();
  for (const e of model.edges) {
    const source = collapsedInto.get(e.start) ?? e.start;
    const target = collapsedInto.get(e.end) ?? e.end;
    if (!views.has(source) || !views.has(target)) continue;
    if (source === target && (collapsedInto.has(e.start) || collapsedInto.has(e.end))) continue;
    const id = freeId(e.id, (taken) => ids.has(taken));
    ids.add(id);
    const [start, end] = arrows(e.type, e.stroke);
    const style = m.styleOf(
      e.classes,
      model.defaultStyle || e.style
        ? [...(model.defaultStyle ?? []), ...(e.style ?? [])]
        : undefined
    );
    // Measured in the font the label is drawn in, as node labels are.
    const [f, bits] = textStyle(style, m.font);
    edges.push({
      edge: e,
      id,
      source,
      target,
      label: m.label(e.text, e.labelType === 'markdown', f, edgeWrap, bits, { role: 'edge' }),
      style,
      start,
      end,
      // The edge's own curve, then the diagram's: a swimlane-beta's `swimlane.curve`, then
      // `flowchart.curve` (D761), then the global `curve`.
      curve: m.curveOf(e.interpolate, model.defaultInterpolate, configCurve(model, m.ctx.config)),
      stepBadgeHalfWidth: measureStepBadgeHalfWidth(e.step, badgeFont, m.ctx.measurer),
    });
  }
  return edges;
}

/** `id`, or `id#2`, `id#3`, … where it is taken. */
function freeId(id: string, taken: (id: string) => boolean): string {
  let free = id;
  for (let n = 2; taken(free); n++) free = `${id}#${n}`;
  return free;
}

/** Whether a note on `side` comes before its node where the flow runs along that side's axis. */
const comesFirst = (side: Side, flow: Dir): boolean =>
  ({ left: flow !== 'RL', right: flow === 'RL', top: flow !== 'BT', bottom: flow === 'BT' })[side];

/**
 * A node for every note whose target is drawn, and a headless edge between the two, so a layout
 * that knows nothing of notes places it in the rank before or after the target (D966).
 */
function addNotes(
  model: FlowModel,
  nest: Nesting,
  { views, nodes, edges }: { views: Map<string, NodeView>; nodes: NodeView[]; edges: EdgeView[] },
  m: Measure
): void {
  if (model.notes.length === 0) return;
  const style = m.styleOf([]);
  // The dashes of a state diagram's note line.
  const line = m.styleOf([], ['stroke-dasharray:5']);
  const label = m.label('', false, m.font, 0);
  const edgeIds = new Set(edges.map((e) => e.id));
  for (const note of model.notes) {
    const { ast, target, side } = note;
    if (!views.has(target)) continue;
    const id = freeId(ast, (taken) => views.has(taken));
    const view: NodeView = {
      id,
      ast,
      group: false,
      shape: 'rect',
      label,
      w: 0,
      h: 0,
      dy: 0,
      dx: 0,
      style,
      classes: [],
      parent: nest.parentOf.get(target),
      depth: nest.depthOf(target),
      note,
    };
    measureNode(view, note.text, note.labelType === 'markdown', m);
    views.set(id, view);
    nodes.push(view);
    const [source, end] = comesFirst(side, nest.flowDir(target)) ? [id, target] : [target, id];
    const edgeId = freeId(`${id}-${target}`, (taken) => edgeIds.has(taken));
    edgeIds.add(edgeId);
    edges.push({
      edge: {
        id: edgeId,
        ast,
        isUserDefinedId: false,
        start: source,
        end,
        type: 'arrow_open',
        stroke: 'dotted',
        text: '',
        labelType: 'text',
        classes: ['note-edge'],
      },
      id: edgeId,
      source,
      target: end,
      label,
      style: line,
      start: 'none',
      end: 'none',
      curve: m.curveOf(configCurve(model, m.ctx.config)),
      note: id,
    });
  }
}

/** The graph the layout engine gets, every length from the unit profile. */
function layoutGraph(
  model: FlowModel,
  rootDir: Dir,
  nest: Nesting,
  { groups, nodes, edges }: Pick<Prepared, 'groups' | 'nodes' | 'edges'>,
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
  const head = pointTrim(theme.number('arrowheadGap'), theme.number('arrowheadLength')) + LEAD;
  const spacing = graphSpacing(
    units,
    rootDir,
    length,
    fromPx(units, head, sideways(rootDir) ? 'x' : 'y')
  );
  // How edges are routed follows the diagram's default curve: `linkStyle default interpolate`
  // first, then config, as each edge's own drawing does.
  const curve = m.curveOf(model.defaultInterpolate, configCurve(model, m.ctx.config));
  // Text output keeps the title on the top border (D82), so it reads no position and warns of none.
  const titleAt = m.cells
    ? () => undefined
    : groupTitlePositions(m.ctx.config, SUBGRAPH_TITLES, (w) => m.ctx.warn(w));
  const graph: LayoutGraph = {
    direction: rootDir,
    nodes: nodes.map((n) => {
      const node = layoutNode(
        n,
        // A text-form box and a note leave the span to the engine's `corner` metric.
        !m.cells && !n.note && n.shape !== 'img' && n.shape !== 'icon'
          ? shapeSpan(n.shape, n.w, n.h, sideways(nest.flowDir(n.id)))
          : undefined,
        m.cells ? undefined : n.vertex?.pin,
        n.vertex?.metadata
      );
      if (n.note) node.beside = { id: n.note.target, side: n.note.side };
      return node;
    }),
    groups: groups.map((g): LayoutGroup => {
      const titled = g.label.height > 0;
      // Text output keeps the title on the top border (D82).
      const at =
        titled && !m.cells
          ? titleAt({
              value: nest.subgraphs.get(g.id)?.metadata?.titlePosition,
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
      copyPlacement(group, nest.subgraphs.get(g.id)?.metadata);
      const d = dirOf(nest.subgraphs.get(g.id)?.dir);
      if (d) group.direction = d;
      // `@{ algorithm }` is for the layout engine to read (an ELK plugin); layered ignores it.
      const algorithm = nest.subgraphs.get(g.id)?.metadata?.algorithm;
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
