/**
 * Step-by-step flow animation (v12.3.0, D947): travelling dot, active highlight, and optional
 * `flowchart.stepNumbers` badges placed purely from layout geometry (no DOM measurement).
 */
import type { LayoutModel } from '@mermaid-js/core/layout';
import {
  checkColor,
  translate,
  type OutlinePaint,
  type PathData,
  type SvgWriter,
} from '@mermaid-js/core/svg';
import { sampleArc } from '@mermaid-js/core/svg/arc';
import { contrastRatio, parseColor, type Theme } from '@mermaid-js/core/theme';
import type { Bounds } from '@mermaid-js/shared/svg/document';
import type { EdgePath } from '@mermaid-js/shared/svg/route';
import type { FlowModel } from '../parser/index.ts';
import type { EdgeView, Prepared } from './prepare.ts';

const STEP_DURATION_DEFAULT = 1;
const STEP_HIGHLIGHT_WIDTH = 4;
const STEP_HIGHLIGHT_OPACITY = 0.6;
const STEP_DOT_RADIUS = 4;
const STEP_BADGE_RADIUS = 9;
const STEP_BADGE_FONT_SIZE = 11;
const STEP_BADGE_GAP = 2;
const STEP_BADGE_OFFSET = 14;
const STEP_ARROWHEAD_LENGTH = 12;
const STEP_ARROWHEAD_HALF_WIDTH = 6;
const STEP_TANGENT_STEP = 0.01;
const MIN_TEXT_CONTRAST = 4.5;
const CURVE_SAMPLES = 8;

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

/** One placed step badge ready to draw above nodes. */
export interface StepBadge {
  readonly step: number;
  readonly x: number;
  readonly y: number;
  readonly fill: OutlinePaint;
  readonly textColor: OutlinePaint;
}

