// What node shapes are built from: the padding a shape is sized with, the shape definition, and the
// sizers, outline helpers and path builders several shapes (and the diagrams that draw a shape
// their own way) share, with v12's shape names and the theme's padding and radius tokens. Every
// shape goes through `w.outline` (D302): the outline as `node`, inner lines as `divider`, a filled
// piece inside a shape as `part`, small dots as `mark`.
import type { Attrs, OutlineRole, PathData, SvgWriter } from '@mermaid-js/core/svg';
import type { Theme } from '@mermaid-js/core/theme';
import type { Rect } from '../layout/bounds.ts';

/** Padding added across (`x`) and down (`y`). */
export interface PadXY {
  readonly x: number;
  readonly y: number;
}

/** Room around the label, from the theme's padding variables (D152) and the diagram's `padding`. */
export interface Pads {
  /** `nodePaddingX` / `nodePaddingY`, per side: the rectangle and the shapes that share it. */
  readonly node: PadXY;
  /** Corner radius of rounded shapes. */
  readonly r: number;
  /** The diagram's `padding`: the diamond and rounded rectangle use it in every theme. */
  readonly pad: number;
  /** `stadiumPaddingX` / `stadiumPaddingY`, totals. */
  readonly stadium: PadXY;
  /** `hexagonPaddingX` (to the width) / `hexagonPaddingY` (to the height), totals. */
  readonly hexagon: PadXY;
  /** `hexagonSlant`: each pointed end of a hexagon is its height over this. */
  readonly hexagonSlant: number;
  /** `subroutinePadding*`, `cylinderPadding*`, `leanPadding*`, `oddPadding*`: totals. */
  readonly subroutine: PadXY;
  readonly cylinder: PadXY;
  readonly lean: PadXY;
  readonly odd: PadXY;
  /** `doubleCircleGap` (between the rings) / `doubleCirclePadding` (label to inner ring). */
  readonly ringGap: number;
  readonly ringPad: number;
  /** `circlePadding` (added to the label diagonal) / `circleMinDiameter`. */
  readonly circlePad: number;
  readonly circleMin: number;
  /**
   * `diamondRadius`: how far each tip of a diamond is rounded off, along its sides (D909).
   * Sharp tips when 0 or absent.
   */
  readonly diamondR?: number;
}

/** The smallest `hexagonSlant` drawn: a slant of 0 would put a hexagon's points at infinity. */
const MIN_SLANT = 1;

/** The theme's shape padding, over the diagram's own `padding` (`flowchart.padding`, `block.padding`). */
export function themePads(theme: Theme, pad: number): Pads {
  const padOf = (name: string): number => theme.padding(name, pad);
  const xy = (shape: string): PadXY => ({
    x: padOf(`${shape}PaddingX`),
    y: padOf(`${shape}PaddingY`),
  });
  return {
    node: xy('node'),
    r: theme.number('radius'),
    pad,
    stadium: xy('stadium'),
    hexagon: xy('hexagon'),
    hexagonSlant: Math.max(theme.number('hexagonSlant'), MIN_SLANT),
    subroutine: xy('subroutine'),
    cylinder: xy('cylinder'),
    lean: xy('lean'),
    odd: xy('odd'),
    ringGap: theme.number('doubleCircleGap'),
    ringPad: padOf('doubleCirclePadding'),
    circlePad: padOf('circlePadding'),
    circleMin: theme.number('circleMinDiameter'),
    diamondR: theme.number('diamondRadius'),
  };
}

/**
 * The frame round the label that a shape's outline is drawn about, where the box alone does not
 * fix it: v12's cloud bulges out of its frame, and boxes of one size hold clouds of up to three
 * frames.
 */
export interface Frame {
  readonly w: number;
  readonly h: number;
}

export interface ShapeSize {
  readonly w: number;
  readonly h: number;
  /** Shift of the label from the shape's centre. */
  readonly dy: number;
  /** Shift of the label sideways from the shape's centre; none when absent. */
  readonly dx?: number;
  /** The frame, for a shape whose box does not fix it; a diagram passes it back in {@link FramedPads}. */
  readonly frame?: Frame;
}

/** The pads a shape is drawn and its edges are ended with, and the frame its size gave. */
export interface FramedPads extends Pads {
  readonly frame?: Frame;
}

