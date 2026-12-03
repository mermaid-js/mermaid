import type { AxisBreak } from '../../interfaces.js';

export const AXIS_BREAK_GAP = 24;
export const BAND_BREAK_EXTRA_STEPS = 1;

export interface AxisBreakMark {
  center: number;
  size: number;
}

export function normalizeLinearBreaks(min: number, max: number, breaks: AxisBreak[]): AxisBreak[] {
  if (breaks.length === 0) {
    return [];
  }
  if (!(min < max)) {
    throw new Error(`Invalid axis break: the axis range ${min} --> ${max} must increase`);
  }
  let previousEnd = min;
  for (const { from, to } of breaks) {
    if (!Number.isFinite(from) || !Number.isFinite(to)) {
      throw new Error(`Invalid axis break ${from} --> ${to}: both values must be numbers`);
    }
    if (from >= to) {
      throw new Error(
        `Invalid axis break ${from} --> ${to}: it must start before it ends, so the ranges on either side of // must be in ascending order`
      );
    }
    if (from <= previousEnd) {
      throw new Error(
        `Invalid axis break ${from} --> ${to}: breaks must be inside the axis range ${min} --> ${max}, in ascending order and must not overlap`
      );
    }
    if (to >= max) {
      throw new Error(
        `Invalid axis break ${from} --> ${to}: it must end before the axis maximum ${max}`
      );
    }
    previousEnd = to;
  }
  return breaks.map(({ from, to }) => ({ from, to }));
}

export function splitAtBreaks(
  start: number,
  end: number,
  marks: AxisBreakMark[]
): [number, number][] {
  const direction = end >= start ? 1 : -1;
  const sorted = [...marks].sort((a, b) => direction * (a.center - b.center));
  const segments: [number, number][] = [];
  let cursor = start;
  for (const { center, size } of sorted) {
    segments.push([cursor, center - (direction * size) / 2]);
    cursor = center + (direction * size) / 2;
  }
  segments.push([cursor, end]);
  return segments;
}

export function spreadAcrossVisibleRange(
  min: number,
  max: number,
  breaks: AxisBreak[],
  count: number
): number[] {
  if (count <= 1) {
    return count === 1 ? [min] : [];
  }
  const segments: [number, number][] = [];
  let start = min;
  for (const { from, to } of breaks) {
    segments.push([start, from]);
    start = to;
  }
  segments.push([start, max]);
  const visible = segments.reduce((sum, [a, b]) => sum + (b - a), 0);
  const step = visible / (count - 1);
  return Array.from({ length: count }, (_, index) => {
    if (index === count - 1) {
      return max;
    }
    let remaining = index * step;
    for (const [a, b] of segments) {
      if (remaining <= b - a) {
        return a + remaining;
      }
      remaining -= b - a;
    }
    return max;
  });
}
