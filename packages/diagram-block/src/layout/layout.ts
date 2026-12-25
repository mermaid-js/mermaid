/**
 * The block custom layout (spec #521 T3, `layoutKind: 'custom'`): `BlockModel` in, `BlockLayout`
 * out. Every label is measured first, through the injected measurer in the font it is drawn in
 * (pitfall 16). Only markdown node labels wrap automatically. A leaf's natural size
 * is its label plus its shape's padding (the theme's rows over `block.padding`, D152). The grid
 * is v12's (`grid.ts`), linear in blocks and depth. Then each block gets its outline (filling
 * its cell or keeping its size, spec #521 §Stretch; `kinds.ts`), edges are clipped at the
 * outlines (D441), and the bounds cover everything drawn plus v12's 5 px (D224). Lengths come
 * from the `block` config and the metrics table (pitfall 13).
 */
import type { RenderContext, Warning } from '@mermaid-js/core';
import { pxProfile } from '@mermaid-js/core/layout';
import { BLOCK_CONFIG_INVALID } from '../codes.ts';
import { checkStyle } from '@mermaid-js/core/svg';
import { layoutLabel, type FontKey, type LabelRole } from '@mermaid-js/core/text';
import { blockLabelSource, type Labelled } from '../labels.ts';
import { isComposite, type Block, type BlockEdge, type BlockModel } from '../model.ts';
import { themePads, type Pads } from '@mermaid-js/shared/shapes/kit';
import { clipOutline, outlineExtent, type Point } from '../shapes/outline.ts';
import { arrowheads } from '@mermaid-js/shared/svg/arrowheads';
import { clearTags } from './edge-label.ts';
import { placeGrid, sizeGrid, type GridNode } from './grid.ts';
import { kindOf, SHAPE_OF, type Natural } from './kinds.ts';
import { BLOCK_METRICS, CUBIC_MIDDLE, NORMAL_WEIGHT } from './metrics.ts';
import type {
  BlockEdgeLayout,
  BlockLayout,
  BlockNodeLayout,
  BlockShape,
  PlacedLabel,
  Rect,
} from './types.ts';
import { shownValue as shown } from '@mermaid-js/shared/config/readers';
import { textStyle } from '@mermaid-js/shared/svg/graph';

/** What the layout reads from the render context (`warn` for `BLOCK_CONFIG_INVALID`). */
export type BlockLayoutContext = Pick<RenderContext, 'config' | 'measurer' | 'theme'> &
  Partial<Pick<RenderContext, 'inline' | 'warn' | 'units'>>;

/** A measured label before it is placed. */
type Measured = Omit<PlacedLabel, 'x' | 'y'>;
type Measure = (item: Labelled, font: FontKey, style: number, role: LabelRole) => Measured;

/** One grid node and what the layout needs to draw it. */
interface Item extends BlockGridItem {
  /** The model block; for a space's cell, the space. */
  readonly block: Block;
  readonly parent?: number;
  readonly label?: Measured;
  /** Its natural size, label shift and band, as its kind measures it. */
  readonly natural: Natural;
}

/**
 * `block.padding` from the config (D226, D445): a finite number of 0 or more, at most
 * `BLOCK_METRICS.maxPadding`. Anything else lays out at the default (a negative padding would
 * overlap the cells it separates), and a larger one at the maximum, each with one
 * `BLOCK_CONFIG_INVALID` to `warn`.
 */
export function blockPadding(
  config: BlockLayoutContext['config'],
  warn?: (w: Warning) => void
): number {
  const p = (config as { block?: { padding?: unknown } }).block?.padding;
  if (p === undefined) return BLOCK_METRICS.padding;
  const invalid = (message: string): Warning => ({
    code: BLOCK_CONFIG_INVALID,
    message,
    path: 'block.padding',
  });
  if (typeof p !== 'number' || !Number.isFinite(p) || p < 0) {
    warn?.(
      invalid(
        `block.padding is ${shown(p)}, not a finite number of 0 or more; using ${BLOCK_METRICS.padding}`
      )
    );
    return BLOCK_METRICS.padding;
  }
  if (p > BLOCK_METRICS.maxPadding) {
    warn?.(
      invalid(
        `block.padding is ${p}, over ${BLOCK_METRICS.maxPadding}; using ${BLOCK_METRICS.maxPadding}`
      )
    );
    return BLOCK_METRICS.maxPadding;
  }
  return p;
}

