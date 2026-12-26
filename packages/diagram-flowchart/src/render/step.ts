/**
 * Step-by-step flow animation (v12.3.0, D948): travelling dot, active highlight, and optional
 * `flowchart.stepNumbers` badges placed purely from layout geometry (no DOM measurement).
 */
import type { LayoutModel, RoutePoint } from '@mermaid-js/core/layout';
import { translate, type OutlinePaint, type PathData, type SvgWriter } from '@mermaid-js/core/svg';
import type { FontKey, Measurer } from '@mermaid-js/core/text';
import type { Theme } from '@mermaid-js/core/theme';
import type { Bounds } from '@mermaid-js/shared/svg/document';
import type { EdgePath } from '@mermaid-js/shared/svg/route';
import type { FlowModel } from '../parser/index.ts';
import type { EdgeView, Prepared } from './prepare.ts';

const STEP_DURATION_DEFAULT = 1;
const STEP_HIGHLIGHT_WIDTH = 4;
const STEP_HIGHLIGHT_OPACITY = 0.6;
const STEP_DOT_RADIUS = 4;
const STEP_BADGE_RADIUS = 9;
export const STEP_BADGE_FONT_SIZE = 11;
const STEP_BADGE_TEXT_PAD = 2.5;
const STEP_BADGE_PILL_PAD = 4;
const STEP_BADGE_GAP = 2;
const STEP_BADGE_OFFSETS = [14, 24, 34, 44] as const;
const STEP_ARROWHEAD_LENGTH = 12;
const STEP_ARROWHEAD_HALF_WIDTH = 6;
const STEP_TANGENT_STEP = 0.01;

const STEP_BADGE_FRACTIONS = [0.25, 0.35, 0.15, 0.65, 0.75, 0.5, 0.85, 0.1, 0.9] as const;
// cspell:disable-next-line
const RE_SEG = /[MLCQAZ][^MLCQAZ]*/g;
const RE_NUM = /-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g;

interface Pt {
  readonly x: number;
  readonly y: number;
}

interface Obstacle {
  readonly x: number;
  readonly y: number;
  readonly halfWidth: number;
  readonly halfHeight: number;
}

/** A precomputed edge route with its inset polyline points (for badge placement). */
export interface StepEdgeGeometry {
  readonly path: EdgePath;
  readonly points: readonly RoutePoint[];
}

/** One placed step badge ready to draw above nodes. */
export interface StepBadge {
  readonly step: number;
  readonly x: number;
  readonly y: number;
  readonly halfWidth: number;
  readonly fill: OutlinePaint;
  readonly textColor: OutlinePaint;
}

/** Highest positive safe-integer `step` across all raw model edges (preserving gaps), or 0. */
export function stepCountOf(model: FlowModel): number {
  let max = 0;
  for (const e of model.edges) {
    if (typeof e.step === 'number' && Number.isSafeInteger(e.step) && e.step > max) max = e.step;
  }
  return max;
}

/** Configured seconds per step, falling back to 1 s when unset or non-positive. */
export function stepDurationOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : STEP_DURATION_DEFAULT;
}

interface StepTiming {
  readonly dur: number;
  readonly motion?: { readonly keyPoints: readonly number[]; readonly keyTimes: readonly number[] };
  readonly opacity?: { readonly values: readonly number[]; readonly keyTimes: readonly number[] };
}

function stepTiming(step: number, count: number, stepDuration: number): StepTiming {
  const n = Math.max(count, step);
  const rawDur = n * stepDuration;
  const dur = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : n;
  if (n === 1) return { dur };
  const t0 = (step - 1) / n;
  const t1 = step / n;
  if (step === 1) {
    return {
      dur,
      motion: { keyPoints: [0, 1, 1], keyTimes: [0, t1, 1] },
      opacity: { values: [1, 0], keyTimes: [0, t1] },
    };
  }
  if (step === n) {
    return {
      dur,
      motion: { keyPoints: [0, 0, 1], keyTimes: [0, t0, 1] },
      opacity: { values: [0, 1], keyTimes: [0, t0] },
    };
  }
  return {
    dur,
    motion: { keyPoints: [0, 0, 1, 1], keyTimes: [0, t0, t1, 1] },
    opacity: { values: [0, 1, 0], keyTimes: [0, t0, t1] },
  };
}

