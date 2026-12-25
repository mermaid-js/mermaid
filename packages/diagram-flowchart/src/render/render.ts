// Draws a laid-out flowchart through the SvgWriter (DESIGN §7). Structure follows v12's group
// classes (`clusters`, `edgePaths`, `edgeLabels`, `nodes`); every vertex, edge and subgraph is
// one element with `data-id`, `data-ast` and semantic classes (R-SVG-2, -3, R-PARSE-8).
import type {
  LayoutModel,
  LayoutModelGroup,
  LayoutModelNode,
  RoutePoint,
} from '@mermaid-js/core/layout';
import { layered, pxProfile } from '@mermaid-js/core/layout';
import { drawFolded } from '@mermaid-js/core/svg/folded';
import { drawFramed } from '@mermaid-js/core/svg/framed';
import {
  checkLinkTarget,
  checkUrl,
  styleScope,
  translate,
  type Attrs,
  type OutlinePaint,
  type SafeValue,
  type SvgWriter,
} from '@mermaid-js/core/svg';
import {
  ANIMATED_DASH,
  animateEdge,
  clickCursor,
  cls,
  openSvgRoot,
  paletteSlots,
  textElement,
  placeTitle,
  titledViewBox,
  type PaletteTint,
} from '@mermaid-js/shared/svg/document';
import { edgeLabel } from '@mermaid-js/shared/svg/graph';
import { nodePaint, plainLine, type NodePaint } from '@mermaid-js/shared/svg/node-paint';
import type { FlowModel } from '../parser/index.ts';
import type { FlowRenderContext, FlowWarning } from './context.ts';
import { drawIcon, drawImage, iconInset } from './assets.ts';
import {
  arrowheads,
  marker,
  markerTrim,
  type Arrowheads,
  type MarkerPaint,
} from '@mermaid-js/shared/svg/arrowheads';
import { towardCentre } from '@mermaid-js/shared/shapes/kit';
import { drawEdgeRoute, type EdgePath } from '@mermaid-js/shared/svg/route';
import {
  drawStepBadges,
  drawStepMarks,
  expandViewBoxForBadges,
  hasEdgeStep,
  placeStepBadges,
  stepCountOf,
  stepDurationOf,
  type StepEdgeGeometry,
} from './step.ts';
import { prepare, type EdgeView, type NodeView, type Prepared } from './prepare.ts';
import {
  drawShape,
  framed,
  isSymbol,
  shapeFilled,
  shapeInset,
  shapeOutline,
  shapeSize,
  isSolid,
  usesPlain,
  type Pads,
} from './shapes.ts';

/** The flowchart's layout: the engine's LayoutModel, plus the measured views when they are fresh. */
export interface FlowLayout extends LayoutModel {
  /** Set by `layoutFlowchart`; a `postLayout` hook that builds a new model drops it. */
  readonly flow?: Prepared;
  /** With `flow`: the lane drawer, on a layout the `swimlane` layout made (D535, D536). */
  readonly lanes?: LaneDrawer;
}

/**
 * Draws every group of a swimlane render: the lanes the engine made, then each subgraph in
 * order, a lane as a lane and any other through `plain` (the renderer's subgraph box).
 */
export type LaneDrawer = (scene: Scene, plain: PlainCluster) => void;

/**
 * Swimlane lane drawing and warnings (spec #528, D535, D536): a part of its own
 * (`../lanes.ts`), which `mermaid` loads with the `swimlane` layout for flowcharts
 * (`layoutParts`), so a plain flowchart loads none of it (R-PERF-1). A render gets it as
 * `ctx.layoutPart` only when that layout laid it out, so it is also the answer to "is this a
 * swimlane render": then the top-level groups are lanes. Its default export makes one layout's
 * drawer, its lanes worked out once, and given `warn`, raises v12's swimlane warnings.
 */
export type LaneDrawerFactory = (
  cls: Classes,
  model: FlowModel,
  flow: Prepared,
  layout: LayoutModel,
  warn?: Warn
) => LaneDrawer;

/** The renderer's class-name helper, passed to the part so it imports none of this file. */
export type Classes = (names: readonly string[]) => string;

/** Draws one subgraph as a plain box. */
export type PlainCluster = (view: NodeView, box: LayoutModelGroup) => void;

type Warn = (warning: FlowWarning) => void;

/** The layout's lane drawer: only on a render the `swimlane` layout laid out. */
function lanesFor(
  { layoutPart }: FlowRenderContext,
  model: FlowModel,
  flow: Prepared,
  layout: LayoutModel,
  warn?: Warn
): LaneDrawer | undefined {
  return typeof layoutPart === 'function'
    ? (layoutPart as LaneDrawerFactory)(cls, model, flow, layout, warn)
    : undefined;
}

