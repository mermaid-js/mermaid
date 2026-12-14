/**
 * Kanban's column colour variables (D374): `kanbanColumn<n>` is v12's `adjuster(cScale<n>, 10)`
 * (`styles.ts:18-30`), one per `cScale` slot; column k (from 1, `ColumnLayout.ordinal`) takes
 * slot `(k + 1) mod 12`, so past column 10 the slots cycle where v12 had no rule and drew black.
 * The rows are in `vocabulary.ts`, the rules on the theme table (`table.ts`); the renderer reads
 * the variables (`render/paint.ts`).
 */
import { PALETTE_LIMIT } from '@mermaid-js/core/theme';

/** The column colour variable of `cScale` slot `n`. */
export const columnVar = (n: number): string => `kanbanColumn${n}`;

/** The `cScale` slot of column `k` (from 1): `(k + 1) mod 12` (D374). */
export const columnSlot = (k: number): number => (k + 1) % PALETTE_LIMIT;

/**
 * The title ink variable of `cScale` slot `n`: the colour that reads on `columnVar(n)`
 * (D893).
 */
export const columnLabelVar = (n: number): string => `kanbanColumnLabel${n}`;

/**
 * The outline variable of `cScale` slot `n` (D909): the column's stroke where the theme outlines
 * its columns (`kanbanColumnOutlined`).
 */
export const columnStrokeVar = (n: number): string => `kanbanColumnStroke${n}`;

/** `f(n)` for each slot, as an object keyed by `key(n)` (`columnVar(n)` unless given). */
export function perSlot<T>(
  f: (n: number) => T,
  key: (n: number) => string = columnVar
): Record<string, T> {
  const out: Record<string, T> = {};
  for (let n = 0; n < PALETTE_LIMIT; n++) out[key(n)] = f(n);
  return out;
}