const EMPTY_DIRS: readonly string[] = Object.freeze([]);
const EMPTY_CHILDREN: readonly GridNode[] = Object.freeze([]);
const NOTHING_NATURAL: Natural = Object.freeze({ w: 0, h: 0, dy: 0, band: 0 });

/** The base font and, per class list and own styles, the font a block's label is drawn in. */
function fonts(model: BlockModel, ctx: BlockLayoutContext) {
  const base: FontKey = {
    family: ctx.theme.value('fontFamily'),
    size: ctx.theme.number('fontSize'),
    weight: NORMAL_WEIGHT,
  };
  const baseFont: [FontKey, number] = [base, 0];
  let classDefs: Map<string, readonly string[]> | undefined;
  if (model.classDefs.length > 0) {
    classDefs = new Map<string, readonly string[]>();
    for (const c of model.classDefs) classDefs.set(c.id, [...c.styles, ...c.textStyles]);
  }
  let cache: Map<string, [FontKey, number]> | undefined;
  const fontOf = (block: Block): [FontKey, number] => {
    if (block.classes.length === 0 && block.styles.length === 0) return baseFont;
    // v12 looked each `class` statement's text up as one name (`classDb.get(className)`).
    const decls: string[] = [];
    if (classDefs) {
      for (const name of block.classes) {
        const defs = classDefs.get(name);
        if (defs) for (const s of defs) decls.push(s);
      }
    }
    for (const s of block.styles) decls.push(s);
    if (decls.length === 0) return baseFont;
    cache ??= new Map<string, [FontKey, number]>();
    const key = decls.join(';');
    let hit = cache.get(key);
    if (!hit) {
      // Only the font is read here; #556 checks the style again to draw it, and warns there.
      hit = textStyle(checkStyle(decls), base);
      cache.set(key, hit);
    }
    return hit;
  };
  return { base, fontOf };
}

/** One measured block of {@link blockGrid}: its grid node and how it is drawn. */
export interface BlockGridItem {
  readonly id: string;
  readonly shape: BlockShape;
  readonly grid: GridNode;
}

/**
 * The grid `layoutBlock` lays out, every label measured and every leaf at its natural size,
 * before the grid runs, with the padding it runs at (items in pre-order, a space once per cell).
 * Parity hands the same tree to v12's grid.
 */
export function blockGrid(
  model: BlockModel,
  ctx: BlockLayoutContext
): { root: GridNode; items: readonly BlockGridItem[]; padding: number } {
  const { root, items, padding } = prepare(model, ctx);
  return { root, items, padding };
}

/** The measured grid and what drawing it needs. */
function prepare(model: BlockModel, ctx: BlockLayoutContext) {
  const padding = blockPadding(ctx.config, ctx.warn);
  const pads = themePads(ctx.theme, padding);
  const font = fonts(model, ctx);
  const inline = ctx.inline ? { inline: ctx.inline } : {};
  const units = ctx.units ?? pxProfile;
  const measure: Measure = (item, f, style, role) => {
    const source = blockLabelSource(item, ctx);
    const wrap =
      role === 'node' && source.markup === 'markdown' && ctx.config.markdownAutoWrap !== false;
    // The ASCII renderer measures its own grid at natural width. Keep postLayout in sync.
    const width = wrap && units.id !== 'cell' ? units.builder.wrapWidth : Infinity;
    const t = layoutLabel(source.text, f, width, ctx.measurer, {
      ...source,
      ...inline,
      keepWords: units.id !== 'cell',
      style,
      role,
    });
    return { text: t, font: f, width: t.width, height: t.height };
  };
  const { root, items } = measureGrid(
    model,
    (b) => {
      const [f, bits] = font.fontOf(b);
      return measure(b, f, bits, isComposite(b) ? 'group' : 'node');
    },
    padding,
    pads
  );
  return { root, items, padding, pads, base: font.base, measure };
}

