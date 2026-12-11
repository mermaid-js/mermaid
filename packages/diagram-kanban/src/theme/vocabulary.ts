import type { DiagramThemeVarDef } from '@mermaid-js/core/theme';
import { columnStrokeVar, perSlot } from './columns.ts';

/** `usedBy` of every row: kanban reads them all. */
const KANBAN: readonly string[] = ['kanban'];

/**
 * Kanban's theme variables (D331, D374): one column colour per `cScale` slot, `kanbanColumn<n>`
 * (column k, from 1, takes slot `(k + 1) mod 12`; `columns.ts`). The rules are on the table
 * (`table.ts`). D909: where `kanbanColumnOutlined` is set, a column's stroke is
 * `kanbanColumnStroke<n>`, `kanbanColumnStrokeWidth` wide; elsewhere it is the column's fill
 * at the width of `layout/metrics.ts`. `pnpm gen:theme` writes `generated/variables.ts` from them.
 */
const color = (alias: string): DiagramThemeVarDef => ({ alias, kind: 'color', usedBy: KANBAN });

export const THEME_VARIABLES: Readonly<Record<string, DiagramThemeVarDef>> = {
  kanbanColumn0: { alias: 'kbc0', kind: 'color', usedBy: KANBAN },
  kanbanColumn1: { alias: 'kbc1', kind: 'color', usedBy: KANBAN },
  kanbanColumn2: { alias: 'kbc2', kind: 'color', usedBy: KANBAN },
  kanbanColumn3: { alias: 'kbc3', kind: 'color', usedBy: KANBAN },
  kanbanColumn4: { alias: 'kbc4', kind: 'color', usedBy: KANBAN },
  kanbanColumn5: { alias: 'kbc5', kind: 'color', usedBy: KANBAN },
  kanbanColumn6: { alias: 'kbc6', kind: 'color', usedBy: KANBAN },
  kanbanColumn7: { alias: 'kbc7', kind: 'color', usedBy: KANBAN },
  kanbanColumn8: { alias: 'kbc8', kind: 'color', usedBy: KANBAN },
  kanbanColumn9: { alias: 'kbc9', kind: 'color', usedBy: KANBAN },
  kanbanColumn10: { alias: 'kbc10', kind: 'color', usedBy: KANBAN },
  kanbanColumn11: { alias: 'kbc11', kind: 'color', usedBy: KANBAN },
  // The ink of each slot's column title, picked against its fill (D893).
  kanbanColumnLabel0: { alias: 'kbl0', kind: 'color', usedBy: KANBAN },
  kanbanColumnLabel1: { alias: 'kbl1', kind: 'color', usedBy: KANBAN },
  kanbanColumnLabel2: { alias: 'kbl2', kind: 'color', usedBy: KANBAN },
  kanbanColumnLabel3: { alias: 'kbl3', kind: 'color', usedBy: KANBAN },
  kanbanColumnLabel4: { alias: 'kbl4', kind: 'color', usedBy: KANBAN },
  kanbanColumnLabel5: { alias: 'kbl5', kind: 'color', usedBy: KANBAN },
  kanbanColumnLabel6: { alias: 'kbl6', kind: 'color', usedBy: KANBAN },
  kanbanColumnLabel7: { alias: 'kbl7', kind: 'color', usedBy: KANBAN },
  kanbanColumnLabel8: { alias: 'kbl8', kind: 'color', usedBy: KANBAN },
  kanbanColumnLabel9: { alias: 'kbl9', kind: 'color', usedBy: KANBAN },
  kanbanColumnLabel10: { alias: 'kbl10', kind: 'color', usedBy: KANBAN },
  kanbanColumnLabel11: { alias: 'kbl11', kind: 'color', usedBy: KANBAN },
  // D909: whether a column is "tint and outline", its outline's width, and each slot's outline.
  kanbanColumnOutlined: { alias: 'kbo', kind: 'flag', usedBy: KANBAN },
  kanbanColumnStrokeWidth: { alias: 'kbw', kind: 'length', usedBy: KANBAN },
  // D909: the `Low` priority bar, where a theme softens v12's pure blue. Unset elsewhere.
  kanbanLowPriorityColor: { alias: 'kbl', kind: 'color', usedBy: KANBAN },
  ...perSlot((n) => color(`kbs${n}`), columnStrokeVar),
};
