import { describe, it, expect } from 'vitest';
import { curveBasis, line } from 'd3';
import { resolveEdgeLabelPosition } from './edges.js';

/**
 * A stand-in for the drawn `<path>`: d3 draws the points with the given curve into a
 * recording context, and the recorded segments are sampled the way a browser measures
 * an SVGPathElement. jsdom has no path geometry, so this keeps the test on real curve shapes.
 */
function drawnPath(points, curve = curveBasis) {
  const samples = [];
  let last;
  const context = {
    moveTo(x, y) {
      last = { x, y };
      samples.push(last);
    },
    lineTo(x, y) {
      for (let t = 1; t <= 50; t++) {
        samples.push({ x: last.x + ((x - last.x) * t) / 50, y: last.y + ((y - last.y) * t) / 50 });
      }
      last = { x, y };
    },
    bezierCurveTo(x1, y1, x2, y2, x, y) {
      const p0 = last;
      for (let t = 1; t <= 50; t++) {
        const s = t / 50;
        const u = 1 - s;
        samples.push({
          x: u * u * u * p0.x + 3 * u * u * s * x1 + 3 * u * s * s * x2 + s * s * s * x,
          y: u * u * u * p0.y + 3 * u * u * s * y1 + 3 * u * s * s * y2 + s * s * s * y,
        });
      }
      last = { x, y };
    },
    closePath() {
      // open curves only
    },
  };
  line()
    .x((p) => p.x)
    .y((p) => p.y)
    .curve(curve)
    .context(context)(points);
  const lengths = [0];
  for (let i = 1; i < samples.length; i++) {
    lengths.push(
      lengths[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y)
    );
  }
  return {
    getTotalLength: () => lengths.at(-1),
    getPointAtLength(distance) {
      const i = lengths.findIndex((l) => l >= distance);
      return samples[i === -1 ? samples.length - 1 : i];
    },
  };
}

const distanceToPath = (point, path) => {
  let best = Infinity;
  const total = path.getTotalLength();
  for (let d = 0; d <= total; d += 0.25) {
    const p = path.getPointAtLength(d);
    best = Math.min(best, Math.hypot(p.x - point.x, p.y - point.y));
  }
  return best;
};

describe('resolveEdgeLabelPosition keeps the label on the drawn curve', () => {
  // dagre puts the label on its own vertex. Here that vertex is the tip of a sharp bend,
  // which a basis curve cuts: the curve passes (p0 + 4·p1 + p2) / 6 = (-40, 50) instead.
  const bent = [
    { x: 0, y: 0 },
    { x: -60, y: 50 },
    { x: 0, y: 100 },
  ];

  it('moves a label that sits on a bend vertex onto the curve that cuts the bend', () => {
    const edge = { x: -60, y: 50 };
    const path = drawnPath(bent);
    const { x, y } = resolveEdgeLabelPosition(edge, {
      originalPath: bent,
      updatedPath: bent,
      drawnPath: path,
    });
    expect(distanceToPath({ x, y }, path)).toBeLessThan(1);
    expect(x).toBeCloseTo(-40, 0);
    expect(y).toBeCloseTo(50, 0);
  });

  it('moves a label of known size only until the curve crosses its middle', () => {
    // A 40 × 20 label: the curve must pass within 10 × 5 of its centre.
    const edge = { x: -60, y: 50, width: 40, height: 20 };
    const { x, y } = resolveEdgeLabelPosition(edge, {
      originalPath: bent,
      updatedPath: bent,
      drawnPath: drawnPath(bent),
    });
    expect(x).toBeGreaterThan(-60);
    expect(x).toBeLessThanOrEqual(-40 - 10 + 1);
    expect(Math.abs(x - -40)).toBeLessThanOrEqual(10.5);
    expect(y).toBeCloseTo(50, 0);
  });

  it('keeps a label that the layout put beside a straight stretch of its line', () => {
    // ELK moves the labels of two opposite edges apart (separateOppositeEdgeLabels), so a
    // label can sit beside its line on purpose. Where the curve follows the route, it stays.
    const straight = [
      { x: 0, y: 0 },
      { x: 0, y: 50 },
      { x: 0, y: 100 },
    ];
    const edge = { x: 30, y: 50 };
    const { x, y } = resolveEdgeLabelPosition(edge, {
      originalPath: straight,
      updatedPath: straight,
      drawnPath: drawnPath(straight),
    });
    expect(x).toBeCloseTo(30, 1);
    expect(y).toBeCloseTo(50, 1);
  });

  it('keeps the layout position when no drawn path can be measured', () => {
    const edge = { x: -60, y: 50 };
    expect(
      resolveEdgeLabelPosition(edge, { originalPath: bent, updatedPath: bent, drawnPath: {} })
    ).toEqual({ x: -60, y: 50 });
    expect(resolveEdgeLabelPosition(edge, { originalPath: bent, updatedPath: bent })).toEqual({
      x: -60,
      y: 50,
    });
  });
});
