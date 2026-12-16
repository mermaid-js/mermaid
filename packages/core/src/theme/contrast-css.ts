import { formatColor, type Rgba } from './color.ts';

const dec = (n: number): string => String(+n.toFixed(6));

/** One luminance piece `[hi, color, lum]` in a sorted `[0, 1]` partition of `L(bg)`. */
export type ContrastPiece = [hi: number, color: Rgba, lum: number];

/**
 * A `contrast()` rule as a piecewise-constant function of `L(bg) ∈ [0, 1]`. Carried on `Resolved`
 * so an enclosing `contrast()` on the same `bg` composes the inner choice live in CSS (#1360).
 */
export interface ContrastPlan {
  readonly bg: string;
  readonly pieces: readonly ContrastPiece[];
}

function combine(as: readonly ContrastPiece[], bs: readonly ContrastPiece[]): ContrastPiece[] {
  const out: ContrastPiece[] = [];
  const push = (lo: number, hi: number, p: ContrastPiece) => {
    if (hi - lo <= 1e-12) return;
    const prev = out.at(-1);
    if (prev?.[1].every((v, k) => v === p[1][k])) prev[0] = hi;
    else out.push([hi, p[1], p[2]]);
  };
  for (let i = 0, j = 0, lo = 0; i < as.length && j < bs.length; ) {
    const x = as[i]!;
    const y = bs[j]!;
    const hi = Math.min(x[0], y[0]);
    const la = x[2];
    const lb = y[2];
    if (la === lb) {
      push(lo, hi, x);
    } else {
      const ka = la + 0.05;
      const mid = Math.sqrt(ka * (lb + 0.05)) - 0.05;
      const b1 = Math.max(lo, Math.min(hi, Math.max(ka / 4.5 - 0.05, la > lb ? mid : -1)));
      const b2 = Math.max(lo, Math.min(hi, Math.min(4.5 * ka - 0.05, la < lb ? mid : 2)));
      push(lo, b1, x);
      push(b1, b2, y);
      push(b2, hi, x);
    }
    lo = hi;
    if (x[0] <= hi) i++;
    if (y[0] <= hi) j++;
  }
  return out;
}

function emit(bg: string, out: readonly ContrastPiece[]): string {
  // Up to 4 pieces (3 thresholds) fit in the 3 srgb-linear channels (`/ 1` stops a translucent
  // `bg` from leaking alpha onto opaque ink); 0 and 1 are fixed points of the sRGB transfer.
  const n = Math.min(out.length - 1, 3);
  if (!n) return formatColor(out[0]![1]);
  const steps = [0, 1, 2]
    .map((i) =>
      i < n ? `clamp(0,((0.2126*r + 0.7152*g + 0.0722*b) - ${dec(out[i]![0])})*1e9,1)` : '0'
    )
    .join(' ');
  const ch = (k: number) => {
    const div = k < 3 ? 255 : 1;
    let s = dec(out[0]![1][k]! / div);
    for (let i = 0; i < n; i++) {
      const d = (out[i + 1]![1][k]! - out[i]![1][k]!) / div;
      if (d) s += ` + ${dec(d)}*${'rgb'[i]}`;
    }
    return s.includes(' ') ? `calc(${s})` : s;
  };
  const alpha = out.every((p) => p[1][3] >= 1) ? '' : ` / ${ch(3)}`;
  return `color(from color(from ${bg} srgb-linear ${steps} / 1) srgb ${ch(0)} ${ch(1)} ${ch(2)}${alpha})`;
}

/**
 * `contrast(bg, a, b)` as live CSS (R-THEME-4, #1360): composes any inner `contrast()` on the
 * same `bg` into one luminance partition so nested rules stay live under `cssVariables`.
 */
export function contrastCss(
  bg: string,
  a: ContrastPiece,
  b: ContrastPiece,
  pa?: ContrastPlan,
  pb?: ContrastPlan
): { css: string; plan: ContrastPlan } {
  const pieces = combine(pa?.bg === bg ? pa.pieces : [a], pb?.bg === bg ? pb.pieces : [b]);
  return { css: emit(bg, pieces), plan: { bg, pieces } };
}