/** Measures the model and lays it out with `ctx.layout` (default `layered`). */
export function layoutFlowchart(model: FlowModel, ctx: FlowRenderContext): FlowLayout {
  const prepared = prepare(model, ctx);
  const laid = (ctx.layout ?? layered)(prepared.graph);
  // Its warnings at layout, as prepare's own: once per layout, also for a host that only lays out.
  const lanes = lanesFor(ctx, model, prepared, laid, (w) => ctx.warn(w));
  return { ...laid, flow: prepared, lanes };
}

const THICK = 3.5;
const DOTTED = '2' as SafeValue;

// From the node's box to the outline drawn in it; an icon's frame (#1150) is not in the table.
const outlineInset = (view: NodeView, side: number, t: number, pads: Pads): number =>
  view.vertex?.icon
    ? iconInset(view, side, t, pads.pad)
    : shapeInset(view.shape, view.w, view.h, side, t, framed(pads, view.frame));

/**
 * The node as it is drawn in its layout box: at the box's size where the layout grew the box
 * past the measured size (TALA grows a node whose sides are too short for its ports, and ends
 * the routes on the box it grew, D785), else as measured. An image, an icon and a block keep
 * their measured picture, and so does a fixed-size symbol; a cloud's frame grows to fill its box.
 */
/**
 * The frame of a framed shape (the cloud) whose drawing covers `w` × `h`: the cloud bulges out of
 * its frame by amounts that follow the frame's width, so a frame scaled with the box would leave
 * the drawing short of the box. A few steps of the shape's own size bring it there.
 */
function grownFrame(view: NodeView, w: number, h: number, pads: Pads): NodeView['frame'] {
  const frame = view.frame;
  if (!frame) return undefined;
  let tw = frame.w - pads.pad;
  let th = frame.h - pads.pad;
  let size = shapeSize(view.shape, tw, th, pads);
  for (let i = 0; i < 8 && (Math.abs(size.w - w) > 0.01 || Math.abs(size.h - h) > 0.01); i++) {
    tw *= w / size.w;
    th = Math.max(0, th + (h - size.h));
    size = shapeSize(view.shape, tw, th, pads);
  }
  return size.frame ?? frame;
}

function drawnView(view: NodeView, box: LayoutModelNode | undefined, pads: Pads): NodeView {
  if (!box || view.group || view.block || view.vertex?.img || view.vertex?.icon) return view;
  // A fixed-size symbol (a junction dot, a fork bar) keeps its size, centred in the box. The
  // sizes first: most boxes are as measured, and the shape is looked up by name.
  if ((box.width <= view.w && box.height <= view.h) || isSymbol(view.shape)) return view;
  const w = Math.max(view.w, box.width);
  const h = Math.max(view.h, box.height);
  return { ...view, w, h, frame: grownFrame(view, w, h, pads) };
}

/**
 * An end at a fixed-size symbol in a box the layout grew (D785): the side of the box can be far
 * from the symbol, so the end goes straight from there to the symbol's outline.
 */
function symbolEnd(p: RoutePoint, view: NodeView, box: LayoutModelNode, pads: Pads): RoutePoint {
  const polygons = shapeOutline(view.shape, view.w, view.h, framed(pads, view.frame)) ?? [];
  const local = { x: p.x - box.x, y: p.y - box.y };
  const s = towardCentre(local, polygons);
  return { ...p, x: p.x - s * local.x, y: p.y - s * local.y };
}

// Moves a route end from the node's box onto the outline of the shape drawn in it.
function inset(
  p: RoutePoint,
  measured: NodeView | undefined,
  box: LayoutModelNode | undefined,
  pads: Pads
): RoutePoint {
  if (!measured || !box || measured.group) return p;
  if ((box.width > measured.w + 1 || box.height > measured.h + 1) && isSymbol(measured.shape))
    return symbolEnd(p, measured, box, pads);
  const view = drawnView(measured, box, pads);
  const dx = p.x - box.x;
  const dy = p.y - box.y;
  if (Math.abs(Math.abs(dy) - box.height / 2) < 0.5) {
    const side = dy < 0 ? 0 : 2;
    const a = outlineInset(view, side, dx, pads) + (box.height - view.h) / 2;
    return { ...p, y: p.y + (side === 0 ? a : -a) };
  }
  if (Math.abs(Math.abs(dx) - box.width / 2) < 0.5) {
    const side = dx < 0 ? 3 : 1;
    const a = outlineInset(view, side, dy, pads) + (box.width - view.w) / 2;
    return { ...p, x: p.x + (side === 3 ? a : -a) };
  }
  return p;
}