/** A shape's size about a label box `tw` × `th`. */
export type Sizer = (tw: number, th: number, p: Pads) => ShapeSize;
/**
 * Draws a `W` × `H` shape centred on the origin: `a` paints its outline, `line` its inner lines.
 */
export type Drawer = (
  w: SvgWriter,
  W: number,
  H: number,
  a: Attrs,
  line: Attrs,
  p: FramedPads
) => void;
/** Distance from the box to the outline on a side (0 top, 1 right, 2 bottom, 3 left), `t` along the side. */
export type Inset = (W: number, H: number, side: number, t: number, p: FramedPads) => number;
/** How much of a side edges may spread along (top/bottom, or left/right when sideways). */
export type Span = (W: number, H: number, sideways: boolean) => number;

/**
 * One shape. A diagram imports the shapes it draws and keeps its own table of them, so it loads
 * no shape it does not draw.
 */
export interface Shape {
  readonly size: Sizer;
  readonly draw: Drawer;
  readonly inset?: Inset;
  readonly span?: Span;
  /**
   * A straight-sided shape's outline as flat coordinates `[x0, y0, x1, y1, …]` about its centre,
   * clockwise: what `draw` writes, for a diagram that clips edges at the outline itself.
   */
  readonly points?: (W: number, H: number, p: Pads) => number[];
  /**
   * The drawn outline as closed polygons (flat coordinates about the centre, curves in short
   * pieces), for a shape that is not one polygon: where an end anywhere along a side meets it
   * ({@link outlineInset}). A shape with `points` and without this has `[points]`.
   */
  readonly outline?: (W: number, H: number, p: FramedPads) => number[][];
  /**
   * A symbol of a fixed size (a junction dot, a fork bar): drawn at its own size in whatever box
   * a layout gives it, never scaled up (D785).
   */
  readonly symbol?: true;
  readonly noLabel?: true;
  /** Draws no fill of its own, so text keeps the theme ink. */
  readonly bare?: true;
  /**
   * Its `line` paint must be a colour, not the gradient (D182, D185): the drawer fills with
   * `line.stroke` (the dots, the fork bar: v12 neo fills nothing with the gradient), or draws a
   * one-segment line, whose zero-width or zero-height box a bounding-box gradient can't paint
   * (the lin-doc and lin-rect rules, the div-rect and browser bars).
   */
  readonly plain?: true;
  /**
   * A symbol drawn as solid ink (the filled circle, the stop circle, the fork bar). A renderer
   * may give its outline and line paint the colour of the edges where the theme asks (D909).
   */
  readonly solid?: true;
}

/** A shape whose outline is a polygon. */
export type PolygonShape = Shape & Required<Pick<Shape, 'points'>>;

/** Kept clear at each end of a flat side when edges spread along it. */
export const CORNER = 12;
/** A framed rectangle's two frame lines stand this far inside its sides. */
export const FRAME = 8;
export const NONE: Attrs = { fill: 'none', stroke: 'none' };

export const flat: Span = (W, H, s) => (s ? H : W) - 2 * CORNER;
/** A box with its top and bottom corners cut in by `cut`: ends spread along its slanted sides too. */
export const flatAcross =
  (cut: (H: number) => number): Span =>
  (W, H, s) =>
    (s ? H : W - 2 * cut(H)) - 2 * CORNER;
/** Min and max coordinate along axis `u` (`0` = x, `1` = y) across `polygons`. */
function axisExtent(polygons: readonly (readonly number[])[], u: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const c of polygons)
    for (let i = u; i < c.length; i += 2) {
      lo = Math.min(lo, c[i]!);
      hi = Math.max(hi, c[i]!);
    }
  return [lo, hi];
}

/**
 * How far a polygon's outline (`points`, as {@link Shape.points}) is inside its box on `side` at
 * `t`: where a line in from the side at `t` first meets it, `t` held within the polygon. It
 * follows a slant, a notch or a point wherever along the side an end is.
 */
export const polygonInset =
  (points: (W: number, H: number, p: FramedPads) => number[]): Inset =>
  (W, H, side, t, p) => {
    const c = points(W, H, p);
    const [lo, hi] = axisExtent([c], side & 1);
    return polygonHit(c, W, H, side, Math.min(hi, Math.max(lo, t)), true);
  };
