/**
 * The icons a kanban board draws outside its labels (`DiagramPlugin.icons`, D293, D816): every
 * column and card's `::icon(…)` or `@{ icon }`, as the glyph name the icons plugin looks up
 * (D297, matching mindmap's convention).
 */
import { normalizeIconName } from '@mermaid-js/shared/svg/icons';
import { kanbanBoardOrder, type KanbanModel } from './model.ts';

/**
 * The glyph name of a kanban `::icon(…)` or `@{ icon }` reference (D297, D816), or `undefined`
 * when it is in neither form D297 accepts.
 */
export const kanbanIconName: (reference: string) => string | undefined = normalizeIconName;

/** Every column and card icon that has a glyph name ({@link kanbanIconName}), in board order. */
export function kanbanIcons(model: KanbanModel): readonly string[] {
  const out: string[] = [];
  for (const item of kanbanBoardOrder(model)) {
    const name = item.icon === undefined ? undefined : kanbanIconName(item.icon);
    if (name) out.push(name);
  }
  return out;
}