type ThemeOf = FlowRenderContext['theme'];
type Color = ReturnType<ThemeOf['color']>;
type Length = ReturnType<ThemeOf['length']>;

export interface Paints {
  readonly heads: Arrowheads;
  readonly node: NodePaint;
  /**
   * Shared by every element that has no palette slot or style of its own, so those write the
   * same attributes, in the same order, without a new object each: a node's outline paint and
   * its inner lines, and an arrowhead's paint.
   */
  readonly shape: Attrs;
  readonly line: Attrs;
  /** The ink of a solid symbol with no style of its own, where the theme sets one (D909). */
  readonly symbol?: Color;
  readonly head: MarkerPaint;
  readonly cluster?: { fill: Color; stroke: OutlinePaint; strokeWidth: Length; text: Color };
  /**
   * A lane's border: clusterBorder as a colour, never the gradient (v12's swimlane styles forced
   * `stroke: clusterBorder` on lanes without a palette slot). Set only under the swimlane engine.
   */
  readonly laneStroke?: Color;
  /** A collapsed subgraph's separator and dots take clusterBorder (v12 `.collapsed-*` rules). */
  readonly collapsedLine?: Attrs;
  /** Folded blocks (#670): the icon's filled nodes and the type's muted grey. */
  readonly folded?: { readonly ink: Color; readonly muted: Color };
  /** Open embedded blocks (ADR-15): the opaque canvas panel fill (`embedBkg`). */
  readonly embedBkg?: Color;
  readonly note?: { shape: Attrs; text: Color };
  /** An embedded diagram's frame fill where the theme sets one (D909); else the node's fill. */
  readonly embedFrame?: Color;
  /** A subgraph's palette slot from its source order (a lane's too, the default lane's included). */
  readonly slotOf: (view: Pick<NodeView, 'order'>) => PaletteTint | undefined;
  /** `text` is the label paint of an edge without a text style. */
  readonly edgeLabel?: { fill: Color; text: Attrs };
}

/** Whether a checked style sets nothing (prepare shares one object per distinct class list). */
function isEmpty(style: Attrs): boolean {
  for (const _name in style) return false;
  return true;
}

/** What an unset colour variable resolves to. */
const UNSET = 'currentColor';

/**
 * Every theme variable the body uses, looked up before the root is written, so the root
 * `style` can declare exactly the aliases used (theme.rootStyle()). The order is the order
 * they are declared in.
 */
function paints(theme: ThemeOf, flow: Prepared, lanes: boolean): Paints {
  const heads = arrowheads(theme);
  const node = nodePaint(theme, () => flow.nodes.some((v) => usesPlain(v.shape)));
  // Under the swimlane engine loose nodes sit in a lane, which flowchart's model does not have.
  const cluster =
    flow.groups.length > 0 || lanes
      ? {
          fill: theme.color('clusterBkg'),
          stroke: theme.outline('clusterBorder'),
          strokeWidth: theme.length('clusterStrokeWidth'),
          text: theme.color('titleColor'),
        }
      : undefined;
  const collapsedLine = flow.nodes.some((v) => v.shape === 'collapsedGroup')
    ? { stroke: theme.color('clusterBorder') }
    : undefined;
  const laneStroke = lanes ? theme.color('clusterBorder') : undefined;
  // Read here, not in core, so the theme inventory lists the diagrams that use them.
  const folded = flow.nodes.some((v) => v.block === 'folded')
    ? { ink: theme.color('nodeBorder'), muted: theme.color('mutedBorder') }
    : undefined;
  const embeds = flow.nodes.some((v) => v.block === 'embed');
  const embedBkg = embeds ? theme.color('embedBkg') : undefined;
  // The frame around an embedded diagram, where the theme fills it like the panel (D909).
  const embedFrame =
    embeds && theme.value('flowchartEmbedFrameBkg') !== UNSET
      ? theme.color('flowchartEmbedFrameBkg')
      : undefined;
  const note = flow.nodes.some((v) => v.note)
    ? {
        shape: { fill: theme.color('noteBkgColor'), stroke: theme.outline('noteBorderColor') },
        text: theme.color('noteTextColor'),
      }
    : undefined;
  const slot = paletteSlots(theme);
  const slotOf = (view: Pick<NodeView, 'order'>): PaletteTint | undefined =>
    view.order === undefined ? undefined : slot(view.order);
  const labelPaint = flow.edges.some((e) => e.label.width > 0)
    ? {
        fill: theme.color('flowchartEdgeLabelBackground'),
        text: { fill: theme.color('flowchartEdgeLabelColor') },
      }
    : undefined;
  const shape: Attrs = {
    fill: node.fill,
    stroke: node.stroke,
    'stroke-width': node.strokeWidth,
    filter: node.shadow,
  };
  const line: Attrs = { stroke: node.stroke, 'stroke-width': node.strokeWidth };
  // The solid symbols' ink (D909): set only by the themes that draw them in the edges' colour.
  const symbol =
    flow.nodes.some((v) => isSolid(v.shape)) && theme.value('flowchartSymbolColor') !== UNSET
      ? theme.color('flowchartSymbolColor')
      : undefined;
  // An arrowhead's paint: these three keys in this order, as an edge with a style writes them.
  const head: MarkerPaint = { fill: node.arrow, opacity: undefined, 'fill-opacity': undefined };
  return {
    heads,
    node,
    shape,
    line,
    symbol,
    head,
    cluster,
    laneStroke,
    collapsedLine,
    folded,
    embedBkg,
    embedFrame,
    note,
    slotOf,
    edgeLabel: labelPaint,
  };
}

