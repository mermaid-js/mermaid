/**
 * Line hops (D537, #78): where two edges cross, the one that gives way draws a small arc (`arc`)
 * or a break (`gap`). Moved from the ELK plugin's hop module (itself v12 develop's
 * `lineJump.ts`): a pure function over the path data of edges drawn in one coordinate frame.
 *
 * Crossings are looked for on straight `L` runs only: a corner (`A`, `Q`) or a curve (`C`) is
 * drawn off its route points, so a crossing found there would be somewhere the stroke is not
 * (v12 skips smoothed curves and rounded corners for the same reason). Unlike v12, the corners
 * of an edge that hops keep their rounding: only the run that carries the hop is split. Also
 * unlike v12, crossings too close for a hop each share one merged hop instead of drawing none
 * (D650, #793).
 */
import { pathBuilder } from '../../svg/path.ts';
import type { PathData } from '../../svg/types.ts';

/** `arc` draws a half circle over the crossing; `gap` breaks the line there. */
export type HopStyle = 'arc' | 'gap';

/** The arc's radius. Fixed, as in v12: a hop reads as one because every hop is the same size. */
const JUMP_RADIUS = 6;
/** Straight run kept between a hop and the end of its run, so it never touches a corner. */
const CORNER_JUMP_CLEARANCE = 2;
/** A hop squeezed below this share of the radius is not drawn: it would not clear the stroke. */
const MIN_USEFUL_RADIUS_RATIO = 0.6;
/** Crossings at a segment's very end are joins, not crossings. */
const ENDPOINT_EPSILON = 1e-6;

/** One command of a path, absolute. */
export interface PathCommand {
  op: 'M' | 'L' | 'C' | 'Q' | 'A' | 'Z';
  args: number[];
}

const ARITY = { M: 2, L: 2, C: 6, Q: 4, A: 7, Z: 0 } as const;

/** The commands of `d`, or undefined for anything but absolute M, L, C, Q, A and Z. */
export function parsePath(d: string): PathCommand[] | undefined {
  const tokens = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  const out: PathCommand[] = [];
  let i = 0;
  while (i < tokens.length) {
    const op = tokens[i++]!;
    if (!(op in ARITY)) return undefined;
    const n = ARITY[op as keyof typeof ARITY];
    const args = tokens.slice(i, i + n).map(Number);
    if (args.length !== n || args.some((a) => !Number.isFinite(a))) return undefined;
    i += n;
    out.push({ op: op as PathCommand['op'], args });
  }
  return out.length > 0 && out[0]!.op === 'M' ? out : undefined;
}

/** A straight run of one edge: `[edge, index, ax, ay, bx, by]`. */
type Run = readonly [number, number, number, number, number, number];

function runsOf(edge: number, commands: PathCommand[]): Run[] {
  const runs: Run[] = [];
  let ax = 0;
  let ay = 0;
  let sx = 0;
  let sy = 0;
  commands.forEach((c, index) => {
    if (c.op === 'Z') {
      ax = sx;
      ay = sy;
      return;
    }
    const ex = c.args[c.args.length - 2]!;
    const ey = c.args[c.args.length - 1]!;
    if (c.op === 'L') runs.push([edge, index, ax, ay, ex, ey]);
    if (c.op === 'M') {
      sx = ex;
      sy = ey;
    }
    ax = ex;
    ay = ey;
  });
  return runs;
}

/** Where two runs cross inside both, `[x, y, tA, tB]`; null for joins and parallels. */
function crossing(a: Run, b: Run): readonly [number, number, number, number] | null {
  const dxA = a[4] - a[2];
  const dyA = a[5] - a[3];
  const dxB = b[4] - b[2];
  const dyB = b[5] - b[3];
  const denom = dxA * dyB - dyA * dxB;
  if (denom === 0) return null;
  const dx = b[2] - a[2];
  const dy = b[3] - a[3];
  const tA = (dx * dyB - dy * dxB) / denom;
  const tB = (dx * dyA - dy * dxA) / denom;
  if (
    tA <= ENDPOINT_EPSILON ||
    tA >= 1 - ENDPOINT_EPSILON ||
    tB <= ENDPOINT_EPSILON ||
    tB >= 1 - ENDPOINT_EPSILON
  )
    return null;
  return [a[2] + tA * dxA, a[3] + tA * dyA, tA, tB];
}

const horizontal = (r: Run): boolean => Math.abs(r[4] - r[2]) >= Math.abs(r[5] - r[3]);

/** `[distance, x, y, radius, halfWidth]` */
type Hop = [number, number, number, number, number];

/**
 * Which edge gives way at each crossing, per edge and command (v12 `findEdgeIntersections`):
 * of a horizontal and a vertical run, the horizontal one hops; otherwise the later edge does.
 */
function hopsOf(lines: (PathCommand[] | undefined)[]): Map<number, Map<number, Hop[]>> {
  const runs = lines.map((commands, edge) => (commands ? runsOf(edge, commands) : []));
  const out = new Map<number, Map<number, Hop[]>>();
  const add = (run: Run, t: number, x: number, y: number): void => {
    let byCommand = out.get(run[0]);
    if (!byCommand) out.set(run[0], (byCommand = new Map<number, Hop[]>()));
    let list = byCommand.get(run[1]);
    if (!list) byCommand.set(run[1], (list = []));
    list.push([t * Math.hypot(run[4] - run[2], run[5] - run[3]), x, y, JUMP_RADIUS, 0]);
  };
  const between = (first: Run[], later: Run[]): void => {
    for (const a of first)
      for (const b of later) {
        const hit = crossing(a, b);
        if (!hit) continue;
        if (horizontal(a) !== horizontal(b) && horizontal(a)) add(a, hit[2], hit[0], hit[1]);
        else add(b, hit[3], hit[0], hit[1]);
      }
  };
  for (let i = 0; i < runs.length; i++)
    for (let j = i + 1; j < runs.length; j++) between(runs[i]!, runs[j]!);
  return out;
}

