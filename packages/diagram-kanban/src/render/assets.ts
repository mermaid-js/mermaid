/**
 * Card and column icons (D291, D292, D293, D297, D299, D816 amending D376). A reference in a
 * D297 form is asked for as a glyph (`RenderContext.icon`) by the name `kanbanIconName` gives
 * it, fitted to the layout's square slot and painted in `textColor`. While its pack is still
 * loading in a placeholder render (`'pending'`, D299) the slot stays empty, quietly. Otherwise,
 * when no glyph is drawn (not a D297 form, no icons extension, none handles it, or the
 * extension reported it unresolved as `null` and warned itself per D291), v12's unknown-icon
 * `?` square (`@mermaid-js/shared/svg/unknown-icon`) fills the slot; every icon no extension
 * warned about joins the render's one `ICON_NOT_RENDERED`.
 */
import {
  scale,
  transforms,
  translate,
  writeFragment,
  type Paint,
  type SvgWriter,
} from '@mermaid-js/core/svg';
import { UNKNOWN_ICON_SIZE, unknownIcon } from '@mermaid-js/shared/svg/unknown-icon';
import { kanbanIconName } from '../icons.ts';
import type { KanbanIconSlot } from '../layout/index.ts';
import type { KanbanRenderContext } from './context.ts';

export const ICON_NOT_RENDERED = 'ICON_NOT_RENDERED';

/** How many references the warning names, and how long each may be (as mindmap and treeView). */
const LISTED = 8;
const LONGEST = 60;

/** v12's unknown-icon glyph, scaled from its 80 px square to the slot's `size`. */
function unknown(size: number) {
  const glyph = unknownIcon();
  return {
    ...glyph,
    attrs: { ...glyph.attrs, transform: transforms(scale(size / UNKNOWN_ICON_SIZE)) },
  };
}

/**
 * Draws `icon` at its layout slot: the resolved glyph, nothing (pack loading, `'pending'`), or
 * the `?` fallback square. True when the fallback was drawn and no extension warned about it.
 */
export function drawIcon(
  w: SvgWriter,
  ctx: KanbanRenderContext,
  icon: KanbanIconSlot,
  paint: Paint
): boolean {
  const name = kanbanIconName(icon.reference);
  const glyph =
    name === undefined ? undefined : ctx.icon?.(name, icon.width, { paint, pending: true });
  // Placeholder render while the pack loads (D294, D299): leave the slot empty, quietly.
  if (glyph === 'pending') return false;
  w.open('g', { class: 'kanban-icon', transform: translate(icon.x, icon.y) });
  if (glyph) writeFragment(w, glyph);
  else writeFragment(w, unknown(icon.width));
  w.close();
  return glyph === undefined;
}

/**
 * The render's one `ICON_NOT_RENDERED` for references that no extension warned about, routed
 * through `ctx.inline.warn` when present so label and item icons deduplicate to one warning.
 */
export function iconsNotRendered(ctx: KanbanRenderContext, references: readonly string[]): void {
  const quoted = references
    .slice(0, LISTED)
    .map((r) => JSON.stringify(r.trim().slice(0, LONGEST)))
    .join(', ');
  const more = references.length > LISTED ? ` and ${String(references.length - LISTED)} more` : '';
  const warning = {
    code: ICON_NOT_RENDERED,
    message: ctx.icon
      ? `Icons not rendered: ${quoted}${more}. Kanban icons no icons extension draws, or not written as pack:name or "<pack> <pack>-<name>", are drawn as a "?" square.`
      : `Icons are not rendered without an icons extension: ${quoted}${more}. Kanban icons are drawn as a "?" square.`,
  };
  if (ctx.inline) ctx.inline.warn(warning);
  else ctx.warn(warning);
}
