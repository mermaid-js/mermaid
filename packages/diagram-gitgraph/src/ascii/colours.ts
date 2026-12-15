import type { Canvas } from '@mermaid-js/core/ascii';
import type { StyledTextRun, TextRenderContext, TextRole } from '@mermaid-js/core';
import { checkColor, type Paint, type CheckedStyle } from '@mermaid-js/core/svg';
import type { GitLayout } from '../layout/types.ts';
import type { GitModel } from '../model.ts';
import { textInk, TextColours } from '@mermaid-js/shared/ascii/labels';
import { chartColor } from '@mermaid-js/shared/ascii/chart';
import { paints } from '../render/paint.ts';

export type Owner = Omit<StyledTextRun, 'text'>;

export type GitOwners = (role: TextRole, series: number) => Owner;

const unset = checkColor('currentColor')!;
const literal = (paint: Paint): string | undefined =>
  paint === unset || paint === 'none' ? undefined : paint;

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

/** Collect theme colors from the same lane/commit roles the rich drawing paints. */
function warnPlainColors(
  ctx: TextRenderContext,
  model: GitModel,
  layout: GitLayout,
  colours: TextColours
): void {
  const owners = gitOwners(ctx);
  for (const lane of layout.lanes) {
    if (owners('axis', lane.index).style) colours.lose(model.branches[lane.index]?.astId);
  }
  const targets = new Set(layout.arrows.map((arrow) => arrow.to));
  for (const commit of layout.commits) {
    const { lane, ast } = commit;
    if (
      owners('series', lane).style ||
      owners('label', lane).style ||
      (targets.has(commit.id) && owners('connector', lane).style)
    )
      colours.lose(ast);
  }
}

/** The GitGraph SVG title uses textColor. Keep its warnings grouped with the diagram colours. */
export function titleColours(
  ctx: TextRenderContext,
  model: GitModel,
  layout: GitLayout
): CheckedStyle | undefined {
  if (!ctx.config.themeVariables) return undefined;
  const colours = new TextColours(ctx);
  if (!ctx.styleCells) warnPlainColors(ctx, model, layout, colours);
  let titleAst: string | undefined;
  for (const node of ctx.ast?.children ?? [])
    if (node.type === 'Title') titleAst = 'text' in node && node.text ? node.id : undefined;
  const ink = model.title && colours.theme('textColor', titleAst);
  colours.finish();
  const fill = ink && checkColor(ink);
  return fill ? { shape: {}, text: { fill } } : undefined;
}
