/** Affine 2D transforms for flattening MathJax SVG trees into plain px coordinates. */

/** Affine map `[a, b, c, d, e, f]`: (x, y) → (a·x + c·y + e, b·x + d·y + f). */
export type Matrix = readonly [number, number, number, number, number, number];
export type Point = readonly [number, number];

export const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

export const apply = (m: Matrix, x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

/** The scale of `m` when it scales both axes alike (flips allowed), else `undefined`. */
export function uniform(m: Matrix): number | undefined {
  if (m[1] !== 0 || m[2] !== 0 || Math.abs(Math.abs(m[0]) - Math.abs(m[3])) > 1e-9) {
    return undefined;
  }
  return Math.abs(m[0]);
}

const RE_TRANSFORM = /\s*(translate|scale|rotate|matrix)\(([^)]*)\)\s*/y;

function validArity(name: string, length: number): boolean {
  if (name === 'translate' || name === 'scale') return length === 1 || length === 2;
  if (name === 'rotate') return length === 1 || length === 3;
  return length === 6;
}

function step(name: string, [p = 0, q, r = 0, s = 0, t = 0, u = 0]: readonly number[]): Matrix {
  if (name === 'translate') return [1, 0, 0, 1, p, q ?? 0];
  if (name === 'scale') return [p, 0, 0, q ?? p, 0, 0];
  if (name === 'rotate') {
    const rad = (p * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const cx = q ?? 0;
    const cy = r;
    return [cos, sin, -sin, cos, cx * (1 - cos) + cy * sin, cy * (1 - cos) - cx * sin];
  }
  return [p, q ?? 0, r, s, t, u];
}

/** Parses an SVG `transform` attribute (`translate`, `scale`, `rotate`, `matrix`), or returns `undefined`. */
export function parseTransform(value: string): Matrix | undefined {
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  RE_TRANSFORM.lastIndex = 0;
  while (RE_TRANSFORM.lastIndex < value.length) {
    const match = RE_TRANSFORM.exec(value);
    if (!match) return undefined;
    const name = match[1] ?? '';
    const args = (match[2] ?? '')
      .split(/[\s,]+/)
      .filter((s) => s !== '')
      .map(Number);
    if (!validArity(name, args.length) || args.some((n) => !Number.isFinite(n))) {
      return undefined;
    }
    m = multiply(m, step(name, args));
  }
  return m;
}

const signedAngle = (ux: number, uy: number, vx: number, vy: number): number =>
  Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);

export type ArcArgs = readonly [number, number, number, boolean, boolean, number, number];

/**
 * Samples an SVG elliptical arc from `from` with `[rx, ry, rotDeg, largeArc, sweep, x2, y2]`
 * into `steps` points (SVG 1.1 F.6.5–F.6.6), omitting the start point and ending at `(x2, y2)`.
 */
export function sampleArc(from: Point, arc: ArcArgs, steps: number): Point[] {
  const [x1, y1] = from;
  const [rxIn, ryIn, rotDeg, largeArc, sweep, x2, y2] = arc;
  if (x1 === x2 && y1 === y2) return [];
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0) return [[x2, y2]];

  const phi = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cos * dx2 + sin * dy2;
  const y1p = -sin * dx2 + cos * dy2;

  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const scale = Math.sqrt(lambda);
    rx *= scale;
    ry *= scale;
  }

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const x1p2 = x1p * x1p;
  const y1p2 = y1p * y1p;
  const den = rx2 * y1p2 + ry2 * x1p2;
  const num = Math.max(0, rx2 * ry2 - den);
  const factor = (largeArc === sweep ? -1 : 1) * Math.sqrt(den === 0 ? 0 : num / den);
  const cxp = factor * ((rx * y1p) / ry);
  const cyp = factor * (-(ry * x1p) / rx);

  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;
  const theta1 = signedAngle(1, 0, ux, uy);
  let dTheta = signedAngle(ux, uy, vx, vy);
  if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;
  else if (sweep && dTheta < 0) dTheta += 2 * Math.PI;

  const pts: Point[] = [];
  for (let i = 1; i < steps; i++) {
    const t = theta1 + (dTheta * i) / steps;
    const ct = rx * Math.cos(t);
    const st = ry * Math.sin(t);
    pts.push([cx + cos * ct - sin * st, cy + sin * ct + cos * st]);
  }
  pts.push([x2, y2]);
  return pts;
}
