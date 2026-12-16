import { describe, expect, it } from 'vitest';
import { barShare, measuredSpeedup } from './raceMath.js';

describe('measuredSpeedup', () => {
  it('divides the v12 median by the v13 median', () => {
    expect(measuredSpeedup(120, 4)).toBe(30);
  });

  it('has no figure when the timer reported 0 ms for v13', () => {
    expect(measuredSpeedup(120, 0)).toBeUndefined();
    expect(measuredSpeedup(0, 0)).toBeUndefined();
  });
});

describe('barShare', () => {
  it('scales both bars by the slower version', () => {
    expect(barShare(4, 120, 4)).toBeCloseTo(1 / 30);
    expect(barShare(120, 120, 4)).toBe(1);
  });

  it('is 0, not NaN, when both medians are 0 ms', () => {
    expect(barShare(0, 0, 0)).toBe(0);
  });
});
