import type { Paint } from '@mermaid-js/core/svg';
import { PALETTE_LIMIT, type Theme } from '@mermaid-js/core/theme';
import { blockFillVar, blockStrokeVar } from '../theme/slots.ts';

/** The packet paints, each one of packet's theme variables (its table, `plugin.ts`). */
export interface Paints {
  /**
   * Field `i`'s fill and stroke: one of each for every field, or, where the theme sets
   * `packetSlotColors` (D909), those of palette slot `i mod 12`.
   */
  blockFill(field: number): Paint;
  blockStroke(field: number): Paint;
  readonly label: Paint;
  readonly startByte: Paint;
  readonly endByte: Paint;
  /** Only when there is a title, so `auto` declares no alias nothing reads. */
  readonly title?: Paint;
}

/**
 * Reads the paints a render of `fields` fields draws with (pitfall 18: each variable read where
 * it is drawn), before the root is written, so it declares only the slots in use.
 */
export function paints(
  theme: Pick<Theme, 'color' | 'value'>,
  fields: number,
  titled: boolean
): Paints {
  const slots = theme.value('packetSlotColors') === 'true' ? Math.min(fields, PALETTE_LIMIT) : 0;
  const read = (one: string, slot: (n: number) => string): ((field: number) => Paint) => {
    if (slots === 0) {
      const paint = theme.color(one);
      return () => paint;
    }
    const list = Array.from({ length: slots }, (_, n) => theme.color(slot(n)));
    return (field) => list[field % PALETTE_LIMIT]!;
  };
  return {
    blockFill: read('packetBlockFillColor', blockFillVar),
    blockStroke: read('packetBlockStrokeColor', blockStrokeVar),
    label: theme.color('packetLabelColor'),
    startByte: theme.color('packetStartByteColor'),
    endByte: theme.color('packetEndByteColor'),
    ...(titled ? { title: theme.color('packetTitleColor') } : {}),
  };
}
