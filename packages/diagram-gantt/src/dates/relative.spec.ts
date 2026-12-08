import { describe, expect, it } from 'vitest';
import {
  numberTicks,
  readRelativeDate,
  relativeAutoTicks,
  relativeDate,
  relativeFormat,
  relativeIntervalTicks,
  relativeOffset,
  relativeUnit,
} from './relative.ts';

// Relative dates (#2850). Dates are local, so each case holds in both gantt zones.
const at = (y: number, m: number, d: number, h = 0): number => new Date(y, m - 1, d, h).getTime();

describe('relativeUnit', () => {
  it('reads the unit of `dateFormat relative <unit>`, singular or plural, day by default', () => {
    expect(relativeUnit('relative month')).toBe('M');
    expect(relativeUnit(' relative  weeks ')).toBe('w');
    expect(relativeUnit('Relative Year')).toBe('y');
    expect(relativeUnit('relative')).toBe('d');
    expect(relativeUnit('relative millisecond')).toBe('ms');
  });

  it('is undefined for every other dateFormat', () => {
    expect(relativeUnit('YYYY-MM-DD')).toBeUndefined();
    expect(relativeUnit('relative fortnight')).toBeUndefined();
    expect(relativeUnit('x')).toBeUndefined();
  });
});

describe('relativeDate and relativeOffset', () => {
  it('count whole units from a fixed local start', () => {
    expect(relativeDate(0, 'M').getTime()).toBe(at(2006, 1, 1));
    expect(relativeDate(18, 'M').getTime()).toBe(at(2007, 7, 1));
    expect(relativeDate(3, 'w').getTime()).toBe(at(2006, 1, 22));
    expect(relativeOffset(at(2007, 7, 1), 'M')).toBe(18);
  });

  it('take a fraction as that share of the next unit', () => {
    // February 2006 has 28 days, so 1.5 months is 14 days into it.
    expect(relativeDate(1.5, 'M').getTime()).toBe(at(2006, 2, 15));
    expect(relativeDate(0.5, 'd').getTime()).toBe(at(2006, 1, 1, 12));
    expect(relativeOffset(at(2006, 2, 15), 'M')).toBe(1.5);
  });

  it('are inverses over months of different lengths', () => {
    for (const offset of [0, 1, 2.25, 13, 35.5]) {
      expect(relativeOffset(relativeDate(offset, 'M').getTime(), 'M')).toBe(offset);
    }
  });
});

describe('readRelativeDate', () => {
  it('reads plain numbers, and nothing else', () => {
    expect(readRelativeDate(' 18 ', 'M')!.getTime()).toBe(at(2007, 7, 1));
    expect(readRelativeDate('2.5', 'd')!.getTime()).toBe(at(2006, 1, 3, 12));
    expect(readRelativeDate('12M', 'M')).toBeUndefined();
    expect(readRelativeDate('after a', 'M')).toBeUndefined();
    expect(readRelativeDate('-1', 'M')).toBeUndefined();
  });

  it('gives null for a number past the year 10000, as v12 rejects such dates', () => {
    expect(readRelativeDate('100000', 'y')).toBeNull();
  });
});

describe('relative axis', () => {
  it('replaces %R with the offset and keeps %% for d3', () => {
    expect(relativeFormat('M%R', at(2007, 7, 1), 'M')).toBe('M18');
    expect(relativeFormat('%R%%', at(2006, 1, 4), 'd')).toBe('3%%');
  });

  it('picks round numbers like d3, and whole ones when there are at least two', () => {
    expect(numberTicks(0, 36, 10)).toEqual([0, 5, 10, 15, 20, 25, 30, 35]);
    expect(numberTicks(0, 1, 10)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);
    const ticks = relativeAutoTicks(at(2006, 1, 1), at(2009, 1, 1), 'M', 10);
    expect(ticks.map((t) => relativeOffset(t, 'M'))).toEqual([0, 5, 10, 15, 20, 25, 30, 35]);
    // Half a day holds one whole number, so the fractional ticks are kept.
    const short = relativeAutoTicks(at(2006, 1, 1), at(2006, 1, 1, 12), 'd', 10);
    expect(short.map((t) => relativeOffset(t, 'd'))).toEqual(
      Array.from({ length: 11 }, (_, i) => i / 20)
    );
  });

  it('places interval ticks every N units counted from the start', () => {
    const ticks = relativeIntervalTicks(at(2006, 1, 1), at(2009, 1, 1), 3, 'M', 10000)!;
    expect(ticks.map((t) => relativeOffset(t, 'M'))).toEqual([
      0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36,
    ]);
    expect(relativeIntervalTicks(at(2006, 1, 1), at(2009, 1, 1), 1, 'd', 100)).toBeUndefined();
  });
});