/** The hops of one run that are worth drawing, each with the radius it has room for. */
function fitted(hops: Hop[], length: number): Hop[] {
  const min = JUMP_RADIUS * MIN_USEFUL_RADIUS_RATIO;
  // Dropped before the neighbour pass, so a hop squeezed out by a run's end does not also
  // shrink its neighbours.
  const list = [...hops]
    .sort((a, b) => a[0] - b[0])
    .filter((h) => {
      h[3] = Math.min(h[3], Math.min(h[0], length - h[0]) - CORNER_JUMP_CLEARANCE);
      return h[3] >= min;
    });
  // The radius each has room for at the run's ends, before its neighbours squeeze it.
  const room = list.map((h) => h[3]);
  for (let k = 0; k < list.length - 1; k++) {
    const gap = list[k + 1]![0] - list[k]![0];
    if (list[k]![3] + list[k + 1]![3] > gap) {
      list[k]![3] = Math.min(list[k]![3], gap / 2);
      list[k + 1]![3] = Math.min(list[k + 1]![3], gap / 2);
    }
  }
  // Neighbours too close to carry a hop each carry one hop over them all (D650, #793; v12 drew
  // none), from the first crossing less a radius to the last plus one.
  const out: Hop[] = [];
  for (let k = 0; k < list.length; k++) {
    const first = list[k]!;
    if (first[3] >= min) {
      out.push(first);
      continue;
    }
    let j = k;
    while (list[j + 1] && list[j + 1]![3] < min) j++;
    const last = list[j]!;
    const before = list[k - 1];
    const after = list[j + 1];
    const r = Math.min(
      room[k]!,
      room[j]!,
      before ? first[0] - before[0] - before[3] : JUMP_RADIUS,
      after ? after[0] - last[0] - after[3] : JUMP_RADIUS
    );
    if (r >= min)
      out.push([
        (first[0] + last[0]) / 2,
        (first[1] + last[1]) / 2,
        (first[2] + last[2]) / 2,
        r,
        (last[0] - first[0]) / 2 + r,
      ]);
    k = j;
  }
  return out;
}

/** `commands` with the hops on their `L` runs, as path data, or undefined when none fits. */
function withHops(
  commands: PathCommand[],
  hops: Map<number, Hop[]>,
  style: HopStyle
): PathData | undefined {
  const b = pathBuilder();
  let drawn = 0;
  let ax = 0;
  let ay = 0;
  let sx = 0;
  let sy = 0;
  commands.forEach((c, index) => {
    const [a0, a1, a2, a3, a4, a5, a6] = c.args;
    const ex = c.op === 'Z' ? sx : c.args[c.args.length - 2]!;
    const ey = c.op === 'Z' ? sy : c.args[c.args.length - 1]!;
    if (c.op === 'L') {
      const length = Math.hypot(ex - ax, ey - ay);
      const ux = (ex - ax) / length;
      const uy = (ey - ay) / length;
      // Horizontal runs bump up and vertical runs bump right, whichever way they go (y down).
      const sweep = Math.abs(ux) >= Math.abs(uy) ? ux >= 0 : uy >= 0;
      for (const h of fitted(hops.get(index) ?? [], length)) {
        drawn++;
        const r = h[3];
        const w = h[4] || r;
        b.lineTo(h[1] - ux * w, h[2] - uy * w);
        const x = h[1] + ux * w;
        const y = h[2] + uy * w;
        // A merged hop is half an ellipse along the run, as tall as any other hop; one over
        // crossings at the same point is a plain hop.
        const turn = w - r > ENDPOINT_EPSILON ? (Math.atan(uy / ux) * 180) / Math.PI : 0;
        if (style === 'arc') b.arcTo(w, r, turn, false, sweep, x, y);
        else b.moveTo(x, y);
      }
      b.lineTo(ex, ey);
    } else if (c.op === 'M') {
      b.moveTo(a0!, a1!);
      sx = ex;
      sy = ey;
    } else if (c.op === 'C') b.curveTo(a0!, a1!, a2!, a3!, a4!, a5!);
    else if (c.op === 'Q') b.quadTo(a0!, a1!, a2!, a3!);
    else if (c.op === 'A') b.arcTo(a0!, a1!, a2!, a3 !== 0, a4 !== 0, a5!, a6!);
    else b.close();
    ax = ex;
    ay = ey;
  });
  return drawn > 0 ? b.done() : undefined;
}

/**
 * The edges' lines with their hops: one entry per line of `paths` (the path data of edges drawn
 * in one coordinate frame, in drawing order), the new path data where the line gives way at a
 * crossing, else undefined (also when no crossing on it has room for a hop). A line that is
 * not plain absolute path data neither hops nor is hopped over.
 */
export function hopPaths(paths: readonly string[], style: HopStyle): (PathData | undefined)[] {
  const lines = paths.map(parsePath);
  const out: (PathData | undefined)[] = paths.map(() => undefined);
  for (const [edge, byCommand] of hopsOf(lines))
    out[edge] = withHops(lines[edge]!, byCommand, style);
  return out;
}