/** What every section of one render draws from. */
export interface Scene {
  readonly w: SvgWriter;
  readonly layout: FlowLayout;
  readonly flow: Prepared;
  readonly ctx: FlowRenderContext;
  readonly paint: Paints;
  readonly warn: Warn;
  /** The lane drawer, on a render the `swimlane` layout laid out (D535, D536). */
  readonly lanes: LaneDrawer | undefined;
  /**
   * `theme.ink` by fill, for this render only: nodes styled alike share a fill. It lives and
   * dies with the scene, so nothing in it outlives the render or meets another theme.
   */
  readonly inks: Map<string, ReturnType<FlowRenderContext['theme']['ink']>>;
  /** Highest positive step across the model, 0 when no step animation is active (D948). */
  readonly stepCount: number;
  /** Seconds per step when `stepCount > 0`. */
  readonly stepDuration: number;
  /** Root `data-p` scope for reduced-motion CSS isolation when `stepCount > 0`. */
  readonly stepScope: string;
  /** Precomputed edge paths when `stepNumbers` needs them before `<svg>` opens. */
  readonly edgePaths?: ReadonlyMap<string, StepEdgeGeometry>;
}

type Ink = ReturnType<ThemeOf['ink']>;

/** `theme.ink(fill)`, worked out once per fill in a render (`ink` reads only the theme). */
function inkOf({ ctx, inks }: Scene, fill: string): Ink {
  let ink = inks.get(fill);
  if (ink === undefined && !inks.has(fill)) inks.set(fill, (ink = ctx.theme.ink(fill)));
  return ink;
}

/** The tooltips of a flowchart without any: never written to. */
const NO_TIPS: ReadonlyMap<string, string> = new Map();

function prepareSteps(
  w: SvgWriter,
  layout: FlowLayout,
  flow: Prepared,
  paint: Paints,
  ctx: FlowRenderContext,
  model: FlowModel
) {
  const conf = ctx.config.flowchart;
  const stepCount = stepCountOf(model);
  const stepDuration = stepDurationOf(conf?.stepDuration);
  const stepScope = stepCount > 0 ? styleScope(ctx.idPrefix ?? 'mermaid') : '';
  const edgePaths =
    stepCount > 0 && conf?.stepNumbers
      ? precomputeEdgePaths(w, layout, flow, paint.heads)
      : undefined;
  const badges = edgePaths
    ? placeStepBadges(
        layout,
        flow,
        edgePaths,
        paint.node.line,
        ctx.theme,
        (ctx.units ?? pxProfile).builder.labelPatch
      )
    : [];
  return { stepCount, stepDuration, stepScope, edgePaths, badges };
}

