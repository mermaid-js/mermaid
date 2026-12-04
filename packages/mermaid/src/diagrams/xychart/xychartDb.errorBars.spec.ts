import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import db from './xychartDb.js';

function pts(...values: number[]) {
  return values.map((v) => ({ value: v, label: '' }));
}

const bands = ['a', 'b', 'c'].map((text) => ({ type: 'text' as const, text }));

describe('xychartDb error bars', () => {
  beforeEach(() => {
    db.clear();
  });

  afterEach(() => {
    db.clear();
  });

  it('stores margins as symmetric bounds on the preceding series', () => {
    db.setXAxisBand(bands);
    db.setBarData({ type: 'text', text: 'p50' }, pts(10, 20, 30));
    db.setErrorBars([{ margin: 1 }, { margin: 2.5 }, { margin: 0 }]);

    expect(db.getXYChartData().plots[0].errorBars).toEqual([
      { lower: 9, upper: 11 },
      { lower: 17.5, upper: 22.5 },
      { lower: 30, upper: 30 },
    ]);
  });

  it('stores absolute bounds and accepts them mixed with margins', () => {
    db.setXAxisBand(bands);
    db.setLineData({ type: 'text', text: '' }, pts(10, 20, 30));
    db.setErrorBars([{ lower: 8, upper: 12 }, { margin: 3 }, { lower: 30, upper: 35 }]);

    expect(db.getXYChartData().plots[0].errorBars).toEqual([
      { lower: 8, upper: 12 },
      { lower: 17, upper: 23 },
      { lower: 30, upper: 35 },
    ]);
  });

  it('attaches to the most recent series only', () => {
    db.setXAxisBand(bands);
    db.setBarData({ type: 'text', text: 'one' }, pts(1, 2, 3));
    db.setLineData({ type: 'text', text: 'two' }, pts(4, 5, 6));
    db.setErrorBars([{ margin: 1 }, { margin: 1 }, { margin: 1 }]);

    const plots = db.getXYChartData().plots;
    expect(plots[0].errorBars).toBeUndefined();
    expect(plots[1].errorBars).toHaveLength(3);
  });

  it('widens the automatic y-axis range to include the bounds', () => {
    db.setXAxisBand(bands);
    db.setBarData({ type: 'text', text: '' }, pts(10, 20, 30));
    db.setErrorBars([{ lower: 2, upper: 12 }, { margin: 1 }, { lower: 25, upper: 41 }]);

    expect(db.getXYChartData().yAxis).toMatchObject({ type: 'linear', min: 2, max: 41 });
  });

  it('does not change an explicitly set y-axis range', () => {
    db.setXAxisBand(bands);
    db.setYAxisRangeData(0, 50);
    db.setBarData({ type: 'text', text: '' }, pts(10, 20, 30));
    db.setErrorBars([{ margin: 100 }, { margin: 1 }, { margin: 1 }]);

    expect(db.getXYChartData().yAxis).toMatchObject({ min: 0, max: 50 });
  });

  it('works with a linear x-axis', () => {
    db.setXAxisRangeData(1, 3);
    db.setLineData({ type: 'text', text: '' }, pts(1, 2, 3));
    db.setErrorBars([{ margin: 0.5 }, { margin: 0.5 }, { margin: 0.5 }]);

    expect(db.getXYChartData().plots[0].errorBars).toHaveLength(3);
  });

  it('is dropped by clear()', () => {
    db.setXAxisBand(bands);
    db.setBarData({ type: 'text', text: '' }, pts(1, 2, 3));
    db.setErrorBars([{ margin: 1 }, { margin: 1 }, { margin: 1 }]);
    db.clear();
    expect(db.getXYChartData().plots).toEqual([]);
  });

  describe('errors name the series and the offending index', () => {
    beforeEach(() => {
      db.setXAxisBand(bands);
    });

    it('rejects an errorbar with no series before it', () => {
      expect(() => db.setErrorBars([{ margin: 1 }])).toThrow(
        'errorbar must directly follow a bar or line series'
      );
    });

    it('rejects a length mismatch', () => {
      db.setBarData({ type: 'text', text: 'p50' }, pts(1, 2, 3));
      expect(() => db.setErrorBars([{ margin: 1 }, { margin: 1 }])).toThrow(
        "errorbar has 2 values but bar series 'p50' has 3"
      );
    });

    it('describes an untitled series by position', () => {
      db.setLineData({ type: 'text', text: '' }, pts(1, 2, 3));
      expect(() => db.setErrorBars([{ margin: 1 }])).toThrow(
        'errorbar has 1 values but line series #1 has 3'
      );
    });

    it('rejects a negative margin', () => {
      db.setBarData({ type: 'text', text: 'p50' }, pts(1, 2, 3));
      expect(() => db.setErrorBars([{ margin: 1 }, { margin: -1 }, { margin: 1 }])).toThrow(
        "errorbar value 2 for bar series 'p50' has a negative margin (-1)"
      );
    });

    it('rejects lower greater than upper', () => {
      db.setBarData({ type: 'text', text: 'p50' }, pts(1, 2, 3));
      expect(() => db.setErrorBars([{ margin: 1 }, { margin: 1 }, { lower: 5, upper: 3 }])).toThrow(
        "errorbar value 3 for bar series 'p50' has lower bound 5 above upper bound 3"
      );
    });

    it('rejects bounds that do not contain the data value', () => {
      db.setBarData({ type: 'text', text: 'p50' }, pts(10, 20, 30));
      expect(() =>
        db.setErrorBars([{ margin: 1 }, { lower: 21, upper: 25 }, { margin: 1 }])
      ).toThrow("errorbar value 2 for bar series 'p50' [21, 25] does not contain the value 20");
    });

    it('rejects a second errorbar on the same series', () => {
      db.setBarData({ type: 'text', text: 'p50' }, pts(1, 2, 3));
      db.setErrorBars([{ margin: 1 }, { margin: 1 }, { margin: 1 }]);
      expect(() => db.setErrorBars([{ margin: 1 }, { margin: 1 }, { margin: 1 }])).toThrow(
        "bar series 'p50' already has an errorbar"
      );
    });
  });
});
