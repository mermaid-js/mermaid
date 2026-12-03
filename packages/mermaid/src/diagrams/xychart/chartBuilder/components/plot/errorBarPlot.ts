import type {
  BarPlotData,
  DrawableElem,
  LinePlotData,
  PathElem,
  XYChartConfig,
} from '../../interfaces.js';
import type { Axis } from '../axis/index.js';

const CAP_RATIO = 0.15;
const MAX_CAP_HALF_WIDTH = 16;
const ERROR_BAR_STROKE_WIDTH = 1.5;

export class ErrorBarPlot {
  constructor(
    private plotData: BarPlotData | LinePlotData,
    private xAxis: Axis,
    private yAxis: Axis,
    private orientation: XYChartConfig['chartOrientation'],
    private plotIndex: number,
    private color: string
  ) {}

  getDrawableElement(): DrawableElem[] {
    const { errorBars } = this.plotData;
    if (!errorBars || errorBars.length === 0) {
      return [];
    }
    const band = Math.min(this.xAxis.getAxisOuterPadding() * 2, this.xAxis.getTickDistance());
    const cap = Math.min(band * CAP_RATIO, MAX_CAP_HALF_WIDTH);
    const horizontal = this.orientation === 'horizontal';

    const data: PathElem[] = errorBars.map((bounds, index) => {
      const [category, value] = this.plotData.data[index];
      const center = this.xAxis.getScaleValue(category);
      const low = this.yAxis.getScaleValue(bounds.lower);
      const high = this.yAxis.getScaleValue(bounds.upper);
      const path = horizontal
        ? `M${low},${center}L${high},${center}M${low},${center - cap}L${low},${center + cap}M${high},${center - cap}L${high},${center + cap}`
        : `M${center},${low}L${center},${high}M${center - cap},${low}L${center + cap},${low}M${center - cap},${high}L${center + cap},${high}`;
      return {
        path,
        strokeFill: this.color,
        strokeWidth: ERROR_BAR_STROKE_WIDTH,
        className: 'error-bar',
        dataAttributes: {
          series: this.plotIndex,
          index,
          category,
          value,
          lower: bounds.lower,
          upper: bounds.upper,
        },
      };
    });

    return [
      {
        groupTexts: ['plot', `error-bar-plot-${this.plotIndex}`],
        type: 'path',
        data,
      },
    ];
  }
}
