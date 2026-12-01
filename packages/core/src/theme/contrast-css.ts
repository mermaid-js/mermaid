import { formatColor, srgbLinear, type Rgba } from './color.ts';

const AA = 4.5;
const EPS = 1e-12;
const L_EXPR = '(0.2126*r + 0.7152*g + 0.0722*b)';
const STEP_CH = ['r', 'g', 'b'] as const;

/** A number for CSS calc(), to 6 decimals. */
const dec = (n: number): string => String(Number(n.toFixed(6)));

/** `[r, g, b]` as 0–1 srgb, and alpha. */
const unit = (c: Rgba): [number, number, number, number] => [
  c[0] / 255,
  c[1] / 255,
  c[2] / 255,
  c[3],
];

/** `[r, g, b]` as 0–1 srgb-linear, and alpha. */
const linearUnit = (c: Rgba): [number, number, number, number] => [
  srgbLinear(c[0]),
  srgbLinear(c[1]),
  srgbLinear(c[2]),
  c[3],
];

const sameRgba = (x: Rgba, y: Rgba): boolean =>
  x[0] === y[0] && x[1] === y[1] && x[2] === y[2] && x[3] === y[3];

const step = (expr: string): string => `clamp(0,(${expr})*1e9,1)`;

/** One luminance piece ending at `hi` in a sorted `[0, 1]` partition of `L(bg)`. */
export interface ContrastPiece {
  readonly hi: number;
  readonly color: Rgba;
  readonly lum: number;
}

/**
 * A `contrast()` rule as a piecewise-constant function of one live background's WCAG luminance
 * `L(bg) ∈ [0, 1]`. Carried on `Resolved` so an outer `contrast()` composes the inner choice
 * live in CSS rather than freezing the build-time pick (#1360).
 */
export interface ContrastPlan {
  readonly bg: string;
  readonly deps: readonly string[];
  readonly pieces: readonly ContrastPiece[];
}

export interface ContrastInput {
  readonly rgba: Rgba;
  readonly lum: number;
  readonly plan?: ContrastPlan;
}

export interface ContrastResult {
  readonly css: string;
  readonly deps: readonly string[];
  readonly plan?: ContrastPlan;
}

const constantPieces = (color: Rgba, lum: number): readonly ContrastPiece[] => [
  { hi: 1, color, lum },
];

/**
 * Luminance thresholds `[below, above]` where `a` beats `b` (`L <= below` or `L >= above`):
 * AA either side of `a`, plus `a`'s far side of the geometric midpoint where `a`'s ratio beats
 * `b`'s. Requires `la !== lb`, under which `below < above` always holds.
 */
function contrastBounds(la: number, lb: number): readonly [number, number] {
  const ka = la + 0.05;
  const kb = lb + 0.05;
  const mid = Math.sqrt(ka * kb) - 0.05;
  const above = Math.min(AA * ka - 0.05, la < lb ? mid : Infinity);
  const below = Math.max(ka / AA - 0.05, la > lb ? mid : -Infinity);
  return [below, above];
}

/** Walks every overlapping sub-interval `[lo, hi]` of two sorted `[0, 1]` partitions. */
function walkPartitions(
  as: readonly ContrastPiece[],
  bs: readonly ContrastPiece[],
  visit: (lo: number, hi: number, a: ContrastPiece, b: ContrastPiece) => void
): void {
  let i = 0;
  let j = 0;
  let lo = 0;
  while (i < as.length && j < bs.length) {
    const a = as[i]!;
    const b = bs[j]!;
    const hi = Math.min(a.hi, b.hi);
    if (hi - lo > EPS) visit(lo, hi, a, b);
    lo = hi;
    if (a.hi <= hi) i++;
    if (b.hi <= hi) j++;
  }
}

function pushPiece(out: ContrastPiece[], lo: number, hi: number, p: ContrastPiece): void {
  if (hi - lo <= EPS) return;
  const prev = out.at(-1);
  if (prev && sameRgba(prev.color, p.color)) {
    out[out.length - 1] = { ...prev, hi };
  } else {
    out.push({ hi, color: p.color, lum: p.lum });
  }
}

