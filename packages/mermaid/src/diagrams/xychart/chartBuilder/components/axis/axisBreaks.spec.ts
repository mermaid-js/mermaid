import { describe, expect, it } from 'vitest';
import defaultConfig from '../../../../../defaultConfig.js';
import themes from '../../../../../themes/index.js';
import type { SVGGroup } from '../../../../../diagram-api/types.js';
import { XYChartBuilder } from '../../index.js';
import type {
  DrawableElem,
  XYChartAxisConfig,
  XYChartAxisThemeConfig,
  XYChartConfig,
  XYChartData,
  XYChartThemeConfig,
} from '../../interfaces.js';
import type { TextDimensionCalculator } from '../../textDimensionCalculator.js';
import { BandAxis } from './bandAxis.js';
import { AXIS_BREAK_GAP, normalizeLinearBreaks } from './breaks.js';
import { LinearAxis } from './linearAxis.js';

const textDimensionCalculator: TextDimensionCalculator = {
  getMaxDimension: (texts, fontSize) => ({
    width: Math.max(...texts.map((text) => text.length)) * fontSize,
    height: fontSize,
  }),
};

const axisConfig: XYChartAxisConfig = {
  ...(defaultConfig.xyChart as XYChartConfig).xAxis,
  showLabel: false,
  showTick: false,
  showTitle: false,
  showAxisLine: true,
};

const axisThemeConfig: XYChartAxisThemeConfig = {
  titleColor: '#111',
  labelColor: '#222',
  tickColor: '#333',
  axisLineColor: '#444',
};

describe('normalizeLinearBreaks', () => {
  it('returns an empty list when no breaks are given', () => {
    expect(normalizeLinearBreaks(0, 100, [])).toEqual([]);
  });

  it('keeps valid ascending breaks', () => {
    expect(
      normalizeLinearBreaks(0, 100, [
        { from: 10, to: 20 },
        { from: 30, to: 90 },
      ])
    ).toEqual([
      { from: 10, to: 20 },
      { from: 30, to: 90 },
    ]);
  });

  it.each([
    ['from equal to to', [{ from: 10, to: 10 }]],
    ['from greater than to', [{ from: 20, to: 10 }]],
    ['starting at the axis minimum', [{ from: 0, to: 10 }]],
    ['ending at the axis maximum', [{ from: 90, to: 100 }]],
    ['below the axis minimum', [{ from: -5, to: 10 }]],
    ['above the axis maximum', [{ from: 90, to: 120 }]],
    [
      'overlapping',
      [
        { from: 10, to: 50 },
        { from: 40, to: 60 },
      ],
    ],
    [
      'touching',
      [
        { from: 10, to: 50 },
        { from: 50, to: 60 },
      ],
    ],
    [
      'out of order',
      [
        { from: 60, to: 70 },
        { from: 10, to: 20 },
      ],
    ],
    ['not finite', [{ from: Number.NaN, to: 20 }]],
  ])('throws for breaks that are %s', (_name, breaks) => {
    expect(() => normalizeLinearBreaks(0, 100, breaks)).toThrow(/axis break/i);
  });
});

