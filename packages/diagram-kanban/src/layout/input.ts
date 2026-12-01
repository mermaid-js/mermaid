/**
 * What the kanban layout reads (spec #424 T3): the board as columns in order, each with its
 * cards in source order (D850). It is the part of the spec's `KanbanModel` that is drawn, so a
 * small adapter from that model is all the layout needs:
 *
 * - `columns[k].title` is the column item's label, `ast` its AST id;
 * - `cards` are the column's `cards` in order, with the card's label, `ticket` and `assigned`
 *   as strings (v12 `toString()`s them), and `priority` only when the model holds a string
 *   (`priorityKind: 'other'` passes no priority).
 *
 * Labels are text as the model holds it (entities as written, `&amp;`), read by core's label
 * handler (#1368): a title the parser found as a markdown string (D712) comes without its
 * wrapper and with `markdown` set, and is laid out as markdown; any other label is plain
 * (`<br>`, the drawn tags, entities, math and icons; markdown syntax as written) unless
 * `markdownAlwaysOn` is set. Core's label layout decodes the entities. Item icons (`::icon(…)`
 * and `@{ icon }`, D816) are passed trimmed when non-empty; classes and a column's other
 * metadata (`ticket`, `assigned`, `priority`, D376) are not read.
 */
import type { AstId } from '@mermaid-js/core/parser-kit';

export interface KanbanLayoutCard {
  /** The card item's AST id (`n:<id>`, `n:<id>@k` for a repeat). */
  readonly ast: AstId;
  readonly title: string;
  /** Set when the title was written as a markdown string, which `title` holds unwrapped. */
  readonly markdown?: true;
  /** Trimmed `::icon(…)` or `@{ icon }` reference, when non-empty (D816). */
  readonly icon?: string;
  readonly ticket?: string;
  readonly assigned?: string;
  /** The priority as written when it is a string; v12 draws a bar for four of them (D375). */
  readonly priority?: string;
}

export interface KanbanLayoutColumn {
  readonly ast: AstId;
  readonly title: string;
  /** Set when the title was written as a markdown string, which `title` holds unwrapped. */
  readonly markdown?: true;
  /** Trimmed `::icon(…)` or `@{ icon }` reference, when non-empty (D816). */
  readonly icon?: string;
  readonly cards: readonly KanbanLayoutCard[];
}

export interface KanbanLayoutInput {
  /** In source order. */
  readonly columns: readonly KanbanLayoutColumn[];
}
