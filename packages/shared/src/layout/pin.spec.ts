import { describe, expect, it } from 'vitest';
import { PIN_IS_CORNER, pinFor } from './pin.ts';

const size = { width: 80, height: 40 };

describe('pinFor (D771)', () => {
  it('reads x and y as the top-left corner for now', () => {
    expect(PIN_IS_CORNER).toBe(true);
    expect(pinFor({ x: 40, y: 120 }, size)).toEqual({ x: 80, y: 140 });
  });

  it('gives the centre from a corner, also for negative values', () => {
    expect(pinFor({ x: -100, y: -20 }, size, true)).toEqual({ x: -60, y: 0 });
  });

  it('keeps the values when they already name the centre', () => {
    expect(pinFor({ x: 40, y: 120 }, size, false)).toEqual({ x: 40, y: 120 });
    expect(pinFor({ x: -100, y: -20 }, size, false)).toEqual({ x: -100, y: -20 });
  });
});
