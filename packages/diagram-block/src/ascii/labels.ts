import { cellWidth, type Canvas } from '@mermaid-js/core/ascii';
import type { CheckedStyle } from '@mermaid-js/core/svg';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import { runCellWidths } from '@mermaid-js/shared/ascii/labels';
import { ownerFor } from '@mermaid-js/shared/ascii/styles';

export interface LabelAt {
  readonly x: number;
  readonly y: number;
  readonly width: number;
}

/** Map measured runs to a trimmed label. Frames and edges join the trimmed lines with a space. */
export function ownLabel(
  canvas: Canvas,
  at: LabelAt,
  lines: MeasuredLabel['lines'] | undefined,
  style?: CheckedStyle
): void {
  const sink = canvas.ownership;
  if (!sink) return;
  sink.mark(at.x, at.y, at.width, ownerFor('label', style));
  let col = at.x;
  for (const runs of lines ?? []) {
    const raw = runs.map((r) => r.text).join('');
    const lead = cellWidth(raw) - cellWidth(raw.trimStart());
    const end = Math.min(at.x + at.width, col + cellWidth(raw.trim()));
    let start = col - lead;
    const widths = runCellWidths(runs, raw);
    for (const [i, run] of runs.entries()) {
      const right = start + widths[i]!;
      const left = Math.max(col, start);
      const width = Math.min(end, right) - left;
      if (width > 0) sink.mark(left, at.y, width, ownerFor('label', style, run.style));
      start = right;
    }
    col = end + 1;
    if (col >= at.x + at.width) break;
  }
}