describe('LinearAxis with breaks', () => {
  const makeAxis = (position: 'left' | 'bottom') => {
    const axis = new LinearAxis(
      axisConfig,
      axisThemeConfig,
      [0, 600],
      '',
      textDimensionCalculator,
      [{ from: 20, to: 500 }]
    );
    axis.setAxisPosition(position);
    axis.setRange([0, 300]);
    return axis;
  };

  it('maps the axis minimum and maximum to the range ends on a left axis', () => {
    const axis = makeAxis('left');
    expect(axis.getScaleValue(0)).toBeCloseTo(300);
    expect(axis.getScaleValue(600)).toBeCloseTo(0);
  });

  it('maps the axis minimum and maximum to the range ends on a bottom axis', () => {
    const axis = makeAxis('bottom');
    expect(axis.getScaleValue(0)).toBeCloseTo(0);
    expect(axis.getScaleValue(600)).toBeCloseTo(300);
  });

  it('leaves exactly AXIS_BREAK_GAP pixels between the two sides of a break', () => {
    const left = makeAxis('left');
    expect(left.getScaleValue(20) - left.getScaleValue(500)).toBeCloseTo(AXIS_BREAK_GAP);
    const bottom = makeAxis('bottom');
    expect(bottom.getScaleValue(500) - bottom.getScaleValue(20)).toBeCloseTo(AXIS_BREAK_GAP);
  });

  it('shares the remaining length between segments in proportion to their span', () => {
    const axis = makeAxis('bottom');
    const perUnit = (300 - AXIS_BREAK_GAP) / (20 + 100);
    expect(axis.getScaleValue(20) - axis.getScaleValue(0)).toBeCloseTo(20 * perUnit);
    expect(axis.getScaleValue(600) - axis.getScaleValue(500)).toBeCloseTo(100 * perUnit);
    expect(axis.getScaleValue(550) - axis.getScaleValue(500)).toBeCloseTo(50 * perUnit);
  });

  it('is monotonic across the break', () => {
    const axis = makeAxis('bottom');
    const values = [0, 10, 20, 100, 499, 500, 550, 600].map((v) => axis.getScaleValue(v));
    for (let i = 1; i < values.length; i++) {
      expect(values[i]).toBeGreaterThanOrEqual(values[i - 1]);
    }
  });

  it('does not produce ticks inside a break and keeps the break edges as ticks', () => {
    const ticks = makeAxis('bottom').getTickValues() as number[];
    expect(ticks.filter((t) => t > 20 && t < 500)).toEqual([]);
    expect(ticks).toContain(20);
    expect(ticks).toContain(500);
    expect(ticks).toContain(0);
    expect(ticks).toContain(600);
    expect(new Set(ticks).size).toBe(ticks.length);
  });

  it('reports the pixel centre and size of each break', () => {
    const axis = makeAxis('bottom');
    expect(axis.getBreaks()).toHaveLength(1);
    const [brk] = axis.getBreaks();
    expect(brk.size).toBeCloseTo(AXIS_BREAK_GAP);
    expect(brk.center).toBeCloseTo((axis.getScaleValue(20) + axis.getScaleValue(500)) / 2);
  });

  it('behaves exactly like a plain linear axis when there are no breaks', () => {
    const plain = new LinearAxis(
      axisConfig,
      axisThemeConfig,
      [0, 600],
      '',
      textDimensionCalculator
    );
    const explicit = new LinearAxis(
      axisConfig,
      axisThemeConfig,
      [0, 600],
      '',
      textDimensionCalculator,
      []
    );
    for (const axis of [plain, explicit]) {
      axis.setAxisPosition('left');
      axis.setRange([0, 300]);
    }
    expect(plain.getScaleValue(300)).toBeCloseTo(150);
    expect(explicit.getScaleValue(300)).toBeCloseTo(plain.getScaleValue(300));
    expect(explicit.getTickValues()).toEqual(plain.getTickValues());
    expect(plain.getBreaks()).toEqual([]);
  });

  it('supports several breaks', () => {
    const axis = new LinearAxis(
      axisConfig,
      axisThemeConfig,
      [0, 1000],
      '',
      textDimensionCalculator,
      [
        { from: 10, to: 50 },
        { from: 60, to: 900 },
      ]
    );
    axis.setAxisPosition('bottom');
    axis.setRange([0, 424]);
    expect(axis.getBreaks()).toHaveLength(2);
    expect(axis.getScaleValue(1000)).toBeCloseTo(424);
    expect(axis.getScaleValue(50) - axis.getScaleValue(10)).toBeCloseTo(AXIS_BREAK_GAP);
    expect(axis.getScaleValue(900) - axis.getScaleValue(60)).toBeCloseTo(AXIS_BREAK_GAP);
  });
});

describe('BandAxis with breaks', () => {
  const categories = ['a', 'b', 'c', 'd'];

  it('keeps evenly spaced categories when there are no breaks', () => {
    const axis = new BandAxis(axisConfig, axisThemeConfig, categories, '', textDimensionCalculator);
    axis.setAxisPosition('bottom');
    axis.setRange([0, 300]);
    expect(categories.map((c) => axis.getScaleValue(c))).toEqual([0, 100, 200, 300]);
    expect(axis.getBreaks()).toEqual([]);
  });

  it('adds one extra step of space at a break', () => {
    const axis = new BandAxis(
      axisConfig,
      axisThemeConfig,
      categories,
      '',
      textDimensionCalculator,
      [2]
    );
    axis.setAxisPosition('bottom');
    axis.setRange([0, 300]);
    expect(categories.map((c) => axis.getScaleValue(c))).toEqual([0, 75, 225, 300]);
  });

  it('centres the break between the two neighbouring categories', () => {
    const axis = new BandAxis(
      axisConfig,
      axisThemeConfig,
      categories,
      '',
      textDimensionCalculator,
      [2]
    );
    axis.setAxisPosition('bottom');
    axis.setRange([0, 300]);
    expect(axis.getBreaks()).toEqual([{ center: 150, size: AXIS_BREAK_GAP }]);
  });

  it('supports several breaks', () => {
    const axis = new BandAxis(
      axisConfig,
      axisThemeConfig,
      ['a', 'b', 'c', 'd', 'e'],
      '',
      textDimensionCalculator,
      [1, 3]
    );
    axis.setAxisPosition('bottom');
    axis.setRange([0, 600]);
    const positions = ['a', 'b', 'c', 'd', 'e'].map((c) => axis.getScaleValue(c));
    expect(positions).toEqual([0, 200, 300, 500, 600]);
    expect(axis.getBreaks().map((b) => b.center)).toEqual([100, 400]);
  });

  it('uses the first occurrence for duplicate category labels, like a band scale', () => {
    const axis = new BandAxis(
      axisConfig,
      axisThemeConfig,
      ['a', 'b', 'a'],
      '',
      textDimensionCalculator
    );
    axis.setAxisPosition('bottom');
    axis.setRange([0, 200]);
    expect(axis.getScaleValue('a')).toBe(0);
  });

  it('returns the range start for unknown categories', () => {
    const axis = new BandAxis(
      axisConfig,
      axisThemeConfig,
      categories,
      '',
      textDimensionCalculator,
      [2]
    );
    axis.setAxisPosition('bottom');
    axis.setRange([10, 310]);
    expect(axis.getScaleValue('missing')).toBe(10);
  });

  it('shrinks the tick distance used for bar widths so bars cannot overlap across a break', () => {
    const plain = new BandAxis(
      axisConfig,
      axisThemeConfig,
      categories,
      '',
      textDimensionCalculator
    );
    const broken = new BandAxis(
      axisConfig,
      axisThemeConfig,
      categories,
      '',
      textDimensionCalculator,
      [2]
    );
    for (const axis of [plain, broken]) {
      axis.setAxisPosition('bottom');
      axis.setRange([0, 400]);
    }
    expect(broken.getTickDistance()).toBeLessThan(plain.getTickDistance());
    expect(broken.getTickDistance()).toBeLessThanOrEqual(400 / 5);
  });
});