/** Highest positive integer `step` across all raw model edges (preserving gaps), or 0. */
export function stepCountOf(model: FlowModel): number {
  let max = 0;
  for (const e of model.edges) {
    if (typeof e.step === 'number' && Number.isInteger(e.step) && e.step > max) max = e.step;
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
  const dur = n * stepDuration;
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

interface PathSegment {
  readonly cmd: string;
  readonly coords: readonly number[];
}

function parseSegments(d: PathData): PathSegment[] {
  const out: PathSegment[] = [];
  for (const raw of d.match(RE_SEG) ?? []) {
    const coords = (raw.slice(1).match(RE_NUM) ?? []).map(Number);
    out.push({ cmd: raw[0]!, coords });
  }
  return out;
}

/** Translates `d` so it starts at `(0, 0)`, letting `<circle cx={x0} cy={y0}>` sit inside viewBox. */
function relativePath(w: SvgWriter, d: PathData): { x0: number; y0: number; path: PathData } {
  const segments = parseSegments(d);
  const first = segments[0];
  const x0 = first && first.coords.length >= 2 ? first.coords[0]! : 0;
  const y0 = first && first.coords.length >= 2 ? first.coords[1]! : 0;
  const p = w.path();
  for (const { cmd, coords: n } of segments) {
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

/** Writes the highlight stroke and travelling dot for a step edge inside its `<g>`. */
export function drawStepMarks(
  w: SvgWriter,
  step: number,
  count: number,
  stepDuration: number,
  d: PathData,
  color: OutlinePaint
): void {
  const rel = relativePath(w, d);
  const timing = stepTiming(step, count, stepDuration);
  const highlightAttrs = {
    class: 'edge-step-highlight',
    'aria-hidden': 'true' as const,
    d,
    fill: 'none' as const,
    stroke: color,
    'stroke-width': STEP_HIGHLIGHT_WIDTH,
    'stroke-linecap': 'round' as const,
    'stroke-opacity': STEP_HIGHLIGHT_OPACITY,
    opacity: timing.opacity ? 0 : undefined,
    'pointer-events': 'none' as const,
    'data-step': step,
  };
  if (timing.opacity) {
    w.open('path', highlightAttrs);
    w.leaf('animate', {
      attributeName: 'opacity',
      values: timing.opacity.values,
      keyTimes: timing.opacity.keyTimes,
      calcMode: 'discrete',
      dur: timing.dur,
      repeatCount: 'indefinite',
    });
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
    opacity: timing.opacity ? 0 : undefined,
    'data-step': step,
  });
  w.leaf('animateMotion', {
    path: rel.path,
    ...(timing.motion
      ? {
          keyPoints: timing.motion.keyPoints,
          keyTimes: timing.motion.keyTimes,
          calcMode: 'linear' as const,
        }
      : {}),
    dur: timing.dur,
    repeatCount: 'indefinite',
  });
  if (timing.opacity) {
    w.leaf('animate', {
      attributeName: 'opacity',
      values: timing.opacity.values,
      keyTimes: timing.opacity.keyTimes,
      calcMode: 'discrete',
      dur: timing.dur,
      repeatCount: 'indefinite',
    });
  }
  w.close();
}

function sampleCubic(out: Pt[], p0: Pt, n: readonly number[]): Pt {
  const [x1, y1, x2, y2, x3, y3] = n as [number, number, number, number, number, number];
  for (let i = 1; i <= CURVE_SAMPLES; i++) {
    const t = i / CURVE_SAMPLES;
    const u = 1 - t;
    out.push({
      x: u * u * u * p0.x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
      y: u * u * u * p0.y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
    });
  }
  return { x: x3, y: y3 };
}

function sampleQuad(out: Pt[], p0: Pt, n: readonly number[]): Pt {
  const [x1, y1, x2, y2] = n as [number, number, number, number];
  for (let i = 1; i <= CURVE_SAMPLES; i++) {
    const t = i / CURVE_SAMPLES;
    const u = 1 - t;
    out.push({
      x: u * u * p0.x + 2 * u * t * x1 + t * t * x2,
      y: u * u * p0.y + 2 * u * t * y1 + t * t * y2,
    });
  }
  return { x: x2, y: y2 };
}

function flattenPath(d: PathData): Pt[] {
  const out: Pt[] = [];
  let cur: Pt = { x: 0, y: 0 };
  for (const { cmd, coords: n } of parseSegments(d)) {
    if (cmd === 'M' || cmd === 'L') {
      cur = { x: n[0]!, y: n[1]! };
      out.push(cur);
    } else if (cmd === 'C') {
      cur = sampleCubic(out, cur, n);
    } else if (cmd === 'Q') {
      cur = sampleQuad(out, cur, n);
    } else if (cmd === 'A') {
      const to = { x: n[5]!, y: n[6]! };
      const pts = sampleArc(
        cur,
        {
          rx: n[0]!,
          ry: n[1]!,
          rotation: n[2]!,
          large: n[3]! !== 0,
          sweep: n[4]! !== 0,
          x: n[5]!,
          y: n[6]!,
        },
        CURVE_SAMPLES
      );
      for (const pt of pts) out.push(pt);
      cur = to;
    }
  }
  return out;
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

function roomAround(point: Pt, obstacles: readonly Obstacle[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const o of obstacles) {
    const dx = Math.max(Math.abs(point.x - o.x) - o.halfWidth, 0);
    const dy = Math.max(Math.abs(point.y - o.y) - o.halfHeight, 0);
    const dist = Math.hypot(dx, dy) - STEP_BADGE_RADIUS;
    if (dist < best) best = dist;
  }
  return best;
}

function besidePath(pts: readonly Pt[], fraction: number): Pt[] {
  const pt = pointAlong(pts, fraction);
  const before = pointAlong(pts, Math.max(fraction - STEP_TANGENT_STEP, 0));
  const after = pointAlong(pts, Math.min(fraction + STEP_TANGENT_STEP, 1));
  if (!pt || !before || !after) return [];
  const len = Math.hypot(after.x - before.x, after.y - before.y);
  if (len === 0) return [];
  const nx = -(after.y - before.y) / len;
  const ny = (after.x - before.x) / len;
  return [
    { x: pt.x + nx * STEP_BADGE_OFFSET, y: pt.y + ny * STEP_BADGE_OFFSET },
    { x: pt.x - nx * STEP_BADGE_OFFSET, y: pt.y - ny * STEP_BADGE_OFFSET },
  ];
}

function chooseBadgePosition(pts: readonly Pt[], obstacles: readonly Obstacle[]): Pt | undefined {
  const candidates: (Pt | undefined)[] = [
    ...STEP_BADGE_FRACTIONS.map((f) => pointAlong(pts, f)),
    ...STEP_BADGE_FRACTIONS.flatMap((f) => besidePath(pts, f)),
  ];
  let best: Pt | undefined;
  let bestRoom = Number.NEGATIVE_INFINITY;
  for (const pt of candidates) {
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    const room = roomAround(pt, obstacles);
    if (room >= STEP_BADGE_GAP) return pt;
    if (room > bestRoom) {
      best = pt;
      bestRoom = room;
    }
  }
  return best;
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
  paths: ReadonlyMap<string, EdgePath>,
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
    const p = paths.get(e.id);
    if (!p) continue;
    if (e.start !== 'none') out.push(headObstacle(p.sx, p.sy, p.sdx, p.sdy));
    if (e.end !== 'none') out.push(headObstacle(p.ex, p.ey, p.edx, p.edy));
  }
  return out;
}

function pickBadgeTextColor(fillCss: string, usesThemeLine: boolean, theme: Theme): OutlinePaint {
  const bg = parseColor(fillCss);
  const bgVal = theme.value('background');
  const candidates = [bgVal, theme.value('primaryTextColor'), '#ffffff', '#000000'];
  let bestColor = '#ffffff';
  let bestRatio = -1;
  if (bg) {
    for (const c of candidates) {
      const parsed = parseColor(c);
      if (!parsed) continue;
      const ratio = contrastRatio(bg, parsed);
      if (ratio >= MIN_TEXT_CONTRAST) {
        bestColor = c;
        break;
      }
      if (ratio > bestRatio) {
        bestRatio = ratio;
        bestColor = c;
      }
    }
  }
  if (usesThemeLine && bestColor === bgVal) return theme.color('background');
  return checkColor(bestColor) ?? checkColor('#ffffff')!;
}

/** Computes badge positions and colours for every drawn step edge when `stepNumbers` is enabled. */
export function placeStepBadges(
  layout: LayoutModel,
  flow: Prepared,
  paths: ReadonlyMap<string, EdgePath>,
  defaultLine: OutlinePaint,
  theme: Theme,
  labelPatch: { readonly x: number; readonly y: number }
): StepBadge[] {
  const obstacles = collectObstacles(layout, flow, paths, labelPatch);
  const badges: StepBadge[] = [];
  const defaultLineCss = theme.value('lineColor');
  for (const e of flow.edges) {
    const step = e.edge.step;
    if (step === undefined || step <= 0) continue;
    const p = paths.get(e.id);
    if (!p) continue;
    const pos = chooseBadgePosition(flattenPath(p.d), obstacles);
    if (!pos) continue;
    const ownStroke = e.style.shape.stroke;
    const fill: OutlinePaint = ownStroke ?? defaultLine;
    const usesThemeLine = ownStroke === undefined;
    const fillCss = typeof ownStroke === 'string' ? ownStroke : defaultLineCss;
    badges.push({
      step,
      x: pos.x,
      y: pos.y,
      fill,
      textColor: pickBadgeTextColor(fillCss, usesThemeLine, theme),
    });
    obstacles.push({
      x: pos.x,
      y: pos.y,
      halfWidth: STEP_BADGE_RADIUS,
      halfHeight: STEP_BADGE_RADIUS,
    });
  }
  return badges;
}

/** Expands `viewBox` if any badge circle extends past its bounds. */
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
    if (b.x - STEP_BADGE_RADIUS < x0) x0 = Math.floor(b.x - STEP_BADGE_RADIUS);
    if (b.y - STEP_BADGE_RADIUS < y0) y0 = Math.floor(b.y - STEP_BADGE_RADIUS);
    if (b.x + STEP_BADGE_RADIUS > x1) x1 = Math.ceil(b.x + STEP_BADGE_RADIUS);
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
    w.leaf('circle', { r: STEP_BADGE_RADIUS, fill: b.fill });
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
  return typeof s === 'number' && Number.isInteger(s) && s > 0;
}
