// Draws a laid-out flowchart through the SvgWriter (DESIGN §7). Structure follows v12's group
// classes (`clusters`, `edgePaths`, `edgeLabels`, `nodes`); every vertex, edge and subgraph is
// one element with `data-id`, `data-ast` and semantic classes (R-SVG-2, -3, R-PARSE-8).
import type {
  LayoutModel,
  LayoutModelGroup,
  LayoutModelNode,
  RoutePoint,
} from '@mermaid-js/core/layout';
import { layeredPx as layered, pxProfile } from '@mermaid-js/core/internal/layout-runtime';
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
import { towardCentre, type Shape } from '@mermaid-js/shared/shapes/kit';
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
  FLAG_COLLAPSED,
  FLAG_EDGE_LABEL,
  FLAG_EMBED,
  FLAG_FOLDED,
  FLAG_PLAIN,
  FLAG_SOLID,
  framed,
  shapeDef,
  shapeDefInset,
  shapeOutline,
  shapeSize,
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

/** The view's shape definition, resolved by shape name so `NodeView` stays plain data. */
const defOf = (view: NodeView): Shape => shapeDef(view.shape);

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
  // A fixed-size symbol (a junction dot, a fork bar) keeps its size, centred in the box.
  if ((box.width <= view.w && box.height <= view.h) || defOf(view).symbol === true) return view;
  const w = Math.max(view.w, box.width);
  const h = Math.max(view.h, box.height);
  return { ...view, w, h, frame: grownFrame(view, w, h, pads) };
}

function sideInset(p: RoutePoint, view: NodeView, box: LayoutModelNode, pads: Pads): RoutePoint {
  const dx = p.x - box.x;
  const dy = p.y - box.y;
  const insetAt = (side: number, t: number) =>
    view.vertex?.icon
      ? iconInset(view, side, t, pads.pad)
      : shapeDefInset(defOf(view), view.w, view.h, side, t, framed(pads, view.frame));
  if (Math.abs(Math.abs(dy) - box.height / 2) < 0.5) {
    const side = dy < 0 ? 0 : 2;
    const a = insetAt(side, dx) + (box.height - view.h) / 2;
    return a === 0 ? p : { ...p, y: p.y + (side === 0 ? a : -a) };
  }
  if (Math.abs(Math.abs(dx) - box.width / 2) < 0.5) {
    const side = dx < 0 ? 3 : 1;
    const a = insetAt(side, dy) + (box.width - view.w) / 2;
    return a === 0 ? p : { ...p, x: p.x + (side === 3 ? a : -a) };
  }
  return p;
}