/** Lays out a block diagram in px. */
export function layoutBlock(model: BlockModel, ctx: BlockLayoutContext): BlockLayout {
  const { root, items, padding, pads, base, measure } = prepare(model, ctx);
  sizeGrid(root, padding, BLOCK_METRICS.maxSizings);
  placeGrid(root, padding);
  const blocks = new Array<BlockNodeLayout>(items.length);
  const indexById = new Map<string, number>();
  for (let i = 0; i < items.length; i++) {
    const b = placedBlock(items[i]!, padding, pads);
    blocks[i] = b;
    if (b.shape !== 'space' && !indexById.has(b.id)) indexById.set(b.id, i);
  }
  const placed = edgesOf(model.edges, blocks, indexById, (e) => measure(e, base, 0, 'edge'));
  const edges = clearTags(placed, blocks, () => arrowheads(ctx.theme), indexById);
  return { columns: model.columns, blocks, edges, padding, bounds: boundsOf(blocks, edges) };
}

/** Emits one grid node and item per cell of a `space:n` block. */
function measureSpace(
  block: Block,
  into: GridNode[],
  items: Item[],
  parent: number | undefined
): void {
  const cells = block.cells ?? 1;
  for (let j = 0; j < cells; j++) {
    const grid: GridNode = {
      space: true,
      span: 1,
      band: 0,
      children: EMPTY_CHILDREN,
      w: 0,
      h: 0,
      x: 0,
      y: 0,
    };
    into.push(grid);
    const item: {
      grid: GridNode;
      block: Block;
      id: string;
      shape: BlockShape;
      parent?: number;
      natural: Natural;
    } = { grid, block, id: `${block.id}-${j}`, shape: 'space', natural: NOTHING_NATURAL };
    if (parent !== undefined) item.parent = parent;
    items.push(item);
  }
}

/** Measures one non-space block and builds its grid node and item entry. */
function measureBlock(
  block: Block,
  label: (block: Block) => Measured,
  padding: number,
  pads: Pads,
  parent: number | undefined
): { grid: GridNode; children: GridNode[]; item: Item } {
  const type = block.type as Exclude<Block['type'], 'space'>;
  const text = isComposite(block) && block.label === '' ? undefined : label(block);
  const natural = kindOf(type).natural(
    text
      ? {
          type,
          span: block.span,
          directions: block.directions ?? EMPTY_DIRS,
          label: { w: text.width, h: text.height },
          padding,
          pads,
        }
      : {
          type,
          span: block.span,
          directions: block.directions ?? EMPTY_DIRS,
          padding,
          pads,
        }
  );
  const children: GridNode[] = [];
  const grid: GridNode =
    block.columns !== undefined
      ? {
          space: false,
          span: block.span,
          columns: block.columns,
          band: natural.band,
          children,
          w: natural.w,
          h: natural.h,
          x: 0,
          y: 0,
        }
      : {
          space: false,
          span: block.span,
          band: natural.band,
          children,
          w: natural.w,
          h: natural.h,
          x: 0,
          y: 0,
        };
  const item: {
    grid: GridNode;
    block: Block;
    id: string;
    shape: BlockShape;
    parent?: number;
    label?: Measured;
    natural: Natural;
  } = { grid, block, id: block.id, shape: SHAPE_OF[type], natural };
  if (parent !== undefined) item.parent = parent;
  if (text) item.label = text;
  return { grid, children, item };
}

/**
 * The grid of `model` (v12's root block and its tree), every block measured as its kind
 * measures it (`kinds.ts`); a block turned into a leaf type that keeps children (a later
 * mention, as in v12) starts at its shape's size, as v12 measured it. Spaces are one cell per
 * `space:n` cell (v12's clones), measured as nothing.
 */
