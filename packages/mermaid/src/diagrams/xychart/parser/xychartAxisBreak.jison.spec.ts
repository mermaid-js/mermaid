// @ts-ignore: Jison doesn't  support type.
import { parser } from './xychart.jison';
import type { Mock } from 'vitest';
import { vi } from 'vitest';

const parserFnConstructor = (str: string) => {
  return () => {
    parser.parse(str);
  };
};

const mockDB: Record<string, Mock<any>> = {
  setOrientation: vi.fn(),
  setDiagramTitle: vi.fn(),
  setXAxisTitle: vi.fn(),
  setXAxisRangeData: vi.fn(),
  setXAxisBand: vi.fn(),
  setYAxisTitle: vi.fn(),
  setYAxisRangeData: vi.fn(),
  setLineData: vi.fn(),
  setBarData: vi.fn(),
  setAccTitle: vi.fn(),
  setAccDescription: vi.fn(),
};

function clearMocks() {
  for (const key in mockDB) {
    mockDB[key].mockRestore();
  }
}

const text = (t: string) => ({ text: t, type: 'text' });
const brk = { type: 'break' };

describe('xychart axis break syntax', () => {
  beforeEach(() => {
    parser.yy = mockDB;
    clearMocks();
  });

  describe('band axis', () => {
    it('parses a break marker between quoted categories', () => {
      parserFnConstructor('xychart\nx-axis ["a", "b", //, "c"]\nline [1, 2, 3]')();
      expect(mockDB.setXAxisBand).toHaveBeenCalledWith([text('a'), text('b'), brk, text('c')]);
    });

    it('parses a break marker between unquoted categories', () => {
      parserFnConstructor('xychart\nx-axis [a, b, //, c]\nline [1, 2, 3]')();
      expect(mockDB.setXAxisBand).toHaveBeenCalledWith([text('a'), text('b'), brk, text('c')]);
    });

    it('parses several break markers', () => {
      parserFnConstructor('xychart\nx-axis [a, //, b, //, c]\nline [1, 2, 3]')();
      expect(mockDB.setXAxisBand).toHaveBeenCalledWith([text('a'), brk, text('b'), brk, text('c')]);
    });

    it('parses a break marker with a title and without spaces', () => {
      parserFnConstructor('xychart\nx-axis "Date" [a,//,b]\nline [1, 2]')();
      expect(mockDB.setXAxisTitle).toHaveBeenCalledWith(text('Date'));
      expect(mockDB.setXAxisBand).toHaveBeenCalledWith([text('a'), brk, text('b')]);
    });

    it('parses leading and trailing break markers so that the db can normalise them', () => {
      parserFnConstructor('xychart\nx-axis [//, a, b, //]\nline [1, 2]')();
      expect(mockDB.setXAxisBand).toHaveBeenCalledWith([brk, text('a'), text('b'), brk]);
    });

    it('does not treat // inside a quoted category as a break', () => {
      parserFnConstructor('xychart\nx-axis ["a//b", c]\nline [1, 2]')();
      expect(mockDB.setXAxisBand).toHaveBeenCalledWith([text('a//b'), text('c')]);
    });

    it('does not treat the word break as a break marker', () => {
      parserFnConstructor('xychart\nx-axis [break, c]\nline [1, 2]')();
      expect(mockDB.setXAxisBand).toHaveBeenCalledWith([text('break'), text('c')]);
    });

    it('does not treat ... as a break marker', () => {
      parserFnConstructor('xychart\nx-axis [a, ..., c]\nline [1, 2, 3]')();
      expect(mockDB.setXAxisBand).toHaveBeenCalledWith([text('a'), text('...'), text('c')]);
    });

    it('still parses a band axis without breaks exactly as before', () => {
      parserFnConstructor('xychart\nx-axis [a, b, c]\nline [1, 2, 3]')();
      expect(mockDB.setXAxisBand).toHaveBeenCalledWith([text('a'), text('b'), text('c')]);
    });

    it('throws when a break marker is not separated by commas', () => {
      expect(parserFnConstructor('xychart\nx-axis [a // b]\nline [1, 2]')).toThrow();
    });

    it('parses a lone break marker so that the db can normalise it', () => {
      expect(parserFnConstructor('xychart\nx-axis [//]\nline [1]')).not.toThrow();
      expect(mockDB.setXAxisBand).toHaveBeenCalledWith([brk]);
    });
  });

  describe('linear axis', () => {
    it('parses a y-axis with one break', () => {
      parserFnConstructor('xychart\ny-axis "Params" 0 --> 20 // 500 --> 600\nline [1, 2]')();
      expect(mockDB.setYAxisTitle).toHaveBeenCalledWith(text('Params'));
      expect(mockDB.setYAxisRangeData).toHaveBeenCalledWith(0, 600, [{ from: 20, to: 500 }]);
    });

    it('parses a y-axis with several breaks', () => {
      parserFnConstructor('xychart\ny-axis 0 --> 10 // 50 --> 60 // 900 --> 1000\nline [1, 2]')();
      expect(mockDB.setYAxisRangeData).toHaveBeenCalledWith(0, 1000, [
        { from: 10, to: 50 },
        { from: 60, to: 900 },
      ]);
    });

    it('parses decimals and negatives in break segments', () => {
      parserFnConstructor('xychart\ny-axis -5.5 --> 0.5 // 10 --> 20.25\nline [1, 2]')();
      expect(mockDB.setYAxisRangeData).toHaveBeenCalledWith(-5.5, 20.25, [{ from: 0.5, to: 10 }]);
    });

    it('parses an x-axis range with one break', () => {
      parserFnConstructor('xychart\nx-axis 0 --> 10 // 90 --> 100\nline [1, 2]')();
      expect(mockDB.setXAxisRangeData).toHaveBeenCalledWith(0, 100, [{ from: 10, to: 90 }]);
    });

    it('keeps calling the range setters with two arguments when there is no break', () => {
      parserFnConstructor('xychart\nx-axis 0 --> 10\ny-axis 0 --> 100\nline [1, 2]')();
      expect(mockDB.setXAxisRangeData.mock.calls[0]).toEqual([0, 10]);
      expect(mockDB.setYAxisRangeData.mock.calls[0]).toEqual([0, 100]);
    });

    it('throws when a break is not followed by a range', () => {
      expect(parserFnConstructor('xychart\ny-axis 0 --> 10 //\nline [1]')).toThrow();
    });

    it('throws when the break marker is used without a leading range', () => {
      expect(parserFnConstructor('xychart\ny-axis // 10 --> 20\nline [1]')).toThrow();
    });
  });
});