/** Writes the whole `<svg>` document for a laid-out flowchart. */
export function renderFlowchart(
  model: FlowModel,
  layout: FlowLayout,
  ctx: FlowRenderContext,
  w: SvgWriter
): void {
  const flow = layout.flow ?? prepare(model, ctx);
  // Built once, at layout; a layout from elsewhere (a `postLayout` model) gets its own.
  const lanes = layout.lanes ?? lanesFor(ctx, model, flow, layout);
  const conf = ctx.config.flowchart;
  const paint = paints(ctx.theme, flow, !!lanes);
  const { stepCount, stepDuration, stepScope, edgePaths, badges } = prepareSteps(
    w,
    layout,
    flow,
    paint,
    ctx,
    model
  );
  const scene: Scene = {
    w,
    layout,
    flow,
    ctx,
    paint,
    warn: (warning) => ctx.warn(warning),
    lanes,
    inks: new Map(),
    stepCount,
    stepDuration,
    stepScope,
    edgePaths,
  };
  // v12's `flowchartTitleText`: 18 px in `textColor`, `titleTopMargin` above the drawing (D652).
  const title = placeTitle(model.title, layout.width, conf?.titleTopMargin ?? 25, ctx, 18);
  const ink = title && ctx.theme.color('textColor');
  const viewBox = expandViewBoxForBadges(
    titledViewBox(layout, title, conf?.diagramPadding ?? 8),
    badges
  );
  openRoot(scene, model, viewBox);
  if (scene.paint.cluster) drawClusters(scene);
  w.open('g', {
    class: 'edgePaths',
    fill: 'none',
    stroke: scene.paint.node.line,
    'stroke-width': scene.paint.node.strokeWidth,
    'stroke-linecap': 'round',
  });
  for (const e of flow.edges) if (!e.note || !isNextTo(layout, flow, e.note)) drawEdge(scene, e);
  w.close();
  w.open('g', { class: 'edgeLabels' });
  if (scene.paint.edgeLabel) for (const e of flow.edges) drawEdgeLabel(scene, e);
  w.close();
  const tips = model.tooltips.length > 0 ? new Map(model.tooltips) : NO_TIPS;
  w.open('g', { class: 'nodes', fill: scene.paint.node.text });
  for (const view of flow.nodes) drawNode(scene, view, tips.get(view.id));
  w.close();
  drawStepBadges(w, badges);
  if (title && ink) {
    w.label(title.label, title.x, title.y, {
      class: 'flowchartTitleText',
      fill: ink,
      'font-size': 18,
    });
  }
  w.close();
}

/** The `<svg>` root with its title and description (R-A11Y-1). */
function openRoot(
  { w, ctx, paint, stepCount }: Scene,
  model: FlowModel,
  viewBox: ReturnType<typeof titledViewBox>
): void {
  openSvgRoot(w, ctx, {
    name: 'flowchart',
    viewBox,
    maxWidth: ctx.config.flowchart?.useMaxWidth !== false,
    title: model.accTitle,
    desc: model.accDescr,
    reducedMotion: stepCount > 0,
    attrs: {
      'font-family': paint.node.font,
      'font-size': paint.node.fontSize,
    },
  });
}

function drawClusters(scene: Scene): void {
  const { w, layout, flow, ctx, paint } = scene;
  const cluster = paint.cluster!;
  w.open('g', { class: 'clusters' });
  const plain: PlainCluster = (g, box) => {
    const fill = g.style.shape.fill;
    const slot = paint.slotOf(g);
    w.open('g', {
      class: 'cluster' + cls(g.classes),
      'data-id': g.id,
      'data-ast': g.ast,
      'data-color-id': slot?.id,
    });
    // The author's `style` / `classDef` still wins over the palette (spread after).
    w.outline('group', 'rect', {
      x: box.x - box.width / 2,
      y: box.y - box.height / 2,
      width: box.width,
      height: box.height,
      fill: slot?.fill ?? cluster.fill,
      stroke: slot?.stroke ?? cluster.stroke,
      'stroke-width': cluster.strokeWidth,
      filter: paint.node.shadow,
      ...g.style.shape,
    });
    // `subGraphTitleMargin.top` (D936): a title at the top goes to the foot of its taller box.
    const below = box.title.y < box.y ? flow.titleTop : 0;
    w.label(g.label, box.title.x, box.title.y + below, {
      class: 'cluster-label',
      fill: (fill && ctx.theme.ink(fill)) || cluster.text,
      ...g.style.text,
    });
    w.close();
  };
  if (scene.lanes) scene.lanes(scene, plain);
  else
    for (const g of flow.groups) {
      const box = layout.groups.get(g.id);
      if (box) plain(g, box);
    }
  w.close();
}

function edgeClass(edge: EdgeView['edge']): string {
  const look =
    edge.stroke === 'invisible'
      ? ' edge-thickness-invisible'
      : ` edge-thickness-${edge.stroke === 'thick' ? 'thick' : 'normal'} edge-pattern-${
          edge.stroke === 'dotted' ? 'dotted' : 'solid'
        }`;
  const animation =
    edge.animate || edge.animation ? ` edge-animation-${edge.animation ?? 'fast'}` : '';
  return 'edge flowchart-link' + look + animation + cls(edge.classes);
}

