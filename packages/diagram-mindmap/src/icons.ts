/**
 * The icons a mindmap draws outside its labels (`DiagramPlugin.icons`, D293): every node's
 * `::icon(…)`, as the glyph name the icons plugin looks up (D297).
 */
import { normalizeIconName } from '@mermaid-js/shared/svg/icons';
import type { MindmapModel } from './model.ts';

/**
 * The glyph name of an `::icon(…)` reference (D297), or `undefined` when it is in neither form
 * D297 accepts: shown as written when `undefined`.
 */
export const mindmapIconName: (reference: string) => string | undefined = normalizeIconName;

/** Every node's icon that has a glyph name ({@link mindmapIconName}), in source order. */
export function mindmapIcons(model: MindmapModel): readonly string[] {
  return model.nodes.flatMap((n) => {
    const name = n.icon && mindmapIconName(n.icon.text);
    return name ? [name] : [];
  });
}
