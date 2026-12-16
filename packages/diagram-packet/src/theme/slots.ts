/**
 * Packet's per-slot colour variables (D909): where the theme sets `packetSlotColors`, field `i`
 * takes palette slot `i mod 12`. The rows are in `vocabulary.ts`, the rules on the theme table
 * (`table.ts`); the renderer reads the variables (`render/paint.ts`).
 */
import { PALETTE_LIMIT } from '@mermaid-js/core/theme';

/** The fill variable of palette slot `n` (D909). */
export const blockFillVar = (n: number): string => `packetBlockFill${n}`;
/** The stroke variable of palette slot `n` (D909). */
export const blockStrokeVar = (n: number): string => `packetBlockStroke${n}`;

/** `f(n)` for each palette slot, keyed by `key(n)`. */
export function perSlot<T>(key: (n: number) => string, f: (n: number) => T): Record<string, T> {
  const out: Record<string, T> = {};
  for (let n = 0; n < PALETTE_LIMIT; n++) out[key(n)] = f(n);
  return out;
}