/** The edge's line: its weight and pattern, then the author's style, then an animation's dashes. */
function edgeLine(edge: EdgeView['edge'], d: Attrs['d'], style: Attrs, animated: boolean): Attrs {
  const dotted = edge.stroke === 'dotted';
  const width = edge.stroke === 'thick' ? THICK : undefined;
  const dash = dotted ? DOTTED : undefined;
  // v12 drew dotted edges with butt caps; the group's round caps close a 2px dash's gaps.
  // Animated edges keep round caps, as v12's .edge-animation-* rules set them.
  const cap = dotted && !animated ? 'butt' : undefined;
  // The same keys in the same order either way: most edges have no style and no animation, and
  // an object literal without a spread is built without copying one.
  if (!animated && isEmpty(style))
    return {
      d,
      'stroke-width': width,
      'stroke-dasharray': dash,
      'stroke-linecap': cap,
      fill: 'none',
    };
  return {
    d,
    'stroke-width': width,
    'stroke-dasharray': dash,
    'stroke-linecap': cap,
    ...style,
    // The moving dashes replace the edge's own pattern and any `linkStyle` one, as in v12.
    ...(animated && { 'stroke-dasharray': ANIMATED_DASH, 'stroke-dashoffset': undefined }),
    fill: 'none',
  };
}

function insetRoutePoints(layout: FlowLayout, flow: Prepared, e: EdgeView) {
  const route = layout.edges.get(e.id);
  if (!route || route.points.length <= 1 || e.edge.stroke === 'invisible') return undefined;
  const points = route.points.slice();
  const last = points.length - 1;
  const { views, pads } = flow;
  points[0] = inset(points[0]!, views.get(e.source), layout.nodes.get(e.source), pads);
  points[last] = inset(points[last]!, views.get(e.target), layout.nodes.get(e.target), pads);
  return { route, points };
}

function computeEdgePath(
  w: SvgWriter,
  layout: FlowLayout,
  flow: Prepared,
  heads: Arrowheads,
  e: EdgeView
): EdgePath | undefined {
  const r = insetRoutePoints(layout, flow, e);
  return r
    ? drawEdgeRoute(w, r.route, e, markerTrim(e.start, heads), markerTrim(e.end, heads), r.points)
    : undefined;
}

function precomputeEdgePaths(
  w: SvgWriter,
  layout: FlowLayout,
  flow: Prepared,
  heads: Arrowheads
): Map<string, StepEdgeGeometry> {
  const out = new Map<string, StepEdgeGeometry>();
  for (const e of flow.edges) {
    const r = insetRoutePoints(layout, flow, e);
    if (!r) continue;
    const path = drawEdgeRoute(
      w,
      r.route,
      e,
      markerTrim(e.start, heads),
      markerTrim(e.end, heads),
      [...r.points]
    );
    out.set(e.id, { path, points: r.points });
  }
  return out;
}

/** The gap between two boxes in whole px, less than 0 where they overlap. */
function gapOf(a: LayoutModelNode, b: LayoutModelNode): number {
  const dx = Math.abs(a.x - b.x) - (a.width + b.width) / 2;
  const dy = Math.abs(a.y - b.y) - (a.height + b.height) / 2;
  return Math.round(Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) || Math.max(dx, dy));
}

/** Whether a box that `counts` accepts is at most `near` px from a note. */
function hasBoxWithin(
  near: number,
  note: LayoutModelNode,
  boxes: ReadonlyMap<string, LayoutModelNode>,
  counts: (id: string, gap: number) => boolean
): boolean {
  for (const [id, box] of boxes) {
    const gap = gapOf(note, box);
    if (gap <= near && counts(id, gap)) return true;
  }
  return false;
}

/** Whether nothing but its target, and other notes on it, is as near to a note (D966). */
function isNextTo(layout: LayoutModel, { views }: Prepared, id: string): boolean {
  const on = views.get(id)!.note!.target;
  const note = layout.nodes.get(id);
  const target = layout.nodes.get(on) ?? layout.groups.get(on);
  return !!note && !!target && isNearest(layout, views, on, note, gapOf(note, target));
}

function isNearest(
  { nodes, groups }: LayoutModel,
  views: Prepared['views'],
  on: string,
  note: LayoutModelNode,
  near: number
): boolean {
  return (
    near >= 0 &&
    !hasBoxWithin(near, note, nodes, (id) => (views.get(id)?.note?.target ?? id) !== on) &&
    // A group that overlaps the note is one that the note is in.
    !hasBoxWithin(near, note, groups, (id, gap) => id !== on && gap >= 0)
  );
}

