/**
 * Path data built from numbers, so a `d` attribute never carries free text.
 */
import { num, unroundedNum } from './escape.ts';
import type { NumberPrecision, PathData, Transform } from './types.ts';

// cspell:disable-next-line
const PATH_CHARACTERS = /^[MLHVCSQTAZmlhvcsqtaz\d\s,.eE+-]*$/;

export function isPathData(value: string): boolean {
  return PATH_CHARACTERS.test(value);
}

/** Create a safe path value from a static SVG asset's path attribute. */
export function checkedPathData(value: string): PathData {
  if (!isPathData(value)) throw new TypeError('Invalid SVG path data');
  return value as PathData;
}

export interface PathBuilder {
  moveTo(x: number, y: number): PathBuilder;
  lineTo(x: number, y: number): PathBuilder;
  /** Cubic Bézier to (x, y) with control points (x1, y1) and (x2, y2). */
  curveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): PathBuilder;
  /** Quadratic Bézier to (x, y) with control point (x1, y1). */
  quadTo(x1: number, y1: number, x: number, y: number): PathBuilder;
  arcTo(
    rx: number,
    ry: number,
    rotation: number,
    large: boolean,
    sweep: boolean,
    x: number,
    y: number
  ): PathBuilder;
  close(): PathBuilder;
  /** The path data written so far. */
  done(): PathData;
}

/**
 * The last few values this module built (path data from `done()`, and `translate`, `rotate`,
 * `scale`), so the stream writer can tell a value it need not escape (`isBuilt`). Each is made
 * only of `num()` output (digits, `.`, `-`, `e`/`+` for huge numbers, and `Infinity` for finite
 * values above about 1.8e306, whose hundredths overflow), command letters, commas, spaces and
 * parentheses. Module-private: only this module writes it, and only with strings it built from
 * numbers. `transforms()` must never be recorded: it joins strings its caller supplies (the
 * writer passes a caller's `transform` through it for boxed labels).
 */
const BUILT: string[] = ['', '', '', ''];
let nextBuilt = 0;

function built<T extends string>(value: T): T {
  return (BUILT[(nextBuilt = (nextBuilt + 1) & 3)] = value);
}

/**
 * Whether `value` equals one of the last four values this module built from numbers, so
 * escaping would leave it unchanged. String equality compares content, so an equal string
 * from anywhere else is the same characters and just as safe.
 */
export function isBuilt(value: string): boolean {
  // The newest first: a `d` or `transform` is nearly always written right after it is built.
  // Only the order of the comparisons changes; the answer is `BUILT.includes(value)`.
  return BUILT[nextBuilt] === value || BUILT.includes(value);
}

class Builder implements PathBuilder {
  // A private field: only this class's methods can append to it, and only from numbers.
  #d = '';
  constructor(private readonly format: (n: number) => string) {}
  moveTo(x: number, y: number): PathBuilder {
    this.#d += 'M' + this.format(x) + ',' + this.format(y);
    return this;
  }
  lineTo(x: number, y: number): PathBuilder {
    this.#d += 'L' + this.format(x) + ',' + this.format(y);
    return this;
  }
  curveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): PathBuilder {
    this.#d +=
      'C' +
      this.format(x1) +
      ',' +
      this.format(y1) +
      ' ' +
      this.format(x2) +
      ',' +
      this.format(y2) +
      ' ' +
      this.format(x) +
      ',' +
      this.format(y);
    return this;
  }
  quadTo(x1: number, y1: number, x: number, y: number): PathBuilder {
    this.#d +=
      'Q' + this.format(x1) + ',' + this.format(y1) + ' ' + this.format(x) + ',' + this.format(y);
    return this;
  }
  arcTo(
    rx: number,
    ry: number,
    rotation: number,
    large: boolean,
    sweep: boolean,
    x: number,
    y: number
  ): PathBuilder {
    this.#d +=
      'A' +
      this.format(rx) +
      ',' +
      this.format(ry) +
      ' ' +
      this.format(rotation) +
      ' ' +
      (large ? '1' : '0') +
      ',' +
      (sweep ? '1' : '0') +
      ' ' +
      this.format(x) +
      ',' +
      this.format(y);
    return this;
  }
  close(): PathBuilder {
    this.#d += 'Z';
    return this;
  }
  done(): PathData {
    return built(this.#d as PathData);
  }
}

export function pathBuilder(precision: 'rounded' | 'full' = 'rounded'): PathBuilder {
  return new Builder(precision === 'full' ? unroundedNum : num);
}

export function translate(
  x: number,
  y: number,
  precision: 'rounded' | 'full' = 'rounded'
): Transform {
  const format = precision === 'full' ? unroundedNum : num;
  return built(`translate(${format(x)},${format(y)})` as Transform);
}

export function rotate(angle: number, cx?: number, cy?: number): Transform {
  return built(
    (cx === undefined || cy === undefined
      ? `rotate(${num(angle)})`
      : `rotate(${num(angle)},${num(cx)},${num(cy)})`) as Transform
  );
}

export function scale(sx: number, sy: number = sx, precision?: NumberPrecision): Transform {
  const format = precision === 'full' ? unroundedNum : num;
  return built(`scale(${format(sx)},${format(sy)})` as Transform);
}

/** Several transforms applied in order, as one attribute value. */
export function transforms(...parts: readonly Transform[]): Transform {
  return parts.join(' ') as Transform;
}