function measureGrid(
  model: BlockModel,
  label: (block: Block) => Measured,
  padding: number,
  pads: Pads
): { root: GridNode; items: Item[] } {
  const items: Item[] = [];
  // Pre-order, without recursion: each entry fills its parent's child list in source order.
  const rootChildren: GridNode[] = [];
  const root: GridNode = {
    space: false,
    span: 1,
    columns: model.columns,
    band: 0,
    children: rootChildren,
    w: 0,
    h: 0,
    x: 0,
    y: 0,
  };
  const stack: { block: Block; into: GridNode[]; parent?: number }[] = [];
  const push = (blocks: readonly Block[], into: GridNode[], parent?: number): void => {
    for (let i = blocks.length - 1; i >= 0; i--) stack.push({ block: blocks[i]!, into, parent });
  };
  push(model.blocks, rootChildren);
  // A parent's children are pushed when it pops, so they pop before its later siblings
  // (pre-order) and fill its list in source order.
  while (stack.length > 0) {
    const { block, into, parent } = stack.pop()!;
    if (block.type === 'space') {
      measureSpace(block, into, items, parent);
      continue;
    }
    const { grid, children, item } = measureBlock(block, label, padding, pads, parent);
    into.push(grid);
    const index = items.length;
    items.push(item);
    if (block.children.length > 0) push(block.children, children, index);
  }
  return { root, items };
}

const rectAt = (cx: number, cy: number, w: number, h: number): Rect => ({
  x: cx - w / 2,
  y: cy - h / 2,
  width: w,
  height: h,
});

function outlineBox(
  outline: NonNullable<BlockNodeLayout['outline']>,
  gx: number,
  gy: number,
  gw: number,
  gh: number,
  cell: Rect
): Rect {
  if (outline.kind === 'rect' || outline.kind === 'cylinder') {
    return outline.width === gw && outline.height === gh
      ? cell
      : rectAt(gx, gy, outline.width, outline.height);
  }
  if (outline.kind === 'ellipse') {
    return rectAt(gx, gy, 2 * outline.rx, 2 * outline.ry);
  }
  const [x0, y0, x1, y1] = outlineExtent(outline);
  return { x: gx + x0, y: gy + y0, width: x1 - x0, height: y1 - y0 };
}

/** One item as placed: its cell, its outline and box, its label placed. */
function placedBlock(item: Item, padding: number, pads: Pads): BlockNodeLayout {
  const { grid, block, natural } = item;
  const cell = rectAt(grid.x, grid.y, grid.w, grid.h);
  const centre = { x: grid.x, y: grid.y };
  const result: {
    id: string;
    ast: Block['ast'];
    type: Block['type'];
    shape: BlockShape;
    parent?: number;
    span: number;
    columns?: number;
    cell: Rect;
    centre: Point;
    box: Rect;
    outline?: NonNullable<BlockNodeLayout['outline']>;
    label?: PlacedLabel;
    colorIndex?: number;
  } = {
    id: item.id,
    ast: block.ast,
    type: block.type,
    shape: item.shape,
    span: grid.span,
    cell,
    centre,
    box: cell,
  };
  if (item.parent !== undefined) result.parent = item.parent;
  if (grid.children.length > 0 && grid.columns !== undefined) result.columns = grid.columns;
  if (block.colorIndex !== undefined && isComposite(block)) result.colorIndex = block.colorIndex;
  if (block.type === 'space') return result;

  const { outline, label: offset } = kindOf(block.type).draw(
    item.label
      ? {
          type: block.type,
          span: block.span,
          directions: block.directions ?? EMPTY_DIRS,
          label: { w: item.label.width, h: item.label.height },
          padding,
          pads,
          natural,
          cell: { w: grid.w, h: grid.h },
        }
      : {
          type: block.type,
          span: block.span,
          directions: block.directions ?? EMPTY_DIRS,
          padding,
          pads,
          natural,
          cell: { w: grid.w, h: grid.h },
        }
  );
  result.outline = outline;
  result.box = outlineBox(outline, grid.x, grid.y, grid.w, grid.h, cell);
  if (item.label) {
    result.label = {
      text: item.label.text,
      font: item.label.font,
      width: item.label.width,
      height: item.label.height,
      x: grid.x + offset.x - item.label.width / 2,
      y: grid.y + offset.y - item.label.height / 2,
    };
  }
  return result;
}

/** Each drawn block by id (the first, as edges name it): built once per layout. */
export function blockIndex(
  blocks: readonly BlockNodeLayout[]
): ReadonlyMap<string, BlockNodeLayout> {
  const byId = new Map<string, BlockNodeLayout>();
  for (const b of blocks) if (b.shape !== 'space' && !byId.has(b.id)) byId.set(b.id, b);
  return byId;
}