/**
 * Where a line in from `side` at `t` first meets one closed polygon `c`, as a distance from the
 * box's side; `Infinity` when the line misses it (`t` beyond its extent along the side).
 * `flatSide` includes edges running along `t` (`a === b`).
 */
function polygonHit(
  c: readonly number[],
  W: number,
  H: number,
  side: number,
  t: number,
  flatSide = false
): number {
  const u = side & 1;
  const far = side === 1 || side === 2 ? 1 : -1;
  let best = Infinity;
  for (let i = 0; i < c.length; i += 2) {
    const j = (i + 2) % c.length;
    const a = c[i + u]!;
    const b = c[j + u]!;
    if ((a - t) * (b - t) > 0 || (a === b && !flatSide)) continue;
    const av = c[i + (u ^ 1)]!;
    const bv = c[j + (u ^ 1)]!;
    const v = a === b ? far * Math.max(far * av, far * bv) : av + ((t - a) / (b - a)) * (bv - av);
    best = Math.min(best, (u ? W : H) / 2 - far * v);
  }
  return best;
}

/**
 * How far the drawn outline (`polygons`, as {@link Shape.outline}) is inside its box on `side` at
 * `t`, for an end anywhere along the side: the nearest polygon the line in from the side meets.
 * Where it meets none (beyond the outline's ends along the side), the nearest point of the
 * outline's extent is taken, as {@link polygonInset} holds `t` within the polygon.
 */
export function outlineInset(
  polygons: readonly (readonly number[])[],
  W: number,
  H: number,
  side: number,
  t: number
): number {
  const [lo, hi] = axisExtent(polygons, side & 1);
  // Just inside the extent, so a line along a flat end of the outline still meets its corner.
  const at = Math.min(hi - 1e-9, Math.max(lo + 1e-9, t));
  let best = Infinity;
  for (const c of polygons) best = Math.min(best, polygonHit(c, W, H, side, at));
  return best;
}

/** An ellipse about (`cx`, `cy`) as a closed polygon of `n` corners, for {@link Shape.outline}. */
export function ellipsePolygon(cx: number, cy: number, rx: number, ry: number, n = 64): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    out.push(cx + rx * Math.cos(a), cy + ry * Math.sin(a));
  }
  return out;
}

/** A rectangle with corners of radius `r`, as a closed polygon, for {@link Shape.outline}. */
export function roundedRectPolygon(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): number[] {
  const k = Math.min(r, w / 2, h / 2);
  const corners: [number, number, number][] = [
    [x + w - k, y + k, -Math.PI / 2],
    [x + w - k, y + h - k, 0],
    [x + k, y + h - k, Math.PI / 2],
    [x + k, y + k, Math.PI],
  ];
  const out: number[] = [];
  for (const [cx, cy, a0] of corners)
    for (let i = 0; i <= 8; i++) {
      const a = a0 + (i * Math.PI) / 16;
      out.push(cx + k * Math.cos(a), cy + k * Math.sin(a));
    }
  return out;
}

/** A circle as wide as the box, about its centre: the outline of the round symbols. */
export const circleOutline = (W: number): number[][] => [ellipsePolygon(0, 0, W / 2, W / 2)];

export const bulge = (t: number, half: number, depth: number): number => {
  const k = Math.min(1, Math.abs(t) / half);
  return depth * (1 - Math.sqrt(1 - k * k));
};
export const roundInset: Inset = (W, H, side, t) =>
  side & 1 ? bulge(t, H / 2, W / 2) : bulge(t, W / 2, H / 2);
export const roundSpan: Span = (W, H, s) => (s ? H : W) * 0.6;
/** A cylinder's cap radius for its width. */
export const capRy = (W: number): number => Math.min(12, Math.max(6, W / 14));
/** A horizontal cylinder's cap radius for its height. */
export const queueRx = (H: number): number => Math.min(12, H / 4);
export const capInset: Inset = (W, _H, side, t) => (side & 1 ? 0 : bulge(t, W / 2, capRy(W)));

export const fixed =
  (w: number, h: number): Sizer =>
  () => ({ w, h, dy: 0 });