/** Translates `d` so it starts at `(0, 0)`, letting `<circle cx={x0} cy={y0}>` sit inside viewBox. */
function relativePath(w: SvgWriter, d: PathData): { x0: number; y0: number; path: PathData } {
  const raw = d.match(RE_SEG) ?? [];
  let x0 = 0;
  let y0 = 0;
  const p = w.path();
  for (let i = 0; i < raw.length; i++) {
    const seg = raw[i]!;
    const cmd = seg[0]!;
    const n = (seg.slice(1).match(RE_NUM) ?? []).map(Number);
    if (i === 0 && n.length >= 2) {
      x0 = n[0]!;
      y0 = n[1]!;
    }
    if (cmd === 'M') p.moveTo(n[0]! - x0, n[1]! - y0);
    else if (cmd === 'L') p.lineTo(n[0]! - x0, n[1]! - y0);
    else if (cmd === 'C')
      p.curveTo(n[0]! - x0, n[1]! - y0, n[2]! - x0, n[3]! - y0, n[4]! - x0, n[5]! - y0);
    else if (cmd === 'Q') p.quadTo(n[0]! - x0, n[1]! - y0, n[2]! - x0, n[3]! - y0);
    else if (cmd === 'A')
      p.arcTo(n[0]!, n[1]!, n[2]!, n[3]! !== 0, n[4]! !== 0, n[5]! - x0, n[6]! - y0);
    else if (cmd === 'Z') p.close();
  }
  return { x0, y0, path: p.done() };
}

/** Arguments for drawing one step edge's highlight stroke and travelling dot. */
export interface StepMarksOptions {
  readonly step: number;
  readonly count: number;
  readonly stepDuration: number;
  readonly d: PathData;
  readonly color: OutlinePaint;
  readonly scope: string;
  readonly opacity?: unknown;
  readonly strokeOpacity?: unknown;
}

function parseOpacity(value: unknown): number | undefined {
  if (typeof value === 'number')
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : undefined;
  if (typeof value !== 'string') return undefined;
  const s = value.trim();
  const n = s.endsWith('%') ? Number(s.slice(0, -1)) / 100 : Number(s);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : undefined;
}

/** Writes the highlight stroke and travelling dot for a step edge inside its `<g>`. */
export function drawStepMarks(
  w: SvgWriter,
  { step, count, stepDuration, d, color, scope, opacity, strokeOpacity }: StepMarksOptions
): void {
  const rel = relativePath(w, d);
  const timing = stepTiming(step, count, stepDuration);
  const op = parseOpacity(opacity);
  const sop = parseOpacity(strokeOpacity);
  const groupOpacity = op === undefined && sop === undefined ? undefined : (op ?? 1) * (sop ?? 1);
  if (groupOpacity !== undefined) w.open('g', { opacity: groupOpacity });
  const opAnim = timing.opacity
    ? {
        attributeName: 'opacity' as const,
        values: timing.opacity.values,
        keyTimes: timing.opacity.keyTimes,
        calcMode: 'discrete' as const,
        dur: timing.dur,
        repeatCount: 'indefinite' as const,
      }
    : undefined;
  const highlightAttrs = {
    class: 'edge-step-highlight',
    'aria-hidden': 'true' as const,
    d,
    fill: 'none' as const,
    stroke: color,
    'stroke-width': STEP_HIGHLIGHT_WIDTH,
    'stroke-linecap': 'round' as const,
    'stroke-opacity': STEP_HIGHLIGHT_OPACITY,
    opacity: opAnim ? 0 : undefined,
    'pointer-events': 'none' as const,
    'data-step': step,
    'data-p': scope,
  };
  if (opAnim) {
    w.open('path', highlightAttrs);
    w.leaf('animate', opAnim);
    w.close();
  } else {
    w.leaf('path', highlightAttrs);
  }
  w.open('circle', {
    class: 'edge-step-dot',
    'aria-hidden': 'true',
    cx: rel.x0,
    cy: rel.y0,
    r: STEP_DOT_RADIUS,
    fill: color,
    stroke: 'none',
    opacity: opAnim ? 0 : undefined,
    'data-step': step,
    'data-p': scope,
  });
  w.leaf('animateMotion', {
    path: rel.path,
    ...(timing.motion ? { ...timing.motion, calcMode: 'linear' as const } : {}),
    dur: timing.dur,
    repeatCount: 'indefinite',
  });
  if (opAnim) w.leaf('animate', opAnim);
  w.close();
  if (groupOpacity !== undefined) w.close();
}

