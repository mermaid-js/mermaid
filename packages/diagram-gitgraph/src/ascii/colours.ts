import type { Canvas } from '@mermaid-js/core/ascii';
import type { StyledTextRun, TextRenderContext, TextRole } from '@mermaid-js/core';
import { checkColor, type Paint } from '@mermaid-js/core/svg';
import { textInk } from '@mermaid-js/shared/ascii/labels';
import { chartColor } from '@mermaid-js/shared/ascii/chart';
import { paints } from '../render/paint.ts';

export type Owner = Omit<StyledTextRun, 'text'>;

export type GitOwners = (role: TextRole, series: number) => Owner;

const unset = checkColor('currentColor')!;
const literal = (paint: Paint): string | undefined => (paint === unset ? undefined : paint);

/** Apply the SVG paint selector with the same palette lengths; only author colours have terminal ink. */
export function gitOwners(ctx: TextRenderContext): GitOwners {
  if (!ctx.config.themeVariables) return (role, series) => ({ role, series });
  const color = (name: string) => checkColor(chartColor(ctx, name) ?? '') ?? unset;
  const resolved = paints(ctx, false, {
    color,
    palette: (name) => ctx.theme.palette(name).map((_, i) => color(name + i)),
  });
  return (role, series) => {
    const lane = resolved.lane(resolved.slot(series));
    let foreground = literal(lane.ink);
    let background: string | undefined;
    if (role === 'axis') {
      foreground = literal(lane.name);
      background = literal(lane.box.fill);
    } else if (role === 'label') {
      foreground = literal(resolved.commitLabel.text);
      background = literal(resolved.commitLabel.fill);
    } else if (role === 'connector') {
      foreground = literal(resolved.line.stroke) ?? foreground;
    }
    return { role, series, ...textInk(foreground, background) };
  };
}

export function own(
  canvas: Canvas,
  owners: GitOwners | undefined,
  role: TextRole,
  lane: number
): void {
  if (canvas.ownership && owners) canvas.ownership.owner = owners(role, lane);
}