// Moves a route end from the node's box onto the outline of the shape drawn in it.
function inset(
  p: RoutePoint,
  measured: NodeView | undefined,
  box: LayoutModelNode | undefined,
  pads: Pads
): RoutePoint {
  if (!measured || !box || measured.group) return p;
  const d = defOf(measured);
  if (
    !measured.vertex?.icon &&
    !d.inset &&
    !d.outline &&
    !d.points &&
    box.width === measured.w &&
    box.height === measured.h
  )
    return p;
  if (d.symbol === true && (box.width > measured.w + 1 || box.height > measured.h + 1)) {
    const polygons =
      shapeOutline(measured.shape, measured.w, measured.h, framed(pads, measured.frame)) ?? [];
    const local = { x: p.x - box.x, y: p.y - box.y };
    const s = towardCentre(local, polygons);
    return { ...p, x: p.x - s * local.x, y: p.y - s * local.y };
  }
  return sideInset(p, drawnView(measured, box, pads), box, pads);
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
/** What `paints` needs to know of the views, read from them as they are now. */
function flagsOf(flow: Prepared): number {
  let flags = 0;
  for (const n of flow.nodes) {
    const d = defOf(n);
    if (d.plain) flags |= FLAG_PLAIN;
    if (d.solid) flags |= FLAG_SOLID;
    if (n.shape === 'collapsedGroup') flags |= FLAG_COLLAPSED;
    if (n.block === 'folded') flags |= FLAG_FOLDED;
    else if (n.block === 'embed') flags |= FLAG_EMBED;
  }
  for (const e of flow.edges) if (e.label.width > 0) return flags | FLAG_EDGE_LABEL;
  return flags;
}

function paints(theme: ThemeOf, flow: Prepared, lanes: boolean): Paints {
  const flags = flagsOf(flow);
  const heads = arrowheads(theme);
  const node = nodePaint(theme, () => (flags & FLAG_PLAIN) !== 0);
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
  const collapsedLine =
    (flags & FLAG_COLLAPSED) !== 0 ? { stroke: theme.color('clusterBorder') } : undefined;
  const laneStroke = lanes ? theme.color('clusterBorder') : undefined;
  // Read here, not in core, so the theme inventory lists the diagrams that use them.
  const folded =
    (flags & FLAG_FOLDED) !== 0
      ? { ink: theme.color('nodeBorder'), muted: theme.color('mutedBorder') }
      : undefined;
  const embeds = (flags & FLAG_EMBED) !== 0;
  const embedBkg = embeds ? theme.color('embedBkg') : undefined;
  // The frame around an embedded diagram, where the theme fills it like the panel (D909).
  const embedFrame =
    embeds && theme.value('flowchartEmbedFrameBkg') !== UNSET
      ? theme.color('flowchartEmbedFrameBkg')
      : undefined;
  const slot = paletteSlots(theme);
  const slotOf = (view: Pick<NodeView, 'order'>): PaletteTint | undefined =>
    view.order === undefined ? undefined : slot(view.order);
  const labelPaint =
    (flags & FLAG_EDGE_LABEL) !== 0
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
    (flags & FLAG_SOLID) !== 0 && theme.value('flowchartSymbolColor') !== UNSET
      ? theme.color('flowchartSymbolColor')
      : undefined;
  const head: MarkerPaint = { fill: node.arrow };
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
  inks?: Map<string, ReturnType<FlowRenderContext['theme']['ink']>>;
  /** Highest positive step across the model, 0 when no step animation is active (D948). */
  readonly stepCount: number;
  /** Render-local scratch LineEnd reused synchronously across `marker()` calls. */
  readonly endBuf?: { x: number; y: number; dx: number; dy: number };
  /** Seconds per step when `stepCount > 0`. */
  readonly stepDuration: number;
  /** Root `data-p` scope for reduced-motion CSS isolation when `stepCount > 0`. */
  readonly stepScope: string;
  /** Precomputed edge paths when `stepNumbers` needs them before `<svg>` opens. */
  readonly edgePaths?: ReadonlyMap<string, StepEdgeGeometry>;
}

type Ink = ReturnType<ThemeOf['ink']>;

/** `theme.ink(fill)`, worked out once per fill in a render (`ink` reads only the theme). */
function inkOf(scene: Scene, fill: string): Ink {
  const inks = (scene.inks ??= new Map<string, Ink>());
  let ink = inks.get(fill);
  if (ink === undefined && !inks.has(fill)) inks.set(fill, (ink = scene.ctx.theme.ink(fill)));
  return ink;
}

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
  const { node } = paint;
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
    stepCount,
    stepDuration,
    stepScope,
    edgePaths,
    endBuf: { x: 0, y: 0, dx: 0, dy: 0 },
  };
  // v12's `flowchartTitleText`: 18 px in `textColor`, `titleTopMargin` above the drawing (D652).
  const title = placeTitle(model.title, layout.width, conf?.titleTopMargin ?? 25, ctx, 18);
  const ink = title && ctx.theme.color('textColor');
  const baseViewBox = titledViewBox(layout, title, conf?.diagramPadding ?? 8);
  const viewBox = badges.length > 0 ? expandViewBoxForBadges(baseViewBox, badges) : baseViewBox;
  openSvgRoot(w, ctx, {
    name: 'flowchart',
    viewBox,
    maxWidth: conf?.useMaxWidth !== false,
    title: model.accTitle,
    desc: model.accDescr,
    reducedMotion: stepCount > 0,
    attrs: { 'font-family': node.font, 'font-size': node.fontSize },
  });
  if (paint.cluster) drawClusters(scene);
  w.open('g', {
    class: 'edgePaths',
    fill: 'none',
    stroke: node.line,
    'stroke-width': node.strokeWidth,
    'stroke-linecap': 'round',
  });
  for (const e of flow.edges) drawEdge(scene, e);
  w.close();
  w.open('g', { class: 'edgeLabels' });
  if (paint.edgeLabel) for (const e of flow.edges) drawEdgeLabel(scene, e);
  w.close();
  const tips = model.tooltips.length > 0 ? new Map(model.tooltips) : undefined;
  w.open('g', { class: 'nodes', fill: node.text });
  for (const view of flow.nodes) drawNode(scene, view, tips?.get(view.id));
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

