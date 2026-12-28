// The layout contract for graph diagrams (DESIGN §6.1, D70). Both sides are plain data, but for
// `LayoutGraph.beside`: the diagram measures every box before layout, the engine never measures,
// and every backend (SVG now, ASCII later) reads the same LayoutModel (R-ARCH-3).

import type { ResolvedConfig } from '../config/resolve.ts';
import type { LayoutBeside } from './layered/beside.ts';
import type { LayoutMetrics } from './units.ts';

/** Flow direction: top to bottom, bottom to top, left to right, right to left. */
export type Dir = 'TB' | 'BT' | 'LR' | 'RL';

/** A side of a box. */
export type Side = 'top' | 'right' | 'bottom' | 'left';

export interface Point {
  x: number;
  y: number;
}

/**
 * A point on an edge route. `axis` says how the route runs into the point: `'v'` vertically,
 * `'h'` horizontally. Renderers use it to leave and reach nodes square to their sides.
 */
export interface RoutePoint extends Point {
  axis: 'v' | 'h';
}

export interface Size {
  width: number;
  height: number;
}

export interface Box {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface LayoutNode {
  id: string;
  /** Measured size of the node's box, in the units of the measurer (px for SVG, cells for ASCII). */
  width: number;
  height: number;
  /** Id of the group this node sits in. */
  parent?: string;
  shape?: string;
  /**
   * How much of the side that edges meet may be shared out between edge ends, measured across
   * the flow. 0 keeps every end at the middle. Defaults to the side's length less 24, also where
   * it is longer than the side.
   */
  span?: number;
  /**
   * Where on the box, down from its top, the line that `left` and `right` edge ends meet lies
   * (D501): an architecture service's icon centre, above its label. Defaults to the middle.
   * `compass` reads it, and `layered` for the ends it moves onto a named side (D503).
   */
  anchorY?: number;
  /**
   * Where the author pinned the node (D784): its centre, in layout units, as in `LayoutModel`.
   * Absolute for a node outside every group; for a node inside one, a layout that places pins
   * reads it relative to the group (D791). Diagrams fill it with `pinFor` of the shared package's `layout/pin`, the only
   * code that knows what the syntax's `x` and `y` mean. Only a layout whose loader lists
   * `supports: ['pin']` reads it; with any other, `mermaid` warns `LAYOUT_PIN_IGNORED`.
   */
  pin?: { x: number; y: number };
  /**
   * The node or group this node is a note on, and the side of it the note goes on (D966). The two
   * share a parent, and one edge without a label joins them. `layered` puts a note on a side
   * across the flow in its target's rank, next to it, with that edge straight between them, and
   * ranks one on a side along the flow on that side, whichever way its edge runs. For the edge of
   * a note across the flow it wins over `ports`. In another engine a note is a node like any
   * other, placed by its edge, and so it is in `layered` without `LayoutGraph.beside`.
   */
  beside?: { id: string; side: Side };
  /** Where the author placed the node for the `grid` engine (D879), unchecked. */
  placement?: LayoutPlacement;
  /**
   * Where the item comes in its document, among the nodes and groups it shares a container with
   * (D879). Only the `grid` engine reads it: siblings that carry it are placed in its order,
   * before those that do not. A diagram whose groups and nodes interleave in the source sets it
   * (state); without it, `grid` takes groups before nodes, each in graph order.
   */
  order?: number;
}

/**
 * Where an author placed a node or group for the `grid` engine (D879), as written: a diagram
 * copies a flowchart or agentflow `@{ row, column, horizontalAlign, verticalAlign }` here without
 * checking it, and where `grid.placements` cannot name the item by its id, sets `key`. Only the
 * grid engine reads it (`resolvePlacements`), with the map, and it rejects a bad coordinate there.
 * Every other engine ignores it, silently, as v12 did.
 */
export interface LayoutPlacement {
  row?: unknown;
  column?: unknown;
  horizontalAlign?: unknown;
  verticalAlign?: unknown;
  /**
   * The id an author writes for the item, which keys `grid.placements` (a class `Foo` for the
   * layout node `c:Foo`). Defaults to the item's id. Items with the same key take the map's
   * array entries in graph order.
   */
  key?: string;
}

export interface LayoutEdge {
  id: string;
  /** Node or group id. */
  source: string;
  /** Node or group id. */
  target: string;
  /** Least number of ranks the edge spans (`---->` gives more than 1). */
  minLen: number;
  /** Measured size of the edge label, including any room the diagram wants around it. */
  label?: Size;
  /**
   * Measured size of a small label at the source end (a class multiplicity), including any room
   * the diagram wants around it. The engine places it beside the route's first segment, off to
   * one side, outside the source box (D102).
   */
  startLabel?: Size;
  /** As `startLabel`, at the target end, also clear of `LayoutGraph.headRoom`. */
  endLabel?: Size;
  /**
   * Room a marker drawn at the source end takes (a class diamond): `length` out from the box
   * along the route, `width` across it, centred on the line. End labels keep clear of every
   * edge's markers, and in `layered` an edge's own end label stands past its marker's `length`
   * (D607); nothing else moves for them.
   */
  startMarker?: EndMarker;
  /** As `startMarker`, at the target end. */
  endMarker?: EndMarker;
  /**
   * The ends that carry an arrowhead, which shortens the line there. Without it, only the target
   * does. A label sits midway along the line that shows (D682): on an edge with a head at one end
   * it moves toward the other end, by a constant, and with heads at both ends or none it stays
   * midway between the two nodes.
   */
  heads?: { source: boolean; target: boolean };
  /**
   * The side each end leaves or enters by (D501, architecture's `a:R -- L:b`). In `compass`, an
   * end with none takes the side `direction` gives (D327). `layered` does not read it: a caller
   * that names sides passes `layered`'s model to `honourSides` of `@mermaid-js/core/layout/sides`
   * (D503, D718), which keeps ranks, node order and boxes and draws each such route again from its
   * sides (not on the grid). Architecture does.
   */
  sides?: { source?: Side; target?: Side };
  /**
   * Where each end meets its node, at a point on a side (D794): a JSON row's port. `layered`
   * reads it off the grid: it orders the children of a node by where their ports lie, so the
   * edges of a tree never cross, and each route leaves square to its port's side. For the same
   * end it wins over `sides`. An end on a group, a self-loop and the grid ignore it, and so do
   * the other engines (`mermaid` warns `LAYOUT_PORT_IGNORED`).
   */
  ports?: { source?: EdgePort; target?: EdgePort };
  /**
   * Ends that meet the border of the group their node sits in rather than the node (D501,
   * architecture's `{group}`). Only `compass` reads it.
   */
  border?: { source?: boolean; target?: boolean };
}

/** Where a group's title sits: at the top or the bottom, at the left, the middle or the right. */
export type TitlePosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

/** See `LayoutEdge.ports` (D794). */
export interface EdgePort {
  /**
   * Where the end meets the box, measured from the box's top (on `left` and `right`) or its left
   * (on `top` and `bottom`).
   */
  offset: number;
  /**
   * The side the end uses. `'facing'` lets the engine pick after placement: `right` when the
   * other end's box centre lies at or right of this box's centre, `left` otherwise, and `right`
   * when all of a box's facing ports at that end reach one node.
   */
  side: Side | 'facing';
}

/** See `LayoutEdge.startMarker`. */
export interface EndMarker {
  length: number;
  width: number;
}

export interface LayoutGroup {
  id: string;
  /** Id of the enclosing group. */
  parent?: string;
  /** Own direction. A group that an edge crosses inherits its parent's instead, as in v12. */
  direction?: Dir;
  /**
   * Room between the group's border and its content. The title sits inside `padding.top`, or
   * inside `padding.bottom` for a `titlePosition` at the bottom. A diagram sets the title's room
   * in `padding.top` whatever the position; `ctx.layout` swaps the two for a bottom title before
   * the engine runs (`withTitleRoom`, D899), so an engine reads the side the title is on.
   */
  padding: Box;
  title?: Size;
  /**
   * Room above a title at the top, in layout units (flowchart `subGraphTitleMargin.top`, D936).
   * `ctx.layout` adds it to `title.height` when the title is at the top or has no position, and
   * drops it when the title is at the bottom, `auto` titles included, before the engine runs
   * (`withTitleRoom`). A diagram sets it; an engine never receives it.
   */
  titleRoom?: number;
  /**
   * Where the title sits. Without it the engine places the title as it always did: `layered`,
   * `tree` and ELK at the top in the middle, `compass` at the top left. `swimlane` ignores it.
   */
  titlePosition?: TitlePosition;
  /**
   * Set instead of `titlePosition` when core is to find the title's place (`auto`, D899), and
   * naming the last place it may try: `ctx.layout` tries `top-left`, `top-center`, `top-right`
   * and, where the ladder ends at `bottom-center`, that too, and keeps the first where no route
   * runs through the title (`layoutTitles`). A diagram sets it and only core reads it: an engine
   * never receives it, and gets the place being tried as `titlePosition`.
   */
  titleLadder?: 'top-right' | 'bottom-center';
  /**
   * The layout algorithm the author named for this group (flowchart `id@{ algorithm: … }`), as
   * written. An engine that cannot lay a group out with another algorithm ignores it.
   */
  algorithm?: string;
  /** Where the author placed the group in its parent's grid (D879); see `LayoutPlacement`. */
  placement?: LayoutPlacement;
  /** Where the group comes in its document among its siblings (D879); see `LayoutNode.order`. */
  order?: number;
}

export interface LayoutSpacing {
  /** Between nodes in one rank (v12 `nodeSpacing`). */
  node: number;
  /** Between ranks (v12 `rankSpacing`). */
  rank: number;
  /** Between edges that run side by side. */
  edge: number;
}

/** How edges are routed: S-curves, right angles on tracks of their own, or straight lines. */
export type EdgeRouting = 'curved' | 'stepped' | 'straight';

export interface LayoutGraph {
  direction: Dir;
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  groups: LayoutGroup[];
  spacing: LayoutSpacing;
  /** Margin around the whole drawing (v12 `diagramPadding`). Defaults to 0. */
  diagramPadding?: number;
  /** Defaults to `'curved'`. */
  routing?: EdgeRouting;
  /** Room the arrowhead takes at an edge's head; labels sit midway along the visible line. */
  headRoom?: number;
  /**
   * Opt-in width budget (R-LAYOUT-5). A drawing wider than this is laid out tighter, and an
   * LR/RL drawing is turned to TB when the budget is under 640 and that is narrower.
   */
  availableWidth?: number;
  /**
   * Spacing for an LR/RL drawing that `availableWidth` turns to TB, when it differs from
   * `spacing`: with units that are not square (character cells) node and rank spacing swap axes,
   * so they convert differently. Defaults to `spacing`.
   */
  turnedSpacing?: LayoutSpacing;
  /**
   * The engine's length constants, from the diagram's unit profile (D77). Defaults to the px
   * values, so a graph without them lays out as before.
   */
  metrics?: LayoutMetrics;
  /**
   * Grid quantum (D77, D140): node boxes, ports and tracks land on whole multiples of it, and
   * each edge end gets its own cell. Only 1 (character cells) is supported; other values throw a
   * RangeError. With it set, every edge is routed at right angles (`stepped`) whatever `routing`
   * says, and `diagramPadding` is rounded up to whole cells.
   *
   * With it set, the model is in cells: a route point `(c, r)` is the cell in column `c`, row
   * `r`; a box of width `w` centred at `x` covers columns `x − w/2 + ½` to `x + w/2 − ½`. Each
   * edge end is the cell just outside its side, off the corners, and no two ends share a cell
   * once the sides have grown (D140, the model reports grown sizes).
   */
  grid?: number;
  /**
   * How `layered` places the nodes with a `beside`: `layoutBeside`, which has a subpath of its own
   * (`@mermaid-js/core/layout/beside`), so only a diagram with notes loads it (R-PERF-1).
   */
  beside?: LayoutBeside;
  /**
   * Nodes the author asked to share a row or a column, in order (D501, architecture's
   * `align row|column`). Only `compass` reads it.
   */
  align?: readonly { axis: 'row' | 'column'; members: readonly string[] }[];
  /**
   * Hint that a diagram's natural tree layout splits top-level branches across both sides of a
   * central root (for example, a mindmap). Tree engines that support both directional and
   * two-sided layouts may honour it when no explicit orientation is configured; all other engines
   * ignore it.
   */
  readonly twoSided?: boolean;
}

export interface LayoutModelNode {
  /** Centre of the node's box. */
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * How an edge's line is drawn through its route points, from a v12 `curve` name: an S-curve
 * (`curved`, every d3 curve), straight legs (`linear`), right angles (`step`, `stepBefore`,
 * `stepAfter`) or straight legs with rounded corners (`rounded`).
 */
export type EdgeCurve = 'curved' | 'linear' | 'step' | 'stepBefore' | 'stepAfter' | 'rounded';

export interface LayoutModelEdge {
  points: RoutePoint[];
  /** Centre of the label, when the edge has one. */
  label?: Point;
  /** Centre of the start label, when the edge has one. */
  startLabel?: Point;
  /** Centre of the end label, when the edge has one. */
  endLabel?: Point;
  ports: { source: Side; target: Side };
  /**
   * The curve the engine asks the edge to be drawn with, over the diagram's own (D878). Only
   * `grid` sets it, from `grid.curve`; a renderer draws its own curve where it is absent.
   */
  curve?: EdgeCurve;
  /** The corner radius of a `rounded` line, where the engine sets one (D878; `grid`). */
  radius?: number;
}

export interface LayoutModelGroup {
  /** Centre of the group's box. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Centre of the title. */
  title: Point;
}

export interface LayoutModel {
  width: number;
  height: number;
  nodes: Map<string, LayoutModelNode>;
  edges: Map<string, LayoutModelEdge>;
  groups: Map<string, LayoutModelGroup>;
  /** May differ from the input when `availableWidth` turned the drawing. */
  direction: Dir;
}

/** What an engine gets besides the graph. Engine-specific settings come from the `layout` config. */
export interface LayoutContext {
  readonly options?: Readonly<Record<string, unknown>>;
  /**
   * The render's resolved config (`mermaid` always passes it). A layout plugin reads its own
   * fragment's keys here (D153): `ctx.config.<its section>`, defaults already merged in.
   */
  readonly config?: ResolvedConfig;
  /**
   * Where an engine reports what it could not do or ignored (D879); `mermaid` adds each warning
   * to `RenderResult.warnings`. Absent when the engine is called on its own.
   */
  readonly warn?: (warning: { code: string; message: string }) => void;
}

export type LayoutEngine = (graph: LayoutGraph, ctx?: LayoutContext) => LayoutModel;
