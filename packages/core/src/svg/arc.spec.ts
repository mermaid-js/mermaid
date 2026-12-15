import { describe, expect, it } from 'vitest';
import { ellipseOf, pointAt, sampleArc } from './arc.ts';

describe('svg/arc', () => {
  it('converts a semicircle to centre form and samples points along the arc', () => {
    const seg = { rx: 10, ry: 10, rotation: 0, large: false, sweep: true, x: 0, y: 20 };
    const e = ellipseOf({ x: 0, y: 0 }, seg);
    expect(e).toBeDefined();
    expect(e!.cx).toBeCloseTo(0, 9);
    expect(e!.cy).toBeCloseTo(10, 9);
    const mid = pointAt(e!, e!.t1 + e!.dt / 2);
    expect(mid.x).toBeCloseTo(10, 9);
    expect(mid.y).toBeCloseTo(10, 9);

    const pts = sampleArc({ x: 0, y: 0 }, seg, 4);
    expect(pts).toHaveLength(4);
    expect(pts[1]!.x).toBeCloseTo(10, 9);
    expect(pts[1]!.y).toBeCloseTo(10, 9);
    expect(pts.at(-1)).toEqual({ x: 0, y: 20 });
  });

  it('scales undersized radii up to span the chord (SVG F.6.6)', () => {
    const seg = { rx: 2, ry: 5, rotation: 0, large: false, sweep: true, x: 0, y: 20 };
    const e = ellipseOf({ x: 0, y: 0 }, seg);
    expect(e).toBeDefined();
    expect(e!.rx).toBeCloseTo(4, 9);
    expect(e!.ry).toBeCloseTo(10, 9);
  });

  it('handles degenerate zero-radius and coinciding-endpoint arcs', () => {
    const zero = { rx: 0, ry: 10, rotation: 0, large: false, sweep: true, x: 5, y: 5 };
    expect(ellipseOf({ x: 0, y: 0 }, zero)).toBeUndefined();
    expect(sampleArc({ x: 0, y: 0 }, zero, 8)).toEqual([{ x: 5, y: 5 }]);
    expect(sampleArc({ x: 5, y: 5 }, { ...zero, rx: 10 }, 8)).toEqual([]);
  });
});