const EDGE_CLASS: Readonly<Record<string, string>> = {
  normal: 'edge flowchart-link edge-thickness-normal edge-pattern-solid',
  thick: 'edge flowchart-link edge-thickness-thick edge-pattern-solid',
  dotted: 'edge flowchart-link edge-thickness-normal edge-pattern-dotted',
  invisible: 'edge flowchart-link edge-thickness-invisible',
};

function edgeClass(edge: EdgeView['edge']): string {
  const base = EDGE_CLASS[edge.stroke] ?? EDGE_CLASS.normal!;
  if (!edge.animate && !edge.animation && edge.classes.length === 0) return base;
  const animation =
    edge.animate || edge.animation ? ` edge-animation-${edge.animation ?? 'fast'}` : '';
  return base + animation + (edge.classes.length === 0 ? '' : cls(edge.classes));
}

/** The edge's line: its weight and pattern, then the author's style, then an animation's dashes. */
function edgeLine(edge: EdgeView['edge'], d: Attrs['d'], style: Attrs, animated: boolean): Attrs {
  if (!animated && isEmpty(style)) {
    if (edge.stroke === 'thick') return { d, 'stroke-width': THICK, fill: 'none' };
    if (edge.stroke === 'dotted')
      return { d, 'stroke-dasharray': DOTTED, 'stroke-linecap': 'butt', fill: 'none' };
    return { d, fill: 'none' };
  }
  const dotted = edge.stroke === 'dotted';
  const width = edge.stroke === 'thick' ? THICK : undefined;
  const dash = dotted ? DOTTED : undefined;
  // v12 drew dotted edges with butt caps; the group's round caps close a 2px dash's gaps.
  // Animated edges keep round caps, as v12's .edge-animation-* rules set them.
  const cap = dotted && !animated ? 'butt' : undefined;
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

const setEnd = (
  buf: { x: number; y: number; dx: number; dy: number },
  x: number,
  y: number,
  dx: number,
  dy: number
) => {
  buf.x = x;
  buf.y = y;
  buf.dx = dx;
  buf.dy = dy;
  return buf;
};

function drawEdgeMarkers(scene: Scene, e: EdgeView, path: EdgePath, style: Attrs): void {
  if (e.start === 'none' && e.end === 'none') return;
  const { w, paint } = scene;
  const buf = scene.endBuf ?? { x: 0, y: 0, dx: 0, dy: 0 };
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
  if (e.start !== 'none')
    marker(w, e.start, setEnd(buf, path.sx, path.sy, path.sdx, path.sdy), headPaint, paint.heads);
  if (e.end !== 'none')
    marker(w, e.end, setEnd(buf, path.ex, path.ey, path.edx, path.edy), headPaint, paint.heads);
}

function insetRoutePoints(layout: FlowLayout, flow: Prepared, e: EdgeView) {
  const route = layout.edges.get(e.id);
  if (!route || route.points.length <= 1 || e.edge.stroke === 'invisible') return undefined;
  const points = [...route.points];
  const last = points.length - 1;
  const { views, pads } = flow;
  points[0] = inset(points[0]!, views.get(e.source), layout.nodes.get(e.source), pads);
  points[last] = inset(points[last]!, views.get(e.target), layout.nodes.get(e.target), pads);
  return { route, points };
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

function resolveEdgePath(scene: Scene, e: EdgeView): EdgePath | undefined {
  const { w, layout, flow, paint, edgePaths } = scene;
  if (edgePaths) return edgePaths.get(e.id)?.path;
  const route = layout.edges.get(e.id);
  if (!route || route.points.length <= 1 || e.edge.stroke === 'invisible') return undefined;
  const rp = route.points;
  const last = rp.length - 1;
  const { views, pads } = flow;
  const p0 = inset(rp[0]!, views.get(e.source), layout.nodes.get(e.source), pads);
  const pLast = inset(rp[last]!, views.get(e.target), layout.nodes.get(e.target), pads);
  let points: RoutePoint[] | undefined;
  if (last === 1) {
    if (p0 !== rp[0] || pLast !== rp[1]) points = [p0, pLast];
  } else {
    points = [...rp];
    points[0] = p0;
    points[last] = pLast;
  }
  const startTrim = e.start === 'none' ? 0 : markerTrim(e.start, paint.heads);
  const endTrim = e.end === 'none' ? 0 : markerTrim(e.end, paint.heads);
  // The copy is handed over: the route drawing works in it, without copies of its own.
  return drawEdgeRoute(w, route, e, startTrim, endTrim, points);
}

function drawEdge(scene: Scene, e: EdgeView): void {
  const { w, paint, stepCount, stepDuration, stepScope } = scene;
  const edge = e.edge;
  w.open('g', { class: edgeClass(edge), 'data-id': edge.id, 'data-ast': edge.ast });
  const path = resolveEdgePath(scene, e);
  if (path) {
    const style = e.style.shape;
    w.outline('edge', 'path', edgeLine(edge, path.d, style, animateEdge(w, edge)));
    drawEdgeMarkers(scene, e, path, style);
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

/** A node's own classes: a collapsed subgraph's card, a block (ADR-15), or a plain node. */
function nodeClass(view: NodeView): string {
  if (view.shape === 'collapsedGroup') return 'node cluster collapsed';
  if (!view.block) return 'node default';
  return view.block === 'folded' ? 'node embed folded' : 'node embed';
}

/** A folded block: its frame, mark and title. */
function drawFoldedNode({ w, paint }: Scene, view: NodeView): void {
  const frame: Attrs = {
    fill: 'none',
    stroke: paint.node.stroke,
    'stroke-width': paint.node.strokeWidth,
    ...view.style.shape,
  };
  const { type, label } = view.fold!;
  drawFolded(w, { width: view.w, height: view.h }, view.label, label!, type.length, {
    frame,
    mark: frame.stroke ?? paint.node.stroke,
    ...paint.folded!,
    title: view.style.text,
  });
}

function openNodeGroup(
  w: SvgWriter,
  view: NodeView,
  box: LayoutModelNode,
  slot: PaletteTint | undefined
): void {
  const { block } = view;
  const hasClasses = view.classes.length > 0;
  const clsName = hasClasses ? nodeClass(view) + cls(view.classes) : nodeClass(view);
  const transform = translate(box.x, box.y);
  w.open(
    'g',
    !block && slot === undefined && !hasClasses
      ? { class: clsName, 'data-id': view.id, 'data-ast': view.ast, transform }
      : {
          class: clsName,
          'data-id': view.id,
          'data-ast': view.ast,
          'data-color-id': slot?.id,
          transform,
          // A block is one image to assistive technology, named by its title (ADR-15).
          role: block ? 'img' : undefined,
          'aria-label': block ? view.vertex?.text || view.id : undefined,
          cursor: hasClasses ? clickCursor(view.classes) : undefined,
        }
  );
}

function resolveShapeAttrs(
  paint: Scene['paint'],
  styleShape: Attrs,
  slot: PaletteTint | undefined,
  own: Attrs | undefined,
  plainStyle: boolean
): Attrs {
  if (plainStyle) return own ? { ...paint.shape, ...own } : paint.shape;
  return {
    fill: slot?.fill ?? own?.fill ?? paint.node.fill,
    stroke: slot?.stroke ?? own?.stroke ?? paint.node.stroke,
    'stroke-width': paint.node.strokeWidth,
    filter: paint.node.shadow,
    ...styleShape,
  };
}

function resolveLineAttrs(
  paint: Scene['paint'],
  view: NodeView,
  slot: PaletteTint | undefined,
  own: Attrs | undefined,
  shapeAttrs: Attrs,
  plainStyle: boolean
): Attrs {
  if (plainStyle && !own && !paint.collapsedLine && !paint.node.plainStroke) return paint.line;
  let baseLine: Attrs;
  if (paint.collapsedLine && view.shape === 'collapsedGroup') {
    baseLine = slot ? { stroke: slot.stroke } : paint.collapsedLine;
  } else if (plainStyle && !own?.stroke) {
    baseLine = paint.line;
  } else {
    baseLine = { stroke: shapeAttrs.stroke, 'stroke-width': shapeAttrs['stroke-width'] };
  }
  return plainLine(paint.node, baseLine, defOf(view).plain === true);
}

function drawNodeContent(
  scene: Scene,
  view: NodeView,
  box: LayoutModelNode,
  slot: PaletteTint | undefined
): void {
  const { w, flow, ctx, paint, warn } = scene;
  const v = view.vertex;
  const d = defOf(view);
  const styleShape = view.style.shape;
  const plainStyle = slot === undefined && isEmpty(styleShape);
  let own: Attrs | undefined;
  if (paint.symbol && d.solid === true) own = { stroke: paint.symbol };
  else if (paint.embedFrame && view.block === 'embed') own = { fill: paint.embedFrame };
  const shapeAttrs = resolveShapeAttrs(paint, styleShape, slot, own, plainStyle);
  const pads = flow.pads;
  const dv = drawnView(view, box, pads);
  if (view.block) {
    drawFramed(
      w,
      { width: dv.w, height: dv.h },
      dv.label.height,
      dv.embed ?? null,
      { rx: pads.r > 0 ? pads.r : undefined, ...shapeAttrs },
      paint.embedBkg
    );
  } else if (v?.img) drawImage(w, dv, v.img, ctx.securityLevel ?? 'strict', warn);
  else if (v?.icon) {
    drawIcon(w, dv, shapeAttrs, styleShape.stroke ?? paint.node.stroke, ctx, pads.pad);
  } else {
    const lineAttrs = resolveLineAttrs(paint, view, slot, own, shapeAttrs, plainStyle);
    d.draw(w, dv.w, dv.h, shapeAttrs, lineAttrs, framed(pads, dv.frame));
  }
}

function drawNode(scene: Scene, view: NodeView, tip?: string): void {
  const { w, layout, ctx, paint, warn } = scene;
  const box = layout.nodes.get(view.id);
  if (!box) return;
  const v = view.vertex;
  const slot = view.order === undefined ? undefined : paint.slotOf(view);
  openNodeGroup(w, view, box, slot);
  if (tip) textElement(w, 'title', tip);
  const href =
    v?.link === undefined
      ? undefined
      : checkUrl(v.link, {
          securityLevel: ctx.securityLevel ?? 'strict',
          linkSchemes: ctx.linkSchemes,
          warn,
        });
  if (href) w.open('a', { href, target: checkLinkTarget(v?.linkTarget, warn) });
  if (view.block === 'folded') {
    drawFoldedNode(scene, view);
  } else {
    drawNodeContent(scene, view, box, slot);
    const fill = view.style.shape.fill;
    const ink =
      fill && defOf(view).bare !== true && !v?.img && !v?.icon ? inkOf(scene, fill) : undefined;
    // No attributes at all writes the same label as `{ fill: undefined }`.
    w.label(
      view.label,
      view.dx,
      view.dy,
      ink === undefined && isEmpty(view.style.text) ? undefined : { fill: ink, ...view.style.text }
    );
  }
  if (href) w.close();
  w.close();
}
