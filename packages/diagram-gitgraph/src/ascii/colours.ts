import type { Canvas } from '@mermaid-js/core/ascii';
import type { StyledTextRun, TextRenderContext, TextRole } from '@mermaid-js/core';
import { chartColor } from '@mermaid-js/shared/ascii/chart';
import { paints } from '../render/paint.ts';

export type Owner = Omit<StyledTextRun, 'text'>;

export function gitOwners(ctx: TextRenderContext) {
  const palette = paints(ctx, false);
  return (role: TextRole, series: number): Owner => {
    const slot = palette.slot(series);
    const branch = chartColor(ctx, 'git' + slot);
    let foreground = branch;
    let background: string | undefined;
    if (role === 'axis') {
      foreground = chartColor(ctx, 'gitBranchLabel' + slot) ?? branch;
      background = chartColor(ctx, 'gitBranchLabelBkg' + slot);
    } else if (role === 'label') {
      foreground = chartColor(ctx, 'commitLabelColor');
      background = chartColor(ctx, 'commitLabelBackground');
    }
    return {
      role,
      series,
      ...(foreground || background
        ? { style: { ...(foreground && { foreground }), ...(background && { background }) } }
        : {}),
    };
  };
}

export type GitOwners = ReturnType<typeof gitOwners>;

export function own(
  canvas: Canvas,
  owners: GitOwners | undefined,
  role: TextRole,
  lane: number
): void {
  if (canvas.ownership && owners) canvas.ownership.owner = owners(role, lane);
}
