import type { StyledTextRun, TextRenderContext } from '@mermaid-js/core';
import { Canvas, type CellBudget } from '@mermaid-js/core/ascii';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import { drawLabelLine } from '@mermaid-js/shared/ascii/labels';

/** Legend labels have no common right edge. Each physical row needs only its own cells. */
export class LegendRows {
  private readonly rows: Canvas[] = [];

  constructor(
    readonly start: number,
    private readonly mark: TextRenderContext['styleCells'],
    private readonly budget: CellBudget
  ) {}

  row(y: number): Canvas {
    const index = y - this.start;
    const mark = this.mark;
    return (this.rows[index] ??= new Canvas(
      0,
      1,
      mark && ((x, _row, width, owner) => mark(x, y, width, owner)),
      this.budget
    ));
  }

  label(x: number, y: number, label: MeasuredLabel, style: StyledTextRun['style']): number {
    for (const [i, runs] of label.lines.entries()) {
      const row = this.row(y + i);
      const owners = row.ownership;
      drawLabelLine(row, x + (label.indents[i] ?? 0), 0, runs, {
        mark: owners?.mark.bind(owners),
        style,
      });
    }
    return Math.max(1, label.lines.length);
  }

  toString(): string {
    return this.rows
      .map((row) => {
        row.ownership?.finish(0, 0, []);
        return row.toString();
      })
      .join('\n');
  }
}
