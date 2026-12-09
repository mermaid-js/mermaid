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
