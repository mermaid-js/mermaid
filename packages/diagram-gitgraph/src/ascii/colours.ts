import type { Canvas } from '@mermaid-js/core/ascii';
import type { StyledTextRun, TextRenderContext, TextRole } from '@mermaid-js/core';
import { checkColor, type Paint, type CheckedStyle } from '@mermaid-js/core/svg';
import type { GitLayout } from '../layout/types.ts';
import type { GitModel } from '../model.ts';
import { authorColour, textInk, TextColours } from '@mermaid-js/shared/ascii/labels';
import { paints } from '../render/paint.ts';

export type Owner = Omit<StyledTextRun, 'text'>;

export type GitOwners = (role: TextRole, series: number) => Owner;

const unset = checkColor('none')!;
const literal = (paint: Paint): string | undefined => (paint === 'none' ? undefined : paint);

/** Apply the SVG paint selector with the same palette lengths; only author colours have terminal ink. */
function ownerSelector(ctx: TextRenderContext, colours: TextColours) {
  const color = (name: string) => checkColor(authorColour(ctx, name) ?? '') ?? unset;
  const resolved = paints(ctx, false, {
    color,
    palette: (name) => ctx.theme.palette(name).map((_, i) => color(name + i)),
  });
  return (role: TextRole, series: number, ast?: string): Owner => {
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
    return {
      role,
      series,
      ...textInk(colours.literal(foreground, ast), colours.literal(background, ast)),
    };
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

// Resolve the SVG title's textColor at the final title declaration.
function titleInk(ctx: TextRenderContext, colours: TextColours): CheckedStyle | undefined {
  let titleAst: string | undefined;
  for (const node of ctx.ast?.children ?? [])
    if (node.type === 'Title') titleAst = 'text' in node && node.text ? node.id : undefined;
  const ink = colours.theme('textColor', titleAst);
  const fill = ink && checkColor(ink);
  return fill ? { shape: {}, text: { fill } } : undefined;
}

/** Resolve each painted role at its originating statement for both drawing and diagnostics. */
export function gitColours(
  ctx: TextRenderContext,
  model: GitModel,
  layout: GitLayout
): {
  owners: GitOwners;
  title?: CheckedStyle;
} {
  const inks: Partial<Record<TextRole, Owner[]>> = {};
  const owners: GitOwners = (role, series) => inks[role]?.[series] ?? { role, series };
  if (!ctx.config.themeVariables) return { owners };
  const colours = new TextColours(ctx);
  const select = ownerSelector(ctx, colours);
  function record(role: TextRole, lane: number, ast?: string): void {
    (inks[role] ??= [])[lane] = select(role, lane, ast);
  }
  for (const lane of layout.lanes) record('axis', lane.index, model.branches[lane.index]?.astId);
  const targets = new Set(layout.arrows.map((arrow) => arrow.to));
  for (const { lane, ast, id } of layout.commits) {
    record('series', lane, ast);
    record('label', lane, ast);
    if (targets.has(id)) record('connector', lane, ast);
  }
  const title = model.title && titleInk(ctx, colours);
  colours.finish();
  return title ? { owners, title } : { owners };
}
