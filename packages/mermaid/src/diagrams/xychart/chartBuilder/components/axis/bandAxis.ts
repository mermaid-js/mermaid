import type { ScaleBand } from 'd3';
import { scaleBand } from 'd3';
import { log } from '../../../../../logger.js';
import type { TextDimensionCalculator } from '../../textDimensionCalculator.js';
import { BaseAxis } from './baseAxis.js';
import type { XYChartAxisThemeConfig, XYChartAxisConfig } from '../../interfaces.js';
import type { AxisBreakMark } from './breaks.js';
import { AXIS_BREAK_GAP, BAND_BREAK_EXTRA_STEPS } from './breaks.js';

export class BandAxis extends BaseAxis {
  private scale: ScaleBand<string>;
  private categories: string[];
  private positions = new Map<string, number>();
  private breakMarks: AxisBreakMark[] = [];

  constructor(
    axisConfig: XYChartAxisConfig,
    axisThemeConfig: XYChartAxisThemeConfig,
    categories: string[],
    title: string,
    textDimensionCalculator: TextDimensionCalculator,
    private breaks: number[] = []
  ) {
    super(axisConfig, title, textDimensionCalculator, axisThemeConfig);
    this.categories = categories;
    this.scale = scaleBand().domain(this.categories).range(this.getRange());
  }

  setRange(range: [number, number]): void {
    super.setRange(range);
  }

  recalculateScale(): void {
    this.scale = scaleBand()
      .domain(this.categories)
      .range(this.getRange())
      .paddingInner(1)
      .paddingOuter(0)
      .align(0.5);
    log.trace('BandAxis axis final categories, range: ', this.categories, this.getRange());
    this.recalculateBreakPositions();
  }

  private breaksBefore(index: number): number {
    return this.breaks.filter((b) => b <= index).length;
  }

  private getStepCount(): number {
    return Math.max(1, this.categories.length - 1 + this.breaks.length * BAND_BREAK_EXTRA_STEPS);
  }

  private recalculateBreakPositions(): void {
    this.positions = new Map();
    this.breakMarks = [];
    if (this.breaks.length === 0) {
      return;
    }
    const [start, end] = this.getRange();
    const step = (end - start) / this.getStepCount();
    const positionAt = (index: number) =>
      start + step * (index + this.breaksBefore(index) * BAND_BREAK_EXTRA_STEPS);
    this.categories.forEach((category, index) => {
      if (!this.positions.has(category)) {
        this.positions.set(category, positionAt(index));
      }
    });
    this.breakMarks = this.breaks.map((b) => ({
      center: (positionAt(b - 1) + positionAt(b)) / 2,
      size: AXIS_BREAK_GAP,
    }));
  }

  getTickValues(): (string | number)[] {
    return this.categories;
  }

  getTickDistance(): number {
    if (this.breaks.length === 0) {
      return super.getTickDistance();
    }
    const [start, end] = this.getRange();
    return (
      Math.abs(end - start) / (this.categories.length + this.breaks.length * BAND_BREAK_EXTRA_STEPS)
    );
  }

  getScaleValue(value: string): number {
    if (this.breaks.length > 0) {
      return this.positions.get(value) ?? this.getRange()[0];
    }
    return this.scale(value) ?? this.getRange()[0];
  }

  getBreaks(): AxisBreakMark[] {
    return this.breakMarks;
  }
}
