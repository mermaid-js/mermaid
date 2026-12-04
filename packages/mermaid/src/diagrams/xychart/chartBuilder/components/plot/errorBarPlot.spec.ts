import { describe, expect, it } from 'vitest';
import type { BarPlotData, LinePlotData } from '../../interfaces.js';
import type { Axis } from '../axis/index.js';
import { ErrorBarPlot } from './errorBarPlot.js';

function fakeAxis(scale: (v: string | number) => number, tick = 100, outerPadding = 50): Axis {
  return {
    getScaleValue: scale,
    getTickDistance: () => tick,
    getAxisOuterPadding: () => outerPadding,
  } as unknown as Axis;
}

const xAxis = fakeAxis((v) => ({ a: 100, b: 200, c: 300 })[v as 'a' | 'b' | 'c']);
const yAxis = fakeAxis((v) => 500 - Number(v) * 10);

const barData: BarPlotData = {
  type: 'bar',
  title: 'p50',
  fill: '#abc',
  data: [
    ['a', 10],
    ['b', 20],
  ],
  errorBars: [
    { lower: 8, upper: 12 },
    { lower: 15, upper: 26 },
  ],
};

describe('ErrorBarPlot', () => {
  it('draws a stem and two caps per point for a vertical chart', () => {
    const [elem] = new ErrorBarPlot(
      barData,
      xAxis,
      yAxis,
      'vertical',
      2,
      '#111'
    ).getDrawableElement();

    expect(elem.type).toBe('path');
    expect(elem.groupTexts).toEqual(['plot', 'error-bar-plot-2']);
    if (elem.type !== 'path') {
      throw new Error('expected a path element');
    }
    expect(elem.data).toHaveLength(2);
    expect(elem.data[0].path).toBe('M100,420L100,380M85,420L115,420M85,380L115,380');
    expect(elem.data[1].path).toBe('M200,350L200,240M185,350L215,350M185,240L215,240');
  });

  it('draws horizontal whiskers when the chart is horizontal', () => {
    const [elem] = new ErrorBarPlot(
      barData,
      xAxis,
      fakeAxis((v) => 50 + Number(v) * 10),
      'horizontal',
      0,
      '#111'
    ).getDrawableElement();
    if (elem.type !== 'path') {
      throw new Error('expected a path element');
    }
    expect(elem.data[0].path).toBe('M130,100L170,100M130,85L130,115M170,85L170,115');
  });

  it('exposes the values as data attributes and a class for inspection', () => {
    const [elem] = new ErrorBarPlot(
      barData,
      xAxis,
      yAxis,
      'vertical',
      3,
      '#111'
    ).getDrawableElement();
    if (elem.type !== 'path') {
      throw new Error('expected a path element');
    }
    expect(elem.data[1]).toMatchObject({
      className: 'error-bar',
      strokeFill: '#111',
      strokeWidth: 1.5,
      dataAttributes: { series: 3, index: 1, value: 20, lower: 15, upper: 26, category: 'b' },
    });
  });

  it('limits the cap width on very wide bands', () => {
    const wide = fakeAxis((v) => ({ a: 100, b: 200, c: 300 })[v as 'a' | 'b' | 'c'], 1000, 1000);
    const [elem] = new ErrorBarPlot(
      barData,
      wide,
      yAxis,
      'vertical',
      0,
      '#111'
    ).getDrawableElement();
    if (elem.type !== 'path') {
      throw new Error('expected a path element');
    }
    expect(elem.data[0].path).toBe('M100,420L100,380M84,420L116,420M84,380L116,380');
  });

  it('works for line series and returns nothing without error bars', () => {
    const line: LinePlotData = {
      type: 'line',
      title: '',
      strokeFill: '#000',
      strokeWidth: 2,
      data: [['a', 10]],
      errorBars: [{ lower: 10, upper: 10 }],
    };
    const [elem] = new ErrorBarPlot(line, xAxis, yAxis, 'vertical', 0, '#111').getDrawableElement();
    if (elem.type !== 'path') {
      throw new Error('expected a path element');
    }
    expect(elem.data[0].path).toBe('M100,400L100,400M85,400L115,400M85,400L115,400');

    const none = { ...line, errorBars: undefined };
    expect(
      new ErrorBarPlot(none, xAxis, yAxis, 'vertical', 0, '#111').getDrawableElement()
    ).toEqual([]);
  });
});