function drawEdge(
  { w, layout, flow, paint, stepCount, stepDuration, stepScope, edgePaths }: Scene,
  e: EdgeView
): void {
  const edge = e.edge;
  const path = edgePaths
    ? edgePaths.get(e.id)?.path
    : computeEdgePath(w, layout, flow, paint.heads, e);
  // The note itself carries the AST id of its statement.
  w.open('g', {
    class: edgeClass(edge),
    'data-id': edge.id,
    'data-ast': e.note ? undefined : edge.ast,
  });
  if (path) {
    const style = e.style.shape;
    w.outline('edge', 'path', edgeLine(edge, path.d, style, animateEdge(w, edge)));
    // The head fades with its line: opacity, and stroke-opacity as the head's fill-opacity.
    const headPaint: MarkerPaint =
      style.stroke === undefined &&
      style.opacity === undefined &&
      style['stroke-opacity'] === undefined
        ? paint.head
        : {
            fill: style.stroke ?? paint.node.arrow,
            opacity: style.opacity,
            'fill-opacity': style['stroke-opacity'],
          };
    marker(
      w,
      e.start,
      { x: path.sx, y: path.sy, dx: path.sdx, dy: path.sdy },
      headPaint,
      paint.heads
    );
    marker(
      w,
      e.end,
      { x: path.ex, y: path.ey, dx: path.edx, dy: path.edy },
      headPaint,
      paint.heads
    );
    if (stepCount > 0 && hasEdgeStep(e)) {
      drawStepMarks(w, {
        step: e.edge.step,
        count: stepCount,
        stepDuration,
        d: path.d,
        color: style.stroke ?? paint.node.line,
        scope: stepScope,
        opacity: style.opacity,
        strokeOpacity: style['stroke-opacity'],
      });
    }
  }
  w.close();
}

/** An edge's label as a tag, bordered in the edge's own stroke (D626, D627). */
function drawEdgeLabel({ w, layout, ctx, paint }: Scene, e: EdgeView): void {
  const at = layout.edges.get(e.id)?.label;
  if (!at || e.label.width === 0) return;
  const { fill, text } = paint.edgeLabel!;
  const own = isEmpty(e.style.text) ? text : { fill: text.fill, ...e.style.text };
  edgeLabel(w, e.label, at, e.edge.id, {
    fill,
    stroke: e.style.shape.stroke ?? paint.node.line,
    text: own,
    patch: (ctx.units ?? pxProfile).builder.labelPatch,
  });
}

/** A node's own classes: a collapsed subgraph's card, a note, a block (ADR-15), or a plain node. */
function nodeClass(view: NodeView): string {
  if (view.shape === 'collapsedGroup') return 'node cluster collapsed';
  if (view.note) return 'node flowchart-note';
  if (!view.block) return 'node default';
  return view.block === 'folded' ? 'node embed folded' : 'node embed';
}

/**
 * What the theme gives this node in place of the node paint: a note's own colours, and (D909) the
 * line colour as the outline of a solid symbol, the panel's colour as the fill of an embedded
 * diagram's frame.
 */
function themeOwn(paint: Scene['paint'], view: NodeView): Attrs | undefined {
  if (view.note) return paint.note!.shape;
  if (paint.symbol && isSolid(view.shape)) return { stroke: paint.symbol };
  if (paint.embedFrame && view.block === 'embed') return { fill: paint.embedFrame };
  return undefined;
}

/**
 * The outline attributes of a node, from its palette slot and its style, over `own`
 * ({@link themeOwn}): a slot or the author's style still wins.
 */
function shapeAttrsOf(
  paint: Scene['paint'],
  view: NodeView,
  slot: PaletteTint | undefined,
  own?: Attrs
): Attrs {
  // A collapsed subgraph takes its palette slot; the author's style still wins (spread after).
  if (slot === undefined && isEmpty(view.style.shape))
    return own ? { ...paint.shape, ...own } : paint.shape;
  return {
    fill: slot?.fill ?? own?.fill ?? paint.node.fill,
    stroke: slot?.stroke ?? own?.stroke ?? paint.node.stroke,
    'stroke-width': paint.node.strokeWidth,
    filter: paint.node.shadow,
    ...view.style.shape,
  };
}

/**
 * Inner lines follow the outline, except a collapsed card's separator and dots, which take
 * the palette slot's border or else clusterBorder.
 */
function lineAttrsOf(
  paint: Scene['paint'],
  view: NodeView,
  slot: PaletteTint | undefined,
  shapeAttrs: Attrs
): Attrs {
  const plain = slot === undefined && isEmpty(view.style.shape);
  let lineAttrs: Attrs = plain
    ? paint.line
    : { stroke: shapeAttrs.stroke, 'stroke-width': shapeAttrs['stroke-width'] };
  if (paint.collapsedLine && view.shape === 'collapsedGroup') {
    lineAttrs = slot ? { stroke: slot.stroke } : paint.collapsedLine;
  }
  return plainLine(paint.node, lineAttrs, usesPlain(view.shape));
}