/** Splits `[lo, hi]` by where `a` beats `b` (AA or higher ratio, matching JS `contrastRatio`). */
function splitInterval(
  lo: number,
  hi: number,
  a: ContrastPiece,
  b: ContrastPiece,
  out: ContrastPiece[]
): void {
  if (a.lum === b.lum || sameRgba(a.color, b.color)) {
    pushPiece(out, lo, hi, a);
    return;
  }
  const [below, above] = contrastBounds(a.lum, b.lum);
  const b1 = Math.max(lo, Math.min(hi, below));
  const b2 = Math.max(lo, Math.min(hi, above));
  pushPiece(out, lo, b1, a);
  pushPiece(out, b1, b2, b);
  pushPiece(out, b2, hi, a);
}

/** Combines two sorted `[0, 1]` partitions under `contrast(bg, a, b)`. */
function combinePieces(
  as: readonly ContrastPiece[],
  bs: readonly ContrastPiece[]
): ContrastPiece[] {
  const out: ContrastPiece[] = [];
  walkPartitions(as, bs, (lo, hi, a, b) => splitInterval(lo, hi, a, b, out));
  return out;
}

/**
 * Flat `contrast(bg, a, b)` as live CSS (R-THEME-4): the same choice as the JS rule (a unless it
 * misses AA and b reads better), made by the browser on the current value of `bg`.
 */
function contrastCss(bg: string, a: Rgba, b: Rgba, la: number, lb: number): string {
  // Equal luminances tie on every background, and JS keeps a.
  if (la === lb) return formatColor(a);
  const [below, above] = contrastBounds(la, lb);
  const checks: string[] = [];
  if (above <= 1) checks.push(step(`${L_EXPR} - ${dec(above)}`));
  if (below >= 0) checks.push(step(`${dec(below)} - ${L_EXPR}`));
  if (checks.length === 0) return formatColor(b);
  const [ar, ag, ab, aa] = unit(a);
  const [br, bgr, bb, ba] = unit(b);
  const t = `color(from ${bg} srgb-linear calc(1 - max(${checks.join(',')})) 0 0)`;
  const ch = (x: number, y: number) => (x === y ? dec(x) : `calc(${dec(x)} + ${dec(y - x)}*r)`);
  const opaque = aa === ba && aa >= 1;
  const alpha = opaque ? '' : ` / ${ch(aa, ba)}`;
  return `color(from ${t} srgb ${ch(ar, br)} ${ch(ag, bgr)} ${ch(ab, bb)}${alpha})`;
}

/** One channel as a cumulative sum `v0 + (v1 - v0)*s0 + ...`, without outer `calc()`. */
function channelSum(values: readonly number[], vars: readonly string[]): string {
  let out = dec(values[0]!);
  for (let i = 0; i < vars.length; i++) {
    const d = values[i + 1]! - values[i]!;
    if (d === 0) continue;
    out += d > 0 ? ` + ${dec(d)}*${vars[i]}` : ` - ${dec(-d)}*${vars[i]}`;
  }
  return out;
}

const wrapCalc = (expr: string): string => (expr.includes(' ') ? `calc(${expr})` : expr);

const allOpaque = (pieces: readonly ContrastPiece[]): boolean =>
  pieces.every((p) => p.color[3] >= 1);

/** Extracts `L(bg)` into channel `pos` (0 = r, 1 = g) of an opaque `srgb-linear` colour (`/ 1`). */
const linearLum = (bg: string, pos: 0 | 1): string =>
  pos === 0
    ? `color(from ${bg} srgb-linear calc${L_EXPR} 0 0 / 1)`
    : `color(from ${bg} srgb-linear 0 calc${L_EXPR} 0 / 1)`;

/** Converts a `srgb-linear` expression back to `srgb`, preserving alpha when not opaque. */
const toSrgb = (linear: string, opaque: boolean): string =>
  `color(from ${linear} srgb r g b${opaque ? '' : ' / alpha'})`;

/** Formats `color(from <origin> <space> r g b [/ alpha])` from piecewise channel values. */
function formatPieceColor(
  origin: string,
  space: 'srgb' | 'srgb-linear',
  cols: readonly (readonly [number, number, number, number])[],
  vars: readonly string[],
  opaque: boolean
): string {
  const ch = (k: 0 | 1 | 2 | 3) =>
    wrapCalc(
      channelSum(
        cols.map((c) => c[k]),
        vars
      )
    );
  const alpha = opaque ? '' : ` / ${ch(3)}`;
  return `color(from ${origin} ${space} ${ch(0)} ${ch(1)} ${ch(2)}${alpha})`;
}