function pointAlong(pts: readonly Pt[], fraction: number): Pt | undefined {
  if (pts.length === 0) return undefined;
  if (pts.length === 1) return pts[0];
  const lens: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const len = Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
    lens.push(len);
    total += len;
  }
  let rem = total * fraction;
  for (let i = 0; i < lens.length; i++) {
    const len = lens[i]!;
    if (rem <= len && len > 0) {
      const ratio = rem / len;
      const a = pts[i]!;
      const b = pts[i + 1]!;
      return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
    }
    rem -= len;
  }
  return pts[pts.length - 1];
}

function roomAround(point: Pt, halfWidth: number, obstacles: readonly Obstacle[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const o of obstacles) {
    const dx = Math.abs(point.x - o.x) - o.halfWidth - halfWidth;
    const dy = Math.abs(point.y - o.y) - o.halfHeight - STEP_BADGE_RADIUS;
    const dist = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
    if (dist < best) best = dist;
  }
  return best;
}

function besidePath(pts: readonly Pt[], fraction: number, offset: number): Pt[] {
  const pt = pointAlong(pts, fraction);
  const before = pointAlong(pts, Math.max(fraction - STEP_TANGENT_STEP, 0));
  const after = pointAlong(pts, Math.min(fraction + STEP_TANGENT_STEP, 1));
  if (!pt || !before || !after) return [];
  const len = Math.hypot(after.x - before.x, after.y - before.y);
  if (len === 0) return [];
  const nx = -(after.y - before.y) / len;
  const ny = (after.x - before.x) / len;
  return [
    { x: pt.x + nx * offset, y: pt.y + ny * offset },
    { x: pt.x - nx * offset, y: pt.y - ny * offset },
  ];
}

function chooseBadgePosition(
  pts: readonly Pt[],
  halfWidth: number,
  obstacles: readonly Obstacle[]
): Pt | undefined {
  const candidates: (Pt | undefined)[] = [
    ...STEP_BADGE_FRACTIONS.map((f) => pointAlong(pts, f)),
    ...STEP_BADGE_OFFSETS.flatMap((off) =>
      STEP_BADGE_FRACTIONS.flatMap((f) => besidePath(pts, f, off))
    ),
  ];
  let best: Pt | undefined;
  let bestRoom = Number.NEGATIVE_INFINITY;
  for (const pt of candidates) {
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    const room = roomAround(pt, halfWidth, obstacles);
    if (room >= STEP_BADGE_GAP) return pt;
    if (room > bestRoom) {
      best = pt;
      bestRoom = room;
    }
  }
  return bestRoom >= 0 ? best : undefined;
}

function headObstacle(tipX: number, tipY: number, dirX: number, dirY: number): Obstacle {
  const half = STEP_ARROWHEAD_LENGTH / 2;
  return {
    x: tipX - dirX * half,
    y: tipY - dirY * half,
    halfWidth: Math.abs(dirX) * half + Math.abs(dirY) * STEP_ARROWHEAD_HALF_WIDTH,
    halfHeight: Math.abs(dirY) * half + Math.abs(dirX) * STEP_ARROWHEAD_HALF_WIDTH,
  };
}

function collectObstacles(
  layout: LayoutModel,
  flow: Prepared,
  routes: ReadonlyMap<string, StepEdgeGeometry>,
  labelPatch: { readonly x: number; readonly y: number }
): Obstacle[] {
  const out: Obstacle[] = [];
  for (const view of flow.nodes) {
    const box = layout.nodes.get(view.id);
    if (box) out.push({ x: box.x, y: box.y, halfWidth: box.width / 2, halfHeight: box.height / 2 });
  }
  for (const e of flow.edges) {
    const at = layout.edges.get(e.id)?.label;
    if (at && e.label.width > 0) {
      out.push({
        x: at.x,
        y: at.y,
        halfWidth: (e.label.width + labelPatch.x) / 2,
        halfHeight: (e.label.height + labelPatch.y) / 2,
      });
    }
    const p = routes.get(e.id)?.path;
    if (!p) continue;
    if (e.start !== 'none') out.push(headObstacle(p.sx, p.sy, p.sdx, p.sdy));
    if (e.end !== 'none') out.push(headObstacle(p.ex, p.ey, p.edx, p.edy));
  }
  return out;
}

/** Pre-layout measurement of a step badge's half-width so rendering never measures text (R-ARCH-3). */
export function measureStepBadgeHalfWidth(
  step: number | undefined,
  font: FontKey | undefined,
  measurer: Measurer
): number | undefined {
  if (!font || typeof step !== 'number' || !Number.isSafeInteger(step) || step <= 0)
    return undefined;
  const textWidth = measurer.width(String(step), font, 0);
  return textWidth + 2 * STEP_BADGE_TEXT_PAD <= STEP_BADGE_RADIUS * 2
    ? STEP_BADGE_RADIUS
    : Math.ceil(textWidth / 2 + STEP_BADGE_PILL_PAD);
}

