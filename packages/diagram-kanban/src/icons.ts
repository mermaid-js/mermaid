// cspell:words bdklrs
/**
 * The icons a kanban board draws outside its labels (`DiagramPlugin.icons`, D293, D816): every
 * column and card's `::icon(…)` or `@{ icon }`, as the glyph name the icons plugin looks up
 * (D297, matching mindmap's convention).
 */
import { kanbanBoardOrder, type KanbanModel } from './model.ts';

/** `<pack>:<name>`: one word with one colon, neither side empty. */
const PACK_NAME = /^[^\s:]+:[^\s:]+$/;
/** `<pack> <x>-<name>`: two words on one line. */
const PACK_AND_CLASS = /^(\S+)[ \t]+([^\s-]+)-(\S+)$/;
/** Font Awesome's pack names, whose icon classes are `fa-<name>` (core's D296 prefixes). */
const FONT_AWESOME = /^fa[bdklrs]?$/;

/**
 * The glyph name of a kanban `::icon(…)` or `@{ icon }` reference (D297, D816), or `undefined`
 * when it is in neither form D297 accepts: `mdi:fire` as written; `<pack> <x>-<name>` as
 * `<pack>:<name>` when `<x>` is the pack (`mdi mdi-fire`) or `fa` after a Font Awesome pack
 * (`fa fa-book`, `fab fa-github`). Any other reference (`fa-book`, `star`, `mdi fa-book`) is
 * never looked up.
 */
export function kanbanIconName(reference: string): string | undefined {
  const text = reference.trim();
  if (PACK_NAME.test(text)) return text;
  const m = PACK_AND_CLASS.exec(text);
  if (!m) return undefined;
  const [, pack = '', prefix, name = ''] = m;
  return prefix === pack || (prefix === 'fa' && FONT_AWESOME.test(pack))
    ? `${pack}:${name}`
    : undefined;
}

/** Every column and card icon that has a glyph name ({@link kanbanIconName}), in board order. */
export function kanbanIcons(model: KanbanModel): readonly string[] {
  const out: string[] = [];
  for (const item of kanbanBoardOrder(model)) {
    const name = item.icon === undefined ? undefined : kanbanIconName(item.icon);
    if (name) out.push(name);
  }
  return out;
}
