import type { StyledTextRun, TextRenderContext } from '../pipeline/types.ts';

export type CellOwner = Omit<StyledTextRun, 'text'>;
export type Mark = NonNullable<TextRenderContext['styleCells']>;

/** Holds draw-order spans until title placement and margin trimming fix the final origin. */
export class CanvasOwnership {
  readonly defaultOwner: CellOwner = { role: 'border' };
  owner = this.defaultOwner;
  label: CellOwner | undefined;
  private readonly spans: Parameters<Mark>[] = [];

  constructor(private readonly emit: Mark) {}

  mark(x: number, y: number, width: number, owner = this.owner): void {
    this.spans.push([x, y, width, owner]);
  }

  finish(left: number, top: number, title: readonly string[], titleMarked = false): void {
    for (const [x, y, width, owner] of this.spans) {
      if (y >= top && (width === 0 ? x >= left : x + width > left))
        this.emit(x - left, y - top + title.length, width, owner);
    }
    if (titleMarked) return;
    for (let y = 0; y < title.length; y++) this.emit(0, y, Infinity, { role: 'label' });
  }
}
