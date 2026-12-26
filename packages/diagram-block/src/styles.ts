import type { Warning } from '@mermaid-js/core';
import { checkStyle, type CheckedStyle } from '@mermaid-js/core/svg';
import { styleCache } from '@mermaid-js/shared/svg/document';
import type { Block, BlockModel } from './model.ts';

/** Resolve class definitions, then the block's own declarations, once per render. */
export function blockStyles(
  model: BlockModel,
  warn: (w: Warning) => void
): (block: Block) => CheckedStyle | undefined {
  const emptyStyle = checkStyle([]);
  const hasClassDefs = model.classDefs.length > 0;
  let cached: ((classes: readonly string[], own?: readonly string[]) => CheckedStyle) | undefined;
  // `styles` only: v12's `textStyles` rewrote `color` as `fill` for its CSS, and `checkStyle`
  // already sends `color` to the label.
  return (block: Block): CheckedStyle | undefined => {
    if (block.styles.length === 0 && (!hasClassDefs || block.classes.length === 0)) {
      return undefined;
    }
    if (!cached) {
      const defs = new Map<string, readonly string[]>();
      for (const c of model.classDefs) defs.set(c.id, c.styles);
      cached = styleCache(defs, warn);
    }
    const style = cached(block.classes, block.styles);
    return style === emptyStyle ? undefined : style;
  };
}
