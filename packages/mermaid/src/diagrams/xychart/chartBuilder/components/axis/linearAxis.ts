import type { ScaleLinear } from 'd3';
import { scaleLinear, ticks as d3Ticks } from 'd3';
import type { TextDimensionCalculator } from '../../textDimensionCalculator.js';
import { BaseAxis } from './baseAxis.js';
import type { AxisBreak, XYChartAxisThemeConfig, XYChartAxisConfig } from '../../interfaces.js';
import type { AxisBreakMark } from './breaks.js';
import { AXIS_BREAK_GAP } from './breaks.js';

const DEFAULT_TICK_COUNT = 10;

export class LinearAxis extends BaseAxis {
  private scale: ScaleLinear<number, number>;
  private domain: [number, number];

  constructor(
    axisConfig: XYChartAxisConfig,
    axisThemeConfig: XYChartAxisThemeConfig,
    domain: [number, number],
    title: string,
    textDimensionCalculator: TextDimensionCalculator,
    private breaks: AxisBreak[] = []
  ) {
    super(axisConfig, title, textDimensionCalculator, axisThemeConfig);
    this.domain = domain;
    this.scale = scaleLinear().domain(this.domain).range(this.getRange());
  }

  private getSegments(): [number, number][] {
    const [min, max] = this.domain;
    const segments: [number, number][] = [];
    let start = min;
    for (const { from, to } of this.breaks) {
      segments.push([start, from]);
      start = to;
    }
    segments.push([start, max]);
    return segments;
  }

  getTickValues(): (string | number)[] {
    if (this.breaks.length === 0) {
      return this.scale.ticks();
    }
    const segments = this.getSegments();
    const totalSpan = segments.reduce((sum, [a, b]) => sum + (b - a), 0);
    const values = new Set<number>();
    for (const [a, b] of segments) {
      const count = Math.max(2, Math.round((DEFAULT_TICK_COUNT * (b - a)) / totalSpan));
      for (const tick of d3Ticks(a, b, count)) {
        values.add(tick);
      }
      values.add(a);
      values.add(b);
    }
    return [...values].sort((x, y) => x - y);
  }

  recalculateScale(): void {
    if (this.breaks.length === 0) {
      const domain = [...this.domain]; // copy the array so if reverse is called two times it should not cancel the reverse effect
      if (this.axisPosition === 'left') {
        domain.reverse(); // since y-axis in svg start from top
      }
      this.scale = scaleLinear().domain(domain).range(this.getRange());
      return;
    }
    const [start, end] = this.getRange();
    const segments = this.getSegments();
    const totalSpan = segments.reduce((sum, [a, b]) => sum + (b - a), 0);
    const available = Math.max(0, Math.abs(end - start) - this.breaks.length * AXIS_BREAK_GAP);
    const domain: number[] = [];
    const offsets: number[] = [];
    let offset = 0;
    segments.forEach(([a, b], index) => {
      domain.push(a);
      offsets.push(offset);
      offset += (available * (b - a)) / totalSpan;
      domain.push(b);
      offsets.push(offset);
      if (index < this.breaks.length) {
        offset += AXIS_BREAK_GAP;
      }
    });
    const range =
      this.axisPosition === 'left' ? offsets.map((o) => end - o) : offsets.map((o) => start + o);
    this.scale = scaleLinear().domain(domain).range(range);
  }

  getScaleValue(value: number): number {
    return this.scale(value);
  }

  getBreaks(): AxisBreakMark[] {
    return this.breaks.map(({ from, to }) => ({
      center: (this.scale(from) + this.scale(to)) / 2,
      size: AXIS_BREAK_GAP,
    }));
  }
}
