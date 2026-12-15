/**
 * KanbanModel: the plain-data result of a kanban parse (spec #424 §Parser, T2), and the input of
 * the kanban layout. It keeps v12's data, so model parity holds against `kanbanDb.ts`:
 *
 * - items in source order. The first item's indent is the column level: an item at that indent
 *   is a column, and any other item is a card of the last column before it, at any depth (v12
 *   `getSection`; a card is never a child of a card);
 * - ids and labels as v12's grammar handed them to its DB, line breaks kept and entities as
 *   written (`&amp;` stays `&amp;`; v12's `#35;` form reads `&#35;`): nothing here decodes them,
 *   core's label layout does when the text is laid out. v12 passed them through `sanitizeText`;
 *   v13 writes text escaped instead, so nothing is removed here. A label written as a markdown
 *   string in its shape (`["`…`"]`) is held without its wrapper, as v12's grammar handed it on,
 *   and marked `markdown` (D712);
 * - `@{ … }` data as v12's `addNode` read it: a truthy `label` replaces the text; truthy
 *   `ticket`, `assigned` and `icon` are kept as JavaScript strings (`[x, y]` reads `x,y`); a
 *   truthy `priority` is kept, a string as it is and any other value as its YAML text as
 *   written (`priorityKind: 'other'`, `[1, 2]`); `shape` is checked and otherwise ignored; other keys are ignored;
 * - redefining or reusing an existing column id merges into that column in its original position,
 *   updating its label (when a shape or `@{ label }` is given) and appending its cards in source
 *   order (D855, replacing D373; v12 drew both columns with duplicated cards). Each card keeps
 *   v12's `parentId`, its column's id.
 *
 * AST ids (D289, DESIGN §4.2): `n:<id>` for columns and cards alike, `n:<id>@k` for the k-th
 * item with the same id (blanks around the id dropped); an id-less item's id is its text.
 * Decorations and data belong to their item. `accTitle` and `accDescr` (D742) are no items:
 * they set the SVG's title and description.
 */
import type { AstId, Diagnostic } from '@mermaid-js/core/parser-kit';

/** How an item's `priority` was written: a YAML string, or any other value (D375). */
export type KanbanPriorityKind = 'text' | 'other';

export interface KanbanItem {
  /** `n:<id>` or `n:<id>@k`. */
  readonly ast: AstId;
  /** v12's `id`: the id as written, or the text for an item written without one. */
  readonly id: string;
  /** v12's `label`: the text in the shape (the inside of a string), the id, or `label:`'s value. */
  readonly label: string;
  /**
   * Whether the shape's text was a markdown string (`["`…`"]`), whose wrapper `label` does not
   * hold: it is laid out as markdown (D710, D712). Undefined otherwise.
   */
  readonly markdown?: true;
  /** v12's `level`: the indent width as written (tabs count 1); 0 with none. */
  readonly level: number;
  /** Whether the item is a column (at the first item's level) or a card. */
  readonly isColumn: boolean;
  /** Index into `KanbanModel.columns` of its column: its own for a column. */
  readonly column: number;
  /** v12's `parentId` for a card: its column's id. Undefined for a column. */
  readonly parentId?: string;
  /** `@{ ticket }`. */
  readonly ticket?: string;
  /** `@{ assigned }`. */
  readonly assigned?: string;
  /**
   * `@{ priority }`: the string, or with `priorityKind: 'other'` the value's YAML text as the
   * author wrote it (entities as `&…;`; lines after the first lose their shared indent).
   */
  readonly priority?: string;
  /** Set with `priority`. */
  readonly priorityKind?: KanbanPriorityKind;
  /** The last of `@{ icon }` and the `::icon(…)` lines after the item (drawn in SVG, D816). */
  readonly icon?: string;
  /** The words of the last `:::` line after the item (a later line replaces it, as in v12). */
  readonly classes: readonly string[];
}

export interface KanbanColumn {
  /** Index into `KanbanModel.items` of the column item. */
  readonly item: number;
  /** Indexes into `KanbanModel.items` of its cards, in source order (D855). */
  readonly cards: readonly number[];
}

export interface KanbanModel {
  /** In source order. Empty when the text has no item. */
  readonly items: readonly KanbanItem[];
  /** The column items in source order, each with its cards. */
  readonly columns: readonly KanbanColumn[];
  /** Warning diagnostics of the parse (also in `ParseResult.diagnostics`). */
  readonly warnings: readonly Diagnostic[];
  /** The last `accTitle: …`'s value, trimmed; empty without one (D742; v12 drew it as an item). */
  readonly accTitle: string;
  /** The last `accDescr`'s value (`: …` or `{ … }`); empty without one (D742). */
  readonly accDescr: string;
}

/**
 * The items in board order: each column, then its cards (D855), as v12's `getData()` listed
 * them for columns with distinct ids.
 */
export function kanbanBoardOrder(model: KanbanModel): KanbanItem[] {
  const out: KanbanItem[] = [];
  for (const column of model.columns) {
    for (const k of [column.item, ...column.cards]) {
      const item = model.items[k];
      if (item) out.push(item);
    }
  }
  return out;
}