/** The fill, stroke and inner-line attributes of a node. */
function nodeAttrs(
  paint: Scene['paint'],
  view: NodeView,
  slot: PaletteTint | undefined
): { shapeAttrs: Attrs; lineAttrs: Attrs } {
  const own = themeOwn(paint, view);
  const shapeAttrs = shapeAttrsOf(paint, view, slot, own);
  // A solid symbol's inner lines are ink too, unless a slot or a style paints the node.
  if (own?.stroke && slot === undefined && isEmpty(view.style.shape)) {
    const ink = { stroke: own.stroke, 'stroke-width': paint.line['stroke-width'] };
    return { shapeAttrs, lineAttrs: ink };
  }
  return { shapeAttrs, lineAttrs: lineAttrsOf(paint, view, slot, shapeAttrs) };
}

/** A folded block's border and transparent background (#670). */
function foldedFrame(paint: Scene['paint'], view: NodeView): Attrs {
  return {
    fill: 'none',
    stroke: paint.node.stroke,
    'stroke-width': paint.node.strokeWidth,
    ...view.style.shape,
  };
}

/** The picture of a node that is not a folded block: block frame, image, icon or shape. */
function drawNodeBody(
  { w, flow, ctx, paint, warn }: Scene,
  view: NodeView,
  attrs: { shapeAttrs: Attrs; lineAttrs: Attrs }
): void {
  const v = view.vertex;
  if (view.block) {
    drawFramed(
      w,
      { width: view.w, height: view.h },
      view.label.height,
      view.embed ?? null,
      { rx: flow.pads.r > 0 ? flow.pads.r : undefined, ...attrs.shapeAttrs },
      paint.embedBkg
    );
  } else if (v?.img) drawImage(w, view, v.img, ctx.securityLevel ?? 'strict', warn);
  else if (v?.icon) {
    // D298: the glyph takes the author's stroke, else nodeBorder (`node.stroke`, the gradient
    // under neo).
    drawIcon(
      w,
      view,
      attrs.shapeAttrs,
      view.style.shape.stroke ?? paint.node.stroke,
      ctx,
      flow.pads.pad
    );
  } else {
    drawShape({
      kind: view.shape,
      w,
      width: view.w,
      height: view.h,
      attrs: attrs.shapeAttrs,
      lines: attrs.lineAttrs,
      pads: flow.pads,
      frame: view.frame,
    });
  }
}

/** The checked link of a node, or undefined when it has none or the level refuses it. */
function nodeHref({ ctx, warn }: Scene, v: NodeView['vertex']): ReturnType<typeof checkUrl> {
  if (v?.link === undefined) return undefined;
  return checkUrl(v.link, {
    securityLevel: ctx.securityLevel ?? 'strict',
    linkSchemes: ctx.linkSchemes,
    warn,
  });
}

/** A folded block: its frame, mark and title. */
function drawFoldedNode({ w, paint }: Scene, view: NodeView): void {
  const frame = foldedFrame(paint, view);
  const { type, label } = view.fold!;
  drawFolded(w, { width: view.w, height: view.h }, view.label, label!, type.length, {
    frame,
    mark: frame.stroke ?? paint.node.stroke,
    ...paint.folded!,
    title: view.style.text,
  });
}

function nodeLabelAttrs(scene: Scene, view: NodeView): Attrs | undefined {
  if (view.note) return { fill: scene.paint.note!.text };
  const v = view.vertex;
  const fill = view.style.shape.fill;
  const ink =
    fill && shapeFilled(view.shape) && !v?.img && !v?.icon ? inkOf(scene, fill) : undefined;
  return ink === undefined && isEmpty(view.style.text)
    ? undefined
    : { fill: ink, ...view.style.text };
}

function drawNode(scene: Scene, view: NodeView, tip?: string): void {
  const { w, layout, paint, warn } = scene;
  const box = layout.nodes.get(view.id);
  if (!box) return;
  const v = view.vertex;
  const slot = paint.slotOf(view);
  const { block } = view;
  w.open('g', {
    class: nodeClass(view) + cls(view.classes),
    'data-id': view.id,
    'data-ast': view.ast,
    'data-color-id': slot?.id,
    transform: translate(box.x, box.y),
    // A block is one image to assistive technology, named by its title (ADR-15).
    role: block ? 'img' : undefined,
    'aria-label': block ? v?.text || view.id : undefined,
    cursor: clickCursor(view.classes),
  });
  if (tip) textElement(w, 'title', tip);
  const href = nodeHref(scene, v);
  if (href) w.open('a', { href, target: checkLinkTarget(v?.linkTarget, warn) });
  if (block === 'folded') {
    drawFoldedNode(scene, view);
  } else {
    drawNodeBody(scene, drawnView(view, box, scene.flow.pads), nodeAttrs(paint, view, slot));
    // No attributes at all writes the same label as `{ fill: undefined }`.
    w.label(view.label, view.dx, view.dy, nodeLabelAttrs(scene, view));
  }
  if (href) w.close();
  w.close();
}