/** Computes badge positions and colours for every drawn step edge when `stepNumbers` is enabled. */
export function placeStepBadges(
  layout: LayoutModel,
  flow: Prepared,
  routes: ReadonlyMap<string, StepEdgeGeometry>,
  defaultLine: OutlinePaint,
  theme: Theme,
  labelPatch: { readonly x: number; readonly y: number }
): StepBadge[] {
  const obstacles = collectObstacles(layout, flow, routes, labelPatch);
  const badges: StepBadge[] = [];
  for (const e of flow.edges) {
    const step = e.edge.step;
    if (step === undefined || step <= 0) continue;
    const geom = routes.get(e.id);
    if (!geom) continue;
    const halfWidth = e.stepBadgeHalfWidth ?? STEP_BADGE_RADIUS;
    const pos = chooseBadgePosition(geom.points, halfWidth, obstacles);
    if (!pos) continue;
    const ownStroke = e.style.shape.stroke;
    const fill: OutlinePaint = ownStroke ?? defaultLine;
    const textColor: OutlinePaint =
      ownStroke === undefined
        ? theme.color('background')
        : (theme.ink(String(ownStroke)) ?? theme.color('nodeTextColor'));
    badges.push({ step, x: pos.x, y: pos.y, halfWidth, fill, textColor });
    obstacles.push({
      x: pos.x,
      y: pos.y,
      halfWidth,
      halfHeight: STEP_BADGE_RADIUS,
    });
  }
  return badges;
}

/** Expands `viewBox` if any badge extends past its bounds. */
export function expandViewBoxForBadges(
  viewBox: Bounds | readonly [number, number, number, number],
  badges: readonly StepBadge[]
): Bounds | readonly [number, number, number, number] {
  if (badges.length === 0) return viewBox;
  const up = (n: number): number => Math.max(1, Math.ceil(n));
  const [vx, vy, vw, vh] =
    'width' in viewBox
      ? ([viewBox.x ?? 0, viewBox.y ?? 0, up(viewBox.width), up(viewBox.height)] as const)
      : viewBox;
  let x0 = vx;
  let y0 = vy;
  let x1 = x0 + vw;
  let y1 = y0 + vh;
  for (const b of badges) {
    if (b.x - b.halfWidth < x0) x0 = Math.floor(b.x - b.halfWidth);
    if (b.y - STEP_BADGE_RADIUS < y0) y0 = Math.floor(b.y - STEP_BADGE_RADIUS);
    if (b.x + b.halfWidth > x1) x1 = Math.ceil(b.x + b.halfWidth);
    if (b.y + STEP_BADGE_RADIUS > y1) y1 = Math.ceil(b.y + STEP_BADGE_RADIUS);
  }
  return [x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)] as const;
}

/** Writes the top-level `<g class="edge-step-badges">` layer above nodes. */
export function drawStepBadges(w: SvgWriter, badges: readonly StepBadge[]): void {
  if (badges.length === 0) return;
  w.open('g', { class: 'edge-step-badges' });
  for (const b of badges) {
    w.open('g', {
      class: 'edge-step-badge',
      transform: translate(b.x, b.y),
      'pointer-events': 'none',
      'data-step': b.step,
    });
    if (b.halfWidth <= STEP_BADGE_RADIUS) {
      w.leaf('circle', { r: STEP_BADGE_RADIUS, fill: b.fill });
    } else {
      w.leaf('rect', {
        x: -b.halfWidth,
        y: -STEP_BADGE_RADIUS,
        width: b.halfWidth * 2,
        height: STEP_BADGE_RADIUS * 2,
        rx: STEP_BADGE_RADIUS,
        fill: b.fill,
      });
    }
    w.open('text', {
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      'font-size': STEP_BADGE_FONT_SIZE,
      fill: b.textColor,
    });
    w.text(String(b.step));
    w.close();
    w.close();
  }
  w.close();
}

/** Helper to check whether an edge view should draw step marks. */
export function hasEdgeStep(
  e: EdgeView
): e is EdgeView & { readonly edge: { readonly step: number } } {
  const s = e.edge.step;
  return typeof s === 'number' && Number.isSafeInteger(s) && s > 0;
}