/** Emits live CSS for a piecewise-constant partition of `L(bg) ∈ [0, 1]`. */
function piecesCss(bg: string, pieces: readonly ContrastPiece[]): string {
  if (pieces.length === 1) return formatColor(pieces[0]!.color);
  const opaque = allOpaque(pieces);
  // Up to 4 pieces (3 thresholds) fit in the 3 channels of one opaque srgb-linear step colour
  // (`/ 1` stops a translucent `bg` from leaking alpha onto opaque ink), so the outer colour
  // stays in exact sRGB (0 and 1 are fixed points of the sRGB transfer function).
  if (pieces.length <= 4) {
    const vars = STEP_CH.slice(0, pieces.length - 1);
    const steps = vars.map((_, i) => step(`${L_EXPR} - ${dec(pieces[i]!.hi)}`));
    const t = `color(from ${bg} srgb-linear ${steps[0]} ${steps[1] ?? '0'} ${steps[2] ?? '0'} / 1)`;
    return formatPieceColor(
      t,
      'srgb',
      pieces.map((p) => unit(p.color)),
      vars,
      opaque
    );
  }
  // Five or more pieces: put L(bg) in `r` of an opaque srgb-linear colour and evaluate all
  // thresholds in linear space (no channel-count limit).
  const vars = pieces.slice(0, -1).map((p) => step(`r - ${dec(p.hi)}`));
  const linear = formatPieceColor(
    linearLum(bg, 0),
    'srgb-linear',
    pieces.map((p) => linearUnit(p.color)),
    vars,
    opaque
  );
  return toSrgb(linear, opaque);
}

function samePieces(a: readonly ContrastPiece[], b: readonly ContrastPiece[]): boolean {
  return (
    a.length === b.length &&
    a.every((p, i) => Math.abs(p.hi - b[i]!.hi) <= EPS && sameRgba(p.color, b[i]!.color))
  );
}

/** Linear channel expression for one `L(bg1)` branch, reading `L(bg1)` as `2*r`. */
function linearBranch(pieces: readonly ContrastPiece[], k: 0 | 1 | 2 | 3): string {
  const cols = pieces.map((p) => linearUnit(p.color)[k]);
  const vars = pieces.slice(0, -1).map((p) => step(`2*r - ${dec(p.hi)}`));
  return channelSum(cols, vars);
}

/**
 * Emits live CSS when an outer `contrast()` on `bg1` wraps an inner `contrast()` on a different
 * background `bg2`: packs `L(bg1)/2` and `L(bg2)/2` into `r` and `g` via `color-mix(in srgb-linear)`
 * from opaque luminance colours (`/ 1`, so differing `bg1`/`bg2` alphas never skew the mix).
 */
function twoBgCss(
  bg1: string,
  bg2: string,
  cuts: readonly number[],
  branches: readonly (readonly ContrastPiece[])[]
): string {
  const mix = `color-mix(in srgb-linear,${linearLum(bg1, 0)} 50%,${linearLum(bg2, 1)} 50%)`;
  const steps2 = cuts.map((x) => step(`2*g - ${dec(x)}`));
  const ch = (k: 0 | 1 | 2 | 3): string => {
    const exprs = branches.map((b) => linearBranch(b, k));
    let out = exprs[0]!;
    for (let i = 0; i < steps2.length; i++) {
      if (exprs[i + 1] === exprs[i]) continue;
      out += ` + ((${exprs[i + 1]}) - (${exprs[i]}))*${steps2[i]}`;
    }
    return wrapCalc(out);
  };
  const opaque = branches.every(allOpaque);
  const alpha = opaque ? '' : ` / ${ch(3)}`;
  return toSrgb(`color(from ${mix} srgb-linear ${ch(0)} ${ch(1)} ${ch(2)}${alpha})`, opaque);
}

