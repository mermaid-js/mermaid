import { describe, expect, it } from 'vitest';
import { METRICS } from './compass.ts';
import { clearSpot, Space } from './route.ts';

/** A space holding nodes given as centre and half sizes. */
function nodes(...boxes: [x: number, y: number, hw: number, hh: number][]): Space {
  const s = new Space(50);
  for (const [x, y, hw, hh] of boxes) s.add({ x0: x - hw, y0: y - hh, x1: x + hw, y1: y + hh });
  return s;
}

const size = { w: 10, h: 10 };
const off = 5 + METRICS.labelClear;

describe('clearSpot', () => {
  it('keeps a label where it is when it clears every node', () => {
    const at = { x: 100, y: 0 };
    expect(clearSpot([0, 0, 200, 0], at, size, false, nodes([100, 100, 10, 10]))).toBe(at);
  });

  it('moves a label on a node to the first clear spot along its run, on the line first', () => {
    // The node covers the middle and both spots beside it; the first quarter is clear.
    const space = nodes([100, 0, 10, 10]);
    expect(clearSpot([0, 0, 200, 0], { x: 100, y: 0 }, size, false, space)).toEqual({
      x: 50,
      y: 0,
    });
    const upright = nodes([0, 100, 10, 10]);
    expect(clearSpot([0, 0, 0, 200], { x: 0, y: 100 }, size, true, upright)).toEqual({
      x: 0,
      y: 50,
    });
  });

  it('moves a label beside its run when the run itself is covered there', () => {
    // A wide flat node over the line leaves room above it only, past the spots on the line.
    const space = nodes([100, 0, 120, 4]);
    expect(clearSpot([0, 0, 200, 0], { x: 100, y: 0 }, size, false, space)).toEqual({
      x: 100,
      y: off,
    });
  });

  it('tries the longest run first', () => {
    const space = nodes([20, 0, 30, 30]);
    const spot = clearSpot([0, 0, 0, 20, 200, 20], { x: 0, y: 10 }, size, true, space);
    expect(spot).toEqual({ x: 100, y: 20 });
  });

  it('pushes a label across its run past every node in the way when no run has room', () => {
    // One node over the whole route: the label leaves by the side of the node it is nearer.
    const flat = nodes([20, 0, 70, 50]);
    expect(clearSpot([0, 0, 40, 0], { x: 20, y: 0 }, size, false, flat)).toEqual({
      x: 20,
      y: 50 + off,
    });
    const low = nodes([20, 30, 70, 50]);
    expect(clearSpot([0, 0, 40, 0], { x: 20, y: 0 }, size, false, low)).toEqual({
      x: 20,
      y: -20 - off,
    });
    // Upright, and past a second node that the first push lands on.
    const two = nodes([0, 20, 50, 70], [60, 20, 8, 8]);
    expect(clearSpot([0, 0, 0, 40], { x: 0, y: 20 }, size, true, two)).toEqual({
      x: 68 + off,
      y: 20,
    });
    const left = nodes([10, 20, 50, 70]);
    expect(clearSpot([0, 0, 0, 40], { x: 0, y: 20 }, size, true, left)).toEqual({
      x: -40 - off,
      y: 20,
    });
  });
});