const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });

/** Where the ray from `b`'s centre towards `toward` leaves its outline. */
function clipAt(b: BlockNodeLayout, dx: number, dy: number): Point {
  return b.outline ? add(b.centre, clipOutline(b.outline, dx, dy)) : b.centre;
}

/** Self-loop cubic geometry standing out to the top right of `a`. */
function loopGeometry(
  a: BlockNodeLayout,
  angle: number,
  loopReach: number
): { points: Point[]; middle: Point } {
  const u1x = Math.sin(angle);
  const u1y = -Math.cos(angle);
  const u2x = Math.cos(angle);
  const u2y = -Math.sin(angle);
  const s = clipAt(a, u1x, u1y);
  const t = clipAt(a, u2x, u2y);
  const c1 = { x: s.x + loopReach * u1x, y: s.y + loopReach * u1y };
  const c2 = { x: t.x + loopReach * u2x, y: t.y + loopReach * u2y };
  const { end, control } = CUBIC_MIDDLE;
  const middle = {
    x: end * (s.x + t.x) + control * (c1.x + c2.x),
    y: end * (s.y + t.y) + control * (c1.y + c2.y),
  };
  return { points: [s, c1, c2, t], middle };
}

/** Straight edge geometry clipped at both outlines, with its midpoint. */
function lineGeometry(a: BlockNodeLayout, b: BlockNodeLayout): { points: Point[]; middle: Point } {
  let dx = b.centre.x - a.centre.x;
  let dy = b.centre.y - a.centre.y;
  const sameCentre = !(dx !== 0 || dy !== 0);
  if (sameCentre) {
    dx = 0;
    dy = 1;
  }
  const s = clipAt(a, dx, dy);
  const t = sameCentre ? clipAt(b, dx, dy) : clipAt(b, -dx, -dy);
  const ax = a.centre.x;
  const ay = a.centre.y;
  let middle = { x: (ax + b.centre.x) / 2, y: (ay + b.centre.y) / 2 };
  const ls = (s.x - ax) * dx + (s.y - ay) * dy;
  const lm = (middle.x - ax) * dx + (middle.y - ay) * dy;
  const lt = (t.x - ax) * dx + (t.y - ay) * dy;
  if (!(Math.min(ls, lt) <= lm && lm <= Math.max(ls, lt))) {
    middle = { x: (s.x + t.x) / 2, y: (s.y + t.y) / 2 };
  }
  return { points: [s, middle, t], middle };
}

/**
 * The edges (D441): v12's straight segment between the centres, clipped at both outlines, with
 * its middle point at the centres' midpoint (where v12 put the label); between two blocks with
 * one centre, straight down from it. When an end's block holds the other, the midpoint can fall
 * outside the clipped ends; the middle point is then theirs. A self-loop is a cubic from the
 * outline back to it, standing out to the top right. Parallel edges overlap, as in v12.
 */
function edgesOf(
  edges: readonly BlockEdge[],
  blocks: readonly BlockNodeLayout[],
  indexById: ReadonlyMap<string, number>,
  measure: (edge: BlockEdge) => Measured
): BlockEdgeLayout[] {
  const { loopAngle, loopReach } = BLOCK_METRICS;
  const angle = (loopAngle * Math.PI) / 180;
  const out: BlockEdgeLayout[] = [];
  for (const e of edges) {
    const ai = indexById.get(e.start);
    const bi = indexById.get(e.end);
    if (ai === undefined || bi === undefined) continue;
    const a = blocks[ai]!;
    const b = blocks[bi]!;
    const kind: BlockEdgeLayout['kind'] = a === b ? 'loop' : 'line';
    const { points, middle } = a === b ? loopGeometry(a, angle, loopReach) : lineGeometry(a, b);
    const label = labelRoom(e, middle, measure);
    const edge: {
      id: string;
      ast: BlockEdge['ast'];
      start: string;
      end: string;
      kind: BlockEdgeLayout['kind'];
      points: Point[];
      arrowTypeStart: BlockEdge['arrowTypeStart'];
      arrowTypeEnd: BlockEdge['arrowTypeEnd'];
      thickness: BlockEdge['thickness'];
      pattern: BlockEdge['pattern'];
      label?: PlacedLabel;
    } = {
      id: e.id,
      ast: e.ast,
      start: e.start,
      end: e.end,
      kind,
      points,
      arrowTypeStart: e.arrowTypeStart,
      arrowTypeEnd: e.arrowTypeEnd,
      thickness: e.thickness,
      pattern: e.pattern,
    };
    if (label) edge.label = label;
    out.push(edge);
  }
  return out;
}