export const box: Sizer = (tw, th, p) => ({
  w: Math.max(tw, 12) + 2 * p.node.x,
  h: th + 2 * p.node.y,
  dy: 0,
});
/** A box `ex` wider and `ey` taller than the label box, label shifted by `dy`. */
export const grown =
  (ex: number, ey: number, dy = 0, exH = 0): Sizer =>
  (tw, th, p) => {
    const h = th + 2 * p.node.y + ey;
    return { w: tw + 2 * p.node.x + ex + exH * h, h, dy };
  };

/**
 * A shape with its own total padding (v12's per-shape `labelPaddingX/Y`): `ex` wider and
 * `exH` × its height more for slanted sides. `each` applies the padding on each side instead.
 */
export const padded =
  (pick: (p: Pads) => PadXY, ex = 0, exH = 0, each = false): Sizer =>
  (tw, th, p) => {
    const { x, y } = pick(p);
    const k = each ? 2 : 1;
    const h = th + k * y;
    return { w: tw + k * x + ex + exH * h, h, dy: 0 };
  };

/**
 * v12 cylinder: the padding plus a cap height on top of the label (the body between the caps'
 * front edges is label + padding + ry), `extra` more for the lined cylinder's second rim. It is
 * at least `least` wide.
 */
export function cylinderSize(tw: number, th: number, pad: PadXY, extra = 0, least = 56): ShapeSize {
  const w = Math.max(tw + pad.x, least);
  const ry = capRy(w);
  return { w, h: th + pad.y + 3 * ry + extra, dy: ry / 2 + extra / 2 };
}

/** A rectangle by its top left corner and size, corners rounded by `rx`. */
export interface RectAt extends Rect {
  readonly rx?: number;
}

export function drawRect(w: SvgWriter, at: RectAt, a: Attrs): void {
  w.outline('node', 'rect', {
    x: at.x,
    y: at.y,
    width: at.width,
    height: at.height,
    rx: at.rx,
    ...a,
  });
}
export const centred = (w: SvgWriter, W: number, H: number, a: Attrs, rx?: number): void =>
  w.outline('node', 'rect', { x: -W / 2, y: -H / 2, width: W, height: H, rx, ...a });
export const poly = (w: SvgWriter, points: number[], a: Attrs): void =>
  w.outline('node', 'polygon', { points, ...a });

/**
 * Each corner of the closed polygon `points` as the three points of its rounding: where the
 * outline leaves the side before it, the corner itself, and where it joins the side after it.
 * The two are `r` from the corner along its sides, and never past a side's middle.
 */
function roundedCorners(points: readonly number[], r: number): number[][] {
  const n = points.length;
  const out: number[][] = [];
  for (let i = 0; i < n; i += 2) {
    const x = points[i]!;
    const y = points[i + 1]!;
    const corner = [x, y];
    for (const j of [(i + n - 2) % n, (i + 2) % n]) {
      const dx = points[j]! - x;
      const dy = points[j + 1]! - y;
      const len = Math.hypot(dx, dy);
      // A side of no length has no direction to round along: the corner stays where it is.
      const k = len > 0 ? Math.min(Math.max(r, 0) / len, 0.5) : 0;
      corner.push(x + dx * k, y + dy * k);
    }
    out.push([corner[2]!, corner[3]!, x, y, corner[4]!, corner[5]!]);
  }
  return out;
}

/**
 * The closed polygon `points` with every corner rounded by `r` (a theme's `diamondRadius`,
 * D909), as path data: each corner is a quadratic curve between the points `r` from it along
 * its two sides, with the corner as its control point.
 */
export function roundedPolyPath(w: SvgWriter, points: readonly number[], r: number): PathData {
  const b = w.path();
  roundedCorners(points, r).forEach(([sx, sy, cx, cy, ex, ey], i) => {
    if (i === 0) b.moveTo(sx!, sy!);
    else b.lineTo(sx!, sy!);
    b.quadTo(cx!, cy!, ex!, ey!);
  });
  return b.close().done();
}

/** The straight pieces {@link roundedPolygon} draws each rounded corner in. */
export const TIP_STEPS = 4;

/**
 * What {@link roundedPolyPath} draws as a closed polygon, each curve in `steps` straight
 * pieces: the outline edges end on ({@link Shape.outline}).
 */
