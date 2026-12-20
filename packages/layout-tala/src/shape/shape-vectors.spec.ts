// Mermaid's own code, under the MIT License: see the NOTICE file.

// Checks d2's shape code as the port has it against Go's own results (#1477, review of #1501):
// `generated/vectors/shape.json` of the conformance suite, which the oracle's vectors program
// (tools/tala-oracle/vectors/shape.go) writes on js/wasm, where Go's `math` runs its pure-Go
// code (D774). Three tables, every float as its IEEE 754 bits:
//
// - `bezier`: `geo.ComputeIntersections` of a cubic Bezier and a segment, unrounded. The
//   cubic solver calls `Pow`, `Acos` and `Cos`; the trace below rounds its results, which
//   hides a last-bit difference, so these rows are what pin the solver to go-math.
// - `ellipse`: every point of `(Ellipse).Intersections`, unrounded.
// - `traces`: `shape.TraceToShapeBorder` over every shape type, with the shape wrapped as
//   TALA's `nodeshape.Shape` wraps it (so the `Perimeter()` search runs), and the border point
//   after the call, which the trace may cut to float32 in place.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeIntersections } from '../geo/bezier-intersections.ts';
import { ellipseIntersections, newEllipse } from '../geo/ellipse.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { traceToShapeBorder } from './trace.ts';

const GOLDEN = join(
  import.meta.dirname,
  '../../../conformance/src/tala/generated/vectors/shape.json'
);

interface ShapeVectors {
  readonly bezier: readonly (readonly string[])[];
  readonly ellipse: readonly (readonly string[])[];
  readonly traces: readonly (readonly string[])[];
}

const vectors = JSON.parse(readFileSync(GOLDEN, 'utf8')) as ShapeVectors;

const scratch = new DataView(new ArrayBuffer(8));

function fromHex(hex: string): number {
  scratch.setBigUint64(0, BigInt(`0x${hex}`));
  return scratch.getFloat64(0);
}

function toHex(x: number): string {
  scratch.setFloat64(0, x);
  return scratch.getBigUint64(0).toString(16).padStart(16, '0');
}

const hexOfPoints = (points: readonly Point[]): string[] =>
  points.flatMap((p) => [toHex(p.x), toHex(p.y)]);

/** The rows whose port result differs from Go's, as `index: got`, for a short report. */
function mismatches(
  rows: readonly (readonly string[])[],
  inputs: number,
  run: (values: number[]) => string[]
): string[] {
  const out: string[] = [];
  rows.forEach((row, index) => {
    const values = row.slice(0, inputs).map(fromHex);
    const got = run(values);
    const want = row.slice(inputs);
    if (got.join() !== want.join()) out.push(`${index}: ${got.join(' ')}`);
  });
  return out;
}

describe("d2's shape code against Go's vectors", () => {
  it('has rows in each table', () => {
    expect(vectors.bezier.length).toBeGreaterThan(1000);
    expect(vectors.ellipse.length).toBeGreaterThan(1000);
    expect(vectors.traces.length).toBeGreaterThan(1000);
  });

  it('finds the Bezier intersections, unrounded (ComputeIntersections)', () => {
    const wrong = mismatches(vectors.bezier, 12, (v) =>
      hexOfPoints(
        computeIntersections(v.slice(0, 4), v.slice(4, 8), v.slice(8, 10), v.slice(10, 12))
      )
    );
    expect({ wrong: wrong.length, first: wrong.slice(0, 3) }).toEqual({ wrong: 0, first: [] });
  });

  it('finds every ellipse intersection, unrounded (Ellipse.Intersections)', () => {
    const wrong = mismatches(vectors.ellipse, 8, (v) => {
      const [cx, cy, rx, ry, ax, ay, bx, by] = v as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      const segment = { start: newPoint(ax, ay), end: newPoint(bx, by) };
      return hexOfPoints(ellipseIntersections(newEllipse(newPoint(cx, cy), rx, ry), segment));
    });
    expect({ wrong: wrong.length, first: wrong.slice(0, 3) }).toEqual({ wrong: 0, first: [] });
  });

  it('traces to the shape border (TraceToShapeBorder)', () => {
    const wrong: string[] = [];
    vectors.traces.forEach(([type = '', ...row], index) => {
      const [x, y, width, height, rx, ry, px, py] = row.slice(0, 8).map(fromHex) as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      const rect = newPoint(rx, ry);
      const box = { topLeft: newPoint(x, y), width, height };
      const got = traceToShapeBorder({ type, box }, rect, newPoint(px, py));
      const result = hexOfPoints([got, rect]);
      if (result.join() !== row.slice(8).join())
        wrong.push(`${index} ${type}: ${result.join(' ')}`);
    });
    expect({ wrong: wrong.length, first: wrong.slice(0, 3) }).toEqual({ wrong: 0, first: [] });
  });
});