/** Aligns two partitions of `bg2` into `(cut, aPiece, bPiece)` pairs for `twoBgCss`. */
function alignPlans(
  as: readonly ContrastPiece[],
  bs: readonly ContrastPiece[]
): { cuts: number[]; pairs: [ContrastPiece, ContrastPiece][] } {
  const cuts: number[] = [];
  const pairs: [ContrastPiece, ContrastPiece][] = [];
  walkPartitions(as, bs, (_lo, hi, a, b) => {
    pairs.push([a, b]);
    if (hi < 1 - EPS) cuts.push(hi);
  });
  return { cuts, pairs };
}

/** A live plan only when it actually varies with its background (more than one piece). */
const livePlan = (p: ContrastPlan | undefined): ContrastPlan | undefined =>
  p && p.pieces.length > 1 ? p : undefined;

const uniqueDeps = (a: readonly string[], b: readonly string[]): readonly string[] => [
  ...new Set([...a, ...b]),
];

const inputPieces = (x: ContrastInput, plan: ContrastPlan | undefined): readonly ContrastPiece[] =>
  plan ? plan.pieces : constantPieces(x.rgba, x.lum);

function resolveSameBg(
  bg: string,
  deps: readonly string[],
  a: ContrastInput,
  b: ContrastInput
): ContrastResult {
  const pa = livePlan(a.plan);
  const pb = livePlan(b.plan);
  const pieces = combinePieces(inputPieces(a, pa), inputPieces(b, pb));
  const plan: ContrastPlan = { bg, deps, pieces };
  // Non-nested contrast keeps the existing 2-colour form byte-identically.
  const css = !pa && !pb ? contrastCss(bg, a.rgba, b.rgba, a.lum, b.lum) : piecesCss(bg, pieces);
  return { css, deps, plan };
}

function resolveTwoBg(
  bg: string,
  deps: readonly string[],
  a: ContrastInput,
  b: ContrastInput,
  foreign: ContrastPlan
): ContrastResult {
  const pa = livePlan(a.plan);
  const pb = livePlan(b.plan);
  const foreignA = pa?.bg === foreign.bg ? pa : undefined;
  const foreignB = pb?.bg === foreign.bg ? pb : undefined;
  const { cuts, pairs } = alignPlans(inputPieces(a, foreignA), inputPieces(b, foreignB));
  const selfA = foreignA ? undefined : pa?.pieces;
  const selfB = foreignB ? undefined : pb?.pieces;
  const branches = pairs.map(([qa, qb]) =>
    combinePieces(
      selfA ?? constantPieces(qa.color, qa.lum),
      selfB ?? constantPieces(qb.color, qb.lum)
    )
  );
  if (branches.every((br) => samePieces(br, branches[0]!))) {
    const pieces = branches[0]!;
    return { css: piecesCss(bg, pieces), deps, plan: { bg, deps, pieces } };
  }
  return { css: twoBgCss(bg, foreign.bg, cuts, branches), deps: uniqueDeps(deps, foreign.deps) };
}

/**
 * Resolves `contrast(bg, a, b)` to live CSS (R-THEME-4, #1360).
 *
 * When neither candidate is a live `contrast()`, emits the flat 2-colour expression and carries
 * its luminance partition so an enclosing `contrast()` can compose it live. When a candidate is
 * itself a `contrast()` on the same `bg`, composes their luminance partitions into one expression;
 * when on a second background `bg2`, combines both luminances via `color-mix(in srgb-linear)`.
 */
export function resolveContrastCss(
  bg: string,
  deps: readonly string[],
  a: ContrastInput,
  b: ContrastInput
): ContrastResult {
  const pa = livePlan(a.plan);
  const pb = livePlan(b.plan);
  const foreignA = pa && pa.bg !== bg ? pa : undefined;
  const foreignB = pb && pb.bg !== bg ? pb : undefined;
  if (!foreignA && !foreignB) return resolveSameBg(bg, deps, a, b);
  // Both foreign on different backgrounds (3 independent live backgrounds): fall back to flat.
  if (foreignA && foreignB && foreignA.bg !== foreignB.bg) {
    return { css: contrastCss(bg, a.rgba, b.rgba, a.lum, b.lum), deps };
  }
  return resolveTwoBg(bg, deps, a, b, (foreignA ?? foreignB)!);
}