export function roundedPolygon(points: readonly number[], r: number, steps = TIP_STEPS): number[] {
  const out: number[] = [];
  for (const [sx, sy, cx, cy, ex, ey] of roundedCorners(points, r))
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const [a, b, c] = [(1 - u) * (1 - u), 2 * u * (1 - u), u * u];
      out.push(a * sx! + b * cx! + c * ex!, a * sy! + b * cy! + c * ey!);
    }
  return out;
}

/**
 * A polygon as `role`, its corners rounded by `r`: the `polygon` element itself while `r` is
 * not above 0, so a theme without rounding draws what it always drew.
 */
export function drawPoly(
  w: SvgWriter,
  role: OutlineRole,
  points: number[],
  r: number | undefined,
  a: Attrs
): void {
  if (r && r > 0) w.outline(role, 'path', { d: roundedPolyPath(w, points, r), ...a });
  else w.outline(role, 'polygon', { points, ...a });
}
export const drawCircle = (
  w: SvgWriter,
  r: number,
  a: Attrs,
  role: OutlineRole = 'node',
  cx?: number,
  cy?: number
): void => w.outline(role, 'circle', { cx, cy, r, ...a });
/** A double circle's inner ring, of radius `r`. */
export const ring = (w: SvgWriter, r: number, line: Attrs): void =>
  drawCircle(w, r, { ...line, fill: 'none' }, 'divider');

/** Line segments [x0, y0, x1, y1, …] as one path's data, each pair of points a separate stroke. */
export function segments(w: SvgWriter, coords: readonly number[]): PathData {
  const b = w.path();
  for (let i = 0; i + 3 < coords.length; i += 4)
    b.moveTo(coords[i]!, coords[i + 1]!).lineTo(coords[i + 2]!, coords[i + 3]!);
  return b.done();
}
/** {@link segments} as one `divider`. */
export function lines(w: SvgWriter, coords: readonly number[], a: Attrs): void {
  w.outline('divider', 'path', { d: segments(w, coords), ...a, fill: 'none' });
}
/** A framed rectangle's two frame lines, {@link FRAME} inside each side of a `W` × `H` box. */
export function frameLines(w: SvgWriter, W: number, H: number, line: Attrs): void {
  const x = W / 2 - FRAME;
  lines(w, [-x, -H / 2, -x, H / 2, x, -H / 2, x, H / 2], line);
}

/**
 * A document's wave: its line is `depth` above the box bottom, and each half's control point
 * `control` off that line.
 */
export const WAVE = { depth: 10, control: 12 } as const;
/**
 * How far below its line a {@link wave} `2 · half` wide is at `x` from its middle. Each half is a
 * quadratic curve, which dips `WAVE.control / 2` below the line on the left half and rises as far
 * on the right: `24 u (1 - u)` off it, `u` the distance from the middle in half widths.
 */
export const waveDip = (x: number, half: number): number => {
  const u = Math.min(1, Math.abs(x) / half);
  return 2 * WAVE.control * u * (1 - u) * (x > 0 ? -1 : 1);
};
/** A lined shape's rule stands this far inside its left side. */
export const RULE = 8;

/** A rectangle whose bottom is a wave. */
export function wave(w: SvgWriter, W: number, H: number, a: Attrs): void {
  const x = W / 2;
  const base = H / 2 - WAVE.depth;
  const q = W / 4;
  const d = w
    .path()
    .moveTo(-x, -H / 2)
    .lineTo(x, -H / 2)
    .lineTo(x, base)
    .quadTo(x - q, base - WAVE.control, 0, base)
    .quadTo(-q, base + WAVE.control, -x, base)
    .close()
    .done();
  w.outline('node', 'path', { d, ...a });
}

/**
 * A cylinder's body between its caps' centres (`left`…`right` across, `top`…`bottom` down) and
 * the caps' radii. Upright, the caps are above `top` and below `bottom`, `rx` half the width; on
 * its side (the queue), they are left of `left` and right of `right`, `ry` half the height.
 */
export interface Barrel {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly rx: number;
  readonly ry: number;
}