/**
 * An edge label's room centred on `middle`: the text plus the px profile's `labelPatch` (D629),
 * as the tag is drawn. An empty label, or one of only whitespace, draws no tag (D626) and so
 * takes no room.
 */
function labelRoom(
  edge: BlockEdge,
  middle: Point,
  measure: (edge: BlockEdge) => Measured
): PlacedLabel | undefined {
  if (edge.label === '') return undefined;
  const measured = measure(edge);
  if (blank(measured.text)) return undefined;
  const patch = pxProfile.builder.labelPatch;
  const width = measured.width + patch.x;
  const height = measured.height + patch.y;
  return {
    text: measured.text,
    font: measured.font,
    width,
    height,
    x: middle.x - width / 2,
    y: middle.y - height / 2,
  };
}

/** Whether a measured label shows nothing: no inline box and only whitespace (as `edgeLabel`). */
function blank(label: PlacedLabel['text']): boolean {
  return label.lines.every((line) => line.every((r) => r.kind !== 'box' && !r.text.trim()));
}

/** Every box and point drawn (D224): outlines, labels, edge points and edge labels. */
export function* drawnBoxes(
  layout: Pick<BlockLayout, 'blocks' | 'edges'>
): Generator<[string, Rect]> {
  for (const b of layout.blocks) {
    if (!b.outline) continue;
    yield [`block ${b.id}`, b.box];
    if (b.label) yield [`label of ${b.id}`, b.label];
  }
  for (const e of layout.edges) {
    for (const [i, p] of e.points.entries()) {
      yield [`edge ${e.id} point ${i}`, { x: p.x, y: p.y, width: 0, height: 0 }];
    }
    if (e.label) yield [`label of edge ${e.id}`, e.label];
  }
}

interface BoundsAcc {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function includeRect(acc: BoundsAcc, r: Rect): void {
  const rx1 = r.x + r.width;
  const ry1 = r.y + r.height;
  if (r.x < acc.x0) acc.x0 = r.x;
  if (r.y < acc.y0) acc.y0 = r.y;
  if (rx1 > acc.x1) acc.x1 = rx1;
  if (ry1 > acc.y1) acc.y1 = ry1;
}

function includePoint(acc: BoundsAcc, p: Point): void {
  if (p.x < acc.x0) acc.x0 = p.x;
  if (p.y < acc.y0) acc.y0 = p.y;
  if (p.x > acc.x1) acc.x1 = p.x;
  if (p.y > acc.y1) acc.y1 = p.y;
}

/** The union of everything drawn, and the margin around it; the margin alone when nothing is. */
function boundsOf(blocks: readonly BlockNodeLayout[], edges: readonly BlockEdgeLayout[]): Rect {
  const acc: BoundsAcc = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const b of blocks) {
    if (!b.outline) continue;
    includeRect(acc, b.box);
    if (b.label) includeRect(acc, b.label);
  }
  for (const e of edges) {
    for (const p of e.points) includePoint(acc, p);
    if (e.label) includeRect(acc, e.label);
  }
  const empty = acc.x0 > acc.x1;
  const x0 = empty ? 0 : acc.x0;
  const y0 = empty ? 0 : acc.y0;
  const x1 = empty ? 0 : acc.x1;
  const y1 = empty ? 0 : acc.y1;
  const { margin } = BLOCK_METRICS;
  return {
    x: x0 - margin,
    y: y0 - margin,
    width: x1 - x0 + 2 * margin,
    height: y1 - y0 + 2 * margin,
  };
}
