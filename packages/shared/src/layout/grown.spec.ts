import { describe, expect, it } from 'vitest';
import { grownBox } from './grown.ts';

describe('grownBox (D785)', () => {
  it('keeps the measured size where the box is not larger', () => {
    const size = { width: 59, height: 76.1 };
    expect(grownBox(size, { width: 59, height: 76.1 })).toEqual({ ...size, dx: 0, dy: 0 });
    expect(grownBox(size, undefined)).toEqual({ ...size, dx: 0, dy: 0 });
    expect(grownBox(size, { width: 40, height: 20 })).toEqual({ ...size, dx: 0, dy: 0 });
  });

  it('takes the box on an axis where it is larger, and centres the content', () => {
    expect(grownBox({ width: 59, height: 76 }, { width: 120, height: 120 })).toEqual({
      width: 120,
      height: 120,
      dx: 30.5,
      dy: 22,
    });
    expect(grownBox({ width: 100, height: 30 }, { width: 100, height: 40 })).toEqual({
      width: 100,
      height: 40,
      dx: 0,
      dy: 5,
    });
  });

  it('does not count a rounding as growth', () => {
    expect(grownBox({ width: 10, height: 10 }, { width: 10.005, height: 10 }).dx).toBe(0);
  });
});