/** An upright cylinder's outline: the body with both caps. */
export const cylinderPath = (
  w: SvgWriter,
  { left, right, top, bottom, rx, ry }: Barrel
): PathData =>
  w
    .path()
    .moveTo(left, top)
    .arcTo(rx, ry, 0, false, true, right, top)
    .lineTo(right, bottom)
    .arcTo(rx, ry, 0, false, true, left, bottom)
    .close()
    .done();

/** The front of an upright cylinder's top cap, and with `extra` a second rim that far below it. */
export function cylinderRim(
  w: SvgWriter,
  { left, right, top, rx, ry }: Barrel,
  extra = 0
): PathData {
  const b = w.path().moveTo(left, top).arcTo(rx, ry, 0, false, false, right, top);
  if (extra) b.moveTo(left, top + extra).arcTo(rx, ry, 0, false, false, right, top + extra);
  return b.done();
}

/** A cylinder on its side: the body with both caps. */
export const queuePath = (w: SvgWriter, { left, right, top, bottom, rx, ry }: Barrel): PathData =>
  w
    .path()
    .moveTo(left, top)
    .lineTo(right, top)
    .arcTo(rx, ry, 0, false, true, right, bottom)
    .lineTo(left, bottom)
    .arcTo(rx, ry, 0, false, true, left, top)
    .close()
    .done();

/** The inner side of a queue's right cap. */
export const queueRim = (w: SvgWriter, { right, top, bottom, rx, ry }: Barrel): PathData =>
  w.path().moveTo(right, top).arcTo(rx, ry, 0, false, false, right, bottom).done();

/**
 * The person figure, which flowchart's `person` shape and C4's person share: a head over a body
 * in c4model.com's proportions (#683, as v12's fix mermaid-js/mermaid#8322). The head's radius is HEAD × the body's width, held between HEAD_MIN
 * and HEAD_MAX (a body widened by a long label keeps a person-sized head), and overlaps the body
 * by OVERLAP × itself; the body is at least BODY × its width tall. The label is centred on the
 * part of the body the head does not cover, one head radius below the shape's centre.
 */
const HEAD = 0.23;
const HEAD_MIN = 16;
const HEAD_MAX = 80;
const OVERLAP = 0.27;
const BODY = 0.6;

/** The head's radius for a body `W` wide. */
export const personHead = (W: number): number => Math.min(HEAD_MAX, Math.max(HEAD_MIN, W * HEAD));

/** How far below the figure's top its body starts, for a head of radius `r`. */
export const personNeck = (r: number): number => 2 * r - r * OVERLAP;

/** The figure's height around a padded label `W` wide and `h` high, and the label's shift. */
export function personSize(W: number, h: number): { h: number; dy: number } {
  const r = personHead(W);
  const overlap = r * OVERLAP;
  const body = Math.max(overlap + h, W * BODY);
  return { h: body + 2 * r - overlap, dy: r };
}

/** The head's radius and the body's top (from the centre) of a figure `W` × `H`. */
export function personFigure(W: number, H: number): { r: number; bodyTop: number } {
  const r = personHead(W);
  return { r, bodyTop: -H / 2 + 2 * r - r * OVERLAP };
}

/**
 * The fraction of the way from `p` (about the node's centre, as a layout box's side) to the
 * centre at which the line first meets the outline `polygons` (flat coordinates about the
 * centre); 1 when it meets none (a shape that draws nothing: the end meets the centre).
 */
export function towardCentre(p: { x: number; y: number }, polygons: readonly number[][]): number {
  let best = 1;
  for (const c of polygons) {
    // Each side runs from corner `j` to the next one, `i`.
    for (let i = 0, j = c.length - 2; i < c.length; j = i, i += 2) {
      // p + s (-p) = a + u (b - a), for s and u in [0, 1].
      const ex = c[i]! - c[j]!;
      const ey = c[i + 1]! - c[j + 1]!;
      const ax = c[j]! - p.x;
      const ay = c[j + 1]! - p.y;
      const den = ey * -p.x + ex * p.y;
      if (den === 0) continue;
      const s = (ax * ey - ay * ex) / den;
      const u = (ay * p.x - ax * p.y) / den;
      if (s >= 0 && s <= 1 && u >= 0 && u <= 1) best = Math.min(best, s);
    }
  }
  return best;
}
