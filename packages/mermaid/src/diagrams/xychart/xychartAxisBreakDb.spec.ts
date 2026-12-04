import { beforeEach, describe, expect, it } from 'vitest';
import xyChartDb from './xychartDb.js';
import { isBandAxisData, isLinearAxisData } from './chartBuilder/interfaces.js';

const text = (t: string) => ({ text: t, type: 'text' as const });
const brk = { type: 'break' as const };

describe('xychartDb axis breaks', () => {
  beforeEach(() => {
    xyChartDb.clear();
  });

  describe('band axis', () => {
    it('stores categories without the break markers and records break positions', () => {
      xyChartDb.setXAxisBand([text('a'), text('b'), brk, text('c'), text('d')]);
      const axis = xyChartDb.getXYChartData().xAxis;
      expect(isBandAxisData(axis)).toBe(true);
      if (isBandAxisData(axis)) {
        expect(axis.categories).toEqual(['a', 'b', 'c', 'd']);
        expect(axis.breaks).toEqual([2]);
      }
    });

    it('stores several break positions in ascending order', () => {
      xyChartDb.setXAxisBand([text('a'), brk, text('b'), text('c'), brk, text('d')]);
      const axis = xyChartDb.getXYChartData().xAxis;
      if (isBandAxisData(axis)) {
        expect(axis.breaks).toEqual([1, 3]);
      }
    });

    it('ignores leading, trailing and repeated break markers', () => {
      xyChartDb.setXAxisBand([brk, text('a'), brk, brk, text('b'), brk]);
      const axis = xyChartDb.getXYChartData().xAxis;
      if (isBandAxisData(axis)) {
        expect(axis.categories).toEqual(['a', 'b']);
        expect(axis.breaks).toEqual([1]);
      }
    });

    it('stores no breaks for a band axis without break markers', () => {
      xyChartDb.setXAxisBand([text('a'), text('b')]);
      const axis = xyChartDb.getXYChartData().xAxis;
      if (isBandAxisData(axis)) {
        expect(axis.breaks ?? []).toEqual([]);
      }
    });

    it('sanitises category text as before', () => {
      xyChartDb.setXAxisBand([text('<script>x</script>a'), brk, text('b')]);
      const axis = xyChartDb.getXYChartData().xAxis;
      if (isBandAxisData(axis)) {
        expect(axis.categories[0]).not.toContain('<script>');
      }
    });

    it('keeps one data point per category when breaks are present', () => {
      xyChartDb.setXAxisBand([text('a'), text('b'), brk, text('c')]);
      xyChartDb.setLineData(text(''), [
        { value: 1, label: '' },
        { value: 2, label: '' },
        { value: 3, label: '' },
      ]);
      const [plot] = xyChartDb.getXYChartData().plots;
      expect(plot.data).toEqual([
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ]);
    });
  });

  describe('linear axis', () => {
    it('stores breaks on the y axis', () => {
      xyChartDb.setYAxisRangeData(0, 600, [{ from: 20, to: 500 }]);
      const axis = xyChartDb.getXYChartData().yAxis;
      expect(isLinearAxisData(axis)).toBe(true);
      if (isLinearAxisData(axis)) {
        expect(axis.min).toBe(0);
        expect(axis.max).toBe(600);
        expect(axis.breaks).toEqual([{ from: 20, to: 500 }]);
      }
    });

    it('stores breaks on the x axis', () => {
      xyChartDb.setXAxisRangeData(0, 100, [{ from: 10, to: 90 }]);
      const axis = xyChartDb.getXYChartData().xAxis;
      if (isLinearAxisData(axis)) {
        expect(axis.breaks).toEqual([{ from: 10, to: 90 }]);
      }
    });

    it('stores no breaks when none are given', () => {
      xyChartDb.setYAxisRangeData(0, 100);
      const axis = xyChartDb.getXYChartData().yAxis;
      if (isLinearAxisData(axis)) {
        expect(axis.breaks ?? []).toEqual([]);
      }
    });

    it('keeps breaks when the axis title is set before the range', () => {
      xyChartDb.setYAxisTitle(text('Params'));
      xyChartDb.setYAxisRangeData(0, 600, [{ from: 20, to: 500 }]);
      const axis = xyChartDb.getXYChartData().yAxis;
      expect(axis.title).toBe('Params');
      if (isLinearAxisData(axis)) {
        expect(axis.breaks).toHaveLength(1);
      }
    });

    it('throws a descriptive error for breaks outside the axis range', () => {
      expect(() => xyChartDb.setYAxisRangeData(0, 100, [{ from: 50, to: 150 }])).toThrow(
        /axis break/i
      );
    });

    it('throws a descriptive error for overlapping breaks', () => {
      expect(() =>
        xyChartDb.setYAxisRangeData(0, 100, [
          { from: 10, to: 50 },
          { from: 40, to: 60 },
        ])
      ).toThrow(/axis break/i);
    });

    it('throws a descriptive error for an empty break', () => {
      expect(() => xyChartDb.setXAxisRangeData(0, 100, [{ from: 50, to: 50 }])).toThrow(
        /axis break/i
      );
    });
  });

  describe('data on a numeric x axis with breaks', () => {
    const xValues = () => {
      const [plot] = xyChartDb.getXYChartData().plots;
      return plot.data.map(([x]) => Number(x));
    };
    const points = (n: number) => Array.from({ length: n }, (_, i) => ({ value: i, label: '' }));

    it('spaces points over the visible ranges only', () => {
      xyChartDb.setXAxisRangeData(0, 100, [{ from: 10, to: 90 }]);
      xyChartDb.setLineData(text(''), points(5));
      const xs = xValues();
      expect(xs).toHaveLength(5);
      expect(xs[0]).toBe(0);
      expect(xs[xs.length - 1]).toBe(100);
      expect(xs.filter((x) => x > 10 && x < 90)).toEqual([]);
    });

    it('keeps the points evenly spaced in visible length', () => {
      xyChartDb.setXAxisRangeData(0, 100, [{ from: 10, to: 90 }]);
      xyChartDb.setLineData(text(''), points(4));
      const [a, b, c, d] = xValues();
      expect(a).toBeCloseTo(0);
      expect(b).toBeCloseTo(20 / 3);
      expect(c).toBeCloseTo(90 + (40 / 3 - 10));
      expect(d).toBeCloseTo(100);
    });

    it('handles several breaks', () => {
      xyChartDb.setXAxisRangeData(0, 1000, [
        { from: 10, to: 50 },
        { from: 60, to: 900 },
      ]);
      xyChartDb.setBarData(text(''), points(6));
      const xs = xValues();
      expect(xs[0]).toBe(0);
      expect(xs[5]).toBe(1000);
      expect(xs.filter((x) => (x > 10 && x < 50) || (x > 60 && x < 900))).toEqual([]);
      for (let i = 1; i < xs.length; i++) {
        expect(xs[i]).toBeGreaterThan(xs[i - 1]);
      }
    });

    it('places a single point at the axis minimum', () => {
      xyChartDb.setXAxisRangeData(0, 100, [{ from: 10, to: 90 }]);
      xyChartDb.setLineData(text(''), points(1));
      expect(xValues()).toEqual([0]);
    });

    it('keeps the previous even spacing when there are no breaks', () => {
      xyChartDb.setXAxisRangeData(0, 100);
      xyChartDb.setLineData(text(''), points(5));
      expect(xValues()).toEqual([0, 25, 50, 75, 100]);
    });
  });

  it('clear removes breaks', () => {
    xyChartDb.setYAxisRangeData(0, 600, [{ from: 20, to: 500 }]);
    xyChartDb.setXAxisBand([text('a'), brk, text('b')]);
    xyChartDb.clear();
    const { xAxis, yAxis } = xyChartDb.getXYChartData();
    expect(isBandAxisData(xAxis) ? (xAxis.breaks ?? []) : []).toEqual([]);
    expect(isLinearAxisData(yAxis) ? (yAxis.breaks ?? []) : []).toEqual([]);
  });
});
