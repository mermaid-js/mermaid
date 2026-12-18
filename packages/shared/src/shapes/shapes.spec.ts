import { streamWriter } from '@mermaid-js/core/svg';
import { describe, expect, it } from 'vitest';
import { leanLeft, leanRight, trapezoidBottom, trapezoidTop } from './basic.ts';
import { ellipsePolygon, outlineInset, polygonInset, towardCentre } from './kit.ts';

const PADS = { x: 10, y: 10, lean: 12, trap: 12 } as never;

describe('shared shapes basic & kit geometry', () => {
  it('computes points, insets, and draws for slanted shapes across all four sides', () => {
    // At H = 40, cut inset is H / 4 = 10 at cut corners and 0 at uncut corners.
    const cases = [
      // [shape, rightTop, rightBottom, leftTop, leftBottom]
      [leanRight, 0, 10, 10, 0],
      [leanLeft, 10, 0, 0, 10],
      [trapezoidBottom, 10, 0, 10, 0],
      [trapezoidTop, 0, 10, 0, 10],
    ] as const;
    for (const [shape, rt, rb, lt, lb] of cases) {
      const pts = shape.points(100, 40, PADS);
      expect(pts).toHaveLength(8);
      expect(shape.inset!(100, 40, 0, 0, PADS)).toBe(0);
      expect(shape.inset!(100, 40, 2, 0, PADS)).toBe(0);
      expect(shape.inset!(100, 40, 1, -20, PADS)).toBe(rt);
      expect(shape.inset!(100, 40, 1, 20, PADS)).toBe(rb);
      expect(shape.inset!(100, 40, 1, 0, PADS)).toBe((rt + rb) / 2);
      expect(shape.inset!(100, 40, 3, -20, PADS)).toBe(lt);
      expect(shape.inset!(100, 40, 3, 20, PADS)).toBe(lb);
      const w = streamWriter();
      shape.draw(w, 100, 40, {} as never, PADS, {} as never);
      expect(w.finish()).toContain('<polygon');
    }
  });

  it('computes polygonInset, outlineInset, and towardCentre across hits, flat sides, and misses', () => {
    const diamond = (W: number, H: number) => [0, -H / 2, W / 2, 0, 0, H / 2, -W / 2, 0];
    const insetFn = polygonInset(diamond);
    for (const side of [0, 1, 2, 3]) {
      expect(insetFn(100, 60, side, 0, PADS)).toBeCloseTo(0, 6);
      expect(insetFn(100, 60, side, 15, PADS)).toBeGreaterThan(0);
      expect(insetFn(100, 60, side, -100, PADS)).toBeGreaterThan(0);
    }

    const rect = [-30, -20, 30, -20, 30, 20, -30, 20];
    const flatInset = polygonInset(() => rect);
    expect(flatInset(100, 60, 0, 0, PADS)).toBeCloseTo(10, 6);
    expect(flatInset(100, 60, 1, 0, PADS)).toBeCloseTo(20, 6);
    expect(flatInset(100, 60, 2, 0, PADS)).toBeCloseTo(10, 6);
    expect(flatInset(100, 60, 3, 0, PADS)).toBeCloseTo(20, 6);

    const circle = ellipsePolygon(0, 0, 20, 20, 16);
    expect(outlineInset([rect, circle], 100, 60, 1, 0)).toBeCloseTo(20, 6);
    expect(outlineInset([rect], 100, 60, 0, 100)).toBeCloseTo(10, 4);

    // towardCentre: hits diamond, hits rect (including parallel ray den === 0), and misses empty
    expect(towardCentre({ x: 50, y: 0 }, [diamond(100, 60)])).toBeCloseTo(0, 6);
    expect(towardCentre({ x: 50, y: 30 }, [rect])).toBeGreaterThan(0);
    expect(towardCentre({ x: 50, y: 0 }, [rect])).toBeCloseTo(0.4, 6);
    expect(towardCentre({ x: 50, y: 0 }, [])).toBe(1);
  });
});
