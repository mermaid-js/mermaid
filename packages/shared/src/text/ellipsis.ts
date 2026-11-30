/**
 * Truncates a measured line of runs from the end so the remaining text and a trailing ellipsis
 * (`…`) fit within `room` (D506, D810). Used by architecture text icons and packet field labels.
 */
import type { FontKey, Measurer, Run } from '@mermaid-js/core/text';

const ELLIPSIS = '…';

export interface TruncateLineOptions {
  /**
   * When true, return an empty line (`[[], 0]`) if not even a bare ellipsis fits in `room`;
   * when false (default), return the bare ellipsis anyway.
   */
  readonly allowEmpty?: boolean;
}

/** Longest head of `run` (whole code points, trimmed at the end) plus `…` that fits in `room`. */
function fitRunWithEllipsis(
  run: Run,
  rest: number,
  room: number,
  font: FontKey,
  measurer: Measurer
): Run {
  const chars = [...run.text];
  const textOf = (n: number): string => chars.slice(0, n).join('').trimEnd() + ELLIPSIS;
  const widthOf = (n: number): number => measurer.width(textOf(n), font, run.style);
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (rest + widthOf(mid) <= room) lo = mid;
    else hi = mid - 1;
  }
  return { ...run, text: textOf(lo), width: widthOf(lo) };
}

/**
 * Cuts `runs` from the end until the remaining runs and a trailing ellipsis (`…`) fit within
 * `room`, returning the truncated runs and their total width.
 */
export function truncateLineWithEllipsis(
  runs: readonly Run[],
  room: number,
  font: FontKey,
  measurer: Measurer,
  options: TruncateLineOptions = {}
): [Run[], number] {
  const out = [...runs];
  let width = out.reduce((s, r) => s + r.width, 0);
  while (out.length > 0) {
    const last = out.pop()!;
    const rest = width - last.width;
    const dots = measurer.width(ELLIPSIS, font, last.style);
    if (last.kind !== 'box' && rest + dots <= room) {
      const run = fitRunWithEllipsis(last, rest, room, font, measurer);
      out.push(run);
      return [out, rest + run.width];
    }
    width = rest;
  }
  const dots = measurer.width(ELLIPSIS, font, 0);
  if (options.allowEmpty && !(dots <= room)) return [[], 0];
  return [[{ text: ELLIPSIS, style: 0, width: dots }], dots];
}