describe('axis break drawing', () => {
  const chartConfig = defaultConfig.xyChart as XYChartConfig;
  const chartThemeConfig = themes.default.getThemeVariables().xyChart as XYChartThemeConfig;

  const build = (xAxis: XYChartData['xAxis'], yAxis: XYChartData['yAxis']): DrawableElem[] =>
    XYChartBuilder.build(
      chartConfig,
      {
        title: '',
        xAxis,
        yAxis,
        plots: [
          {
            type: 'line',
            title: '',
            strokeFill: '#f00',
            strokeWidth: 2,
            data: [
              ['a', 1],
              ['b', 2],
              ['c', 3],
            ],
          },
        ],
      },
      chartThemeConfig,
      undefined as unknown as SVGGroup
    );

  const group = (elems: DrawableElem[], ...texts: string[]) =>
    elems.filter((e) => texts.every((t) => e.groupTexts.includes(t)));

  it('draws no break glyphs when no axis has a break', () => {
    const elems = build(
      { type: 'band', title: '', categories: ['a', 'b', 'c'] },
      { type: 'linear', title: '', min: 0, max: 10 }
    );
    expect(group(elems, 'axis-break')).toEqual([]);
  });

  it('draws two slanted strokes per break on the bottom axis', () => {
    const elems = build(
      { type: 'band', title: '', categories: ['a', 'b', 'c'], breaks: [1] },
      { type: 'linear', title: '', min: 0, max: 10 }
    );
    const glyphs = group(elems, 'bottom-axis', 'axis-break');
    expect(glyphs).toHaveLength(1);
    expect(glyphs[0].type).toBe('path');
    expect(glyphs[0].data).toHaveLength(2);
  });

  it('draws two slanted strokes per break on the left axis', () => {
    const elems = build(
      { type: 'band', title: '', categories: ['a', 'b', 'c'] },
      { type: 'linear', title: '', min: 0, max: 600, breaks: [{ from: 20, to: 500 }] }
    );
    const glyphs = group(elems, 'left-axis', 'axis-break');
    expect(glyphs).toHaveLength(1);
    expect(glyphs[0].data).toHaveLength(2);
  });

  it('splits the axis line so that it is not drawn across the break', () => {
    const elems = build(
      { type: 'band', title: '', categories: ['a', 'b', 'c'], breaks: [1] },
      { type: 'linear', title: '', min: 0, max: 10 }
    );
    const [line] = group(elems, 'bottom-axis', 'axis-line');
    expect(line.data).toHaveLength(2);
  });

  it('keeps a single axis line segment when there is no break', () => {
    const elems = build(
      { type: 'band', title: '', categories: ['a', 'b', 'c'] },
      { type: 'linear', title: '', min: 0, max: 10 }
    );
    const [line] = group(elems, 'bottom-axis', 'axis-line');
    expect(line.data).toHaveLength(1);
  });

  it('does not label the break itself', () => {
    const elems = build(
      { type: 'band', title: '', categories: ['a', 'b', 'c'], breaks: [1] },
      { type: 'linear', title: '', min: 0, max: 10 }
    );
    const [labels] = group(elems, 'bottom-axis', 'label');
    expect((labels.data as { text: string }[]).map((l) => l.text)).toEqual(['a', 'b', 'c']);
  });
});
