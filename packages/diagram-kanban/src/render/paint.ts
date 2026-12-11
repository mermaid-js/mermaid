/**
 * The colours the kanban renderer draws with (v12 `styles.ts`, D152): no theme name, no `look`
 * (D153), no gradient or shadow (D227). Every theme colour is read before the root is written,
 * so the root's style declares exactly the aliases used.
 *
 * - column k: fill and stroke `kanbanColumn<(k + 1) mod 12>` (the plugin's table, D374); where
 *   the theme outlines its columns (`kanbanColumnOutlined`, D909), stroke
 *   `kanbanColumnStroke<(k + 1) mod 12>`;
 * - column k's title and icon: `kanbanColumnLabel<(k + 1) mod 12>`, the ink that reads on the
 *   column's fill (D893; v12 drew them in `textColor`);
 * - card text: `textColor` (v12 `.label`);
 * - card rect: fill `background`, stroke `nodeBorder` (v12 `.node rect`);
 * - the priority bar: v12's four literal colours in every theme (D375).
 */
import type { RenderContext } from '@mermaid-js/core';
import type { Paint } from '@mermaid-js/core/svg';
import { fixedPaint } from '@mermaid-js/shared/svg/document';
import type { KanbanLayout } from '../layout/index.ts';
import type { KanbanPriority } from '../priority.ts';
import { columnLabelVar, columnSlot, columnStrokeVar, columnVar } from '../theme/columns.ts';

type Theme = RenderContext['theme'];

/** v12 `colorFromPriority` (`kanbanItem.ts:9-22`): renderer constants, matched exactly (D375). */
const PRIORITY_COLORS: Readonly<Record<KanbanPriority, Paint>> = {
  'Very High': fixedPaint('red'),
  High: fixedPaint('orange'),
  Low: fixedPaint('blue'),
  'Very Low': fixedPaint('lightblue'),
};

/** A card's rect: v12's `.node rect`. */
export interface CardPaint {
  readonly fill: Paint;
  readonly stroke: Paint;
}

export interface Paints {
  /**
   * A priority bar's colour: v12's constants, and for `Low` the theme's `kanbanLowPriorityColor`
   * where it sets one (D909): v12's pure blue is hard to read on a dark page.
   */
  priority(priority: KanbanPriority): Paint;
  /** Column `ordinal` (from 1, `ColumnLayout.ordinal`): its fill. */
  column(ordinal: number): Paint;
  /** Column `ordinal`: its stroke, the fill unless the theme outlines its columns (D909). */
  columnStroke(ordinal: number): Paint;
  /** Column `ordinal`: the ink of its title and icon, which reads on `column(ordinal)`. */
  columnLabel(ordinal: number): Paint;
  readonly text: Paint;
  /** Undefined on a board with no card, so its root declares neither variable. */
  readonly card?: CardPaint;
}

export function paints(theme: Theme, layout: KanbanLayout): Paints {
  // Only the slots drawn, so the root declares no alias it does not use.
  const columns = new Map<number, Paint>();
  const labels = new Map<number, Paint>();
  const strokes = new Map<number, Paint>();
  const outlined = theme.value('kanbanColumnOutlined') === 'true';
  for (const c of layout.columns) {
    const n = columnSlot(c.ordinal);
    if (!columns.has(n)) {
      const fill = theme.color(columnVar(n));
      columns.set(n, fill);
      strokes.set(n, outlined ? theme.color(columnStrokeVar(n)) : fill);
    }
    if ((c.title || c.icon) && !labels.has(n)) labels.set(n, theme.color(columnLabelVar(n)));
  }
  const low =
    layout.cards.some((c) => c.bar?.priority === 'Low') &&
    theme.value('kanbanLowPriorityColor') !== 'currentColor'
      ? theme.color('kanbanLowPriorityColor')
      : undefined;
  const text = theme.color('textColor');
  const card =
    layout.cards.length > 0
      ? { fill: theme.color('background'), stroke: theme.color('nodeBorder') }
      : undefined;
  return {
    priority: (priority) => (priority === 'Low' && low) || PRIORITY_COLORS[priority],
    column: (ordinal) => columns.get(columnSlot(ordinal))!,
    columnStroke: (ordinal) => strokes.get(columnSlot(ordinal))!,
    columnLabel: (ordinal) => labels.get(columnSlot(ordinal))!,
    text,
    ...(card ? { card } : {}),
  };
}
