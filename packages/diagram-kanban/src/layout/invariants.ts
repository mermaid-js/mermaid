/**
 * Layout invariants for `KanbanLayout` (spec #424 T3), the custom layout's counterpart of the
 * graph engine's `validateLayout`. Each is a property of the output: no NaN or Infinity; every
 * column and card of the input laid out, in order; columns apart, left to right; every card
 * inside its column, below the shared title row, and clear of the next; every column title in
 * the title row at its column's top; a card's title above its ticket row; a card's ticket and
 * assignee clear of each other, and an assignee stacked under its ticket inside the card (D647);
 * the priority bar's line inside its card (in cells its stroke sits on the card's edge); card
 * and column text `labelInset` in from both sides of its box (D764, D765); no box of negative
 * size (pitfall 22); the bounds holding everything drawn (D224). Each violation is one readable
 * line. Comparisons allow a float tolerance.
 *
 * Not an invariant, because v12 does it too: a ticket or assignee over 40 px high on a shared
 * row sticks out of the card's bottom. The inset holds for every line but a line of a single
 * character wider than the room between the insets, which a narrow `kanban.sectionWidth` can
 * leave: no break keeps that one inside.
 */
import type { KanbanLayoutInput } from './input.ts';
import { drawnRects } from './extent.ts';
import { KANBAN_CELL_METRICS, KANBAN_METRICS, PX_META_ROW } from './metrics.ts';
import type { CardLayout, ColumnLayout, KanbanLayout, PlacedLabel, Rect } from './types.ts';
import {
  EPS,
  nonFinite as numbers,
  rectInside,
  rectText as box,
  rectsOverlap as overlaps,
  within,
} from '@mermaid-js/shared/testing/layout-invariants';

/**
 * A card's ticket and assignee are clear of each other: side by side only when they fit, else
 * the assignee stacked under the ticket and inside the card's bottom (D647).
 */
function ticketRowViolations(card: CardLayout, where: string, out: string[]): void {
  const { ticket, assignee } = card;
  if (!ticket || !assignee) return;
  if (overlaps(ticket, assignee)) out.push(`${where}: its ticket and assignee overlap`);
  else if (
    assignee.y >= ticket.y + ticket.height - EPS &&
    assignee.y + assignee.height > card.y + card.height + EPS
  )
    out.push(`${where}: its assignee, stacked under the ticket, sticks out of its bottom`);
}

/**
 * Whether `label` sits closer than `inset` to a side of `outer` (D764). A line of one character
 * wider than `room` (the width between the insets, less any side-by-side icon slot) cannot break
 * (D765), so it is left out: the label's other lines must still fit that room.
 */
function textCrowdsInset(
  outer: Rect,
  label: PlacedLabel,
  inset: number,
  room: number = outer.width - 2 * inset
): boolean {
  const { lines, widths } = label.text;
  const unbreakable = (i: number): boolean =>
    (widths[i] ?? 0) > room + EPS && [...(lines[i] ?? []).map((r) => r.text).join('')].length < 2;
  if (lines.some((_, i) => unbreakable(i)))
    return widths.some((w, i) => !unbreakable(i) && w > room + EPS);
  return !(
    within(label.x, outer.x + inset, outer.x + outer.width - inset) &&
    within(label.x + label.width, outer.x + inset, outer.x + outer.width - inset)
  );
}

const iconCrowdsInset = (outer: Rect, icon: Rect, inset: number): boolean =>
  !(
    within(icon.x, outer.x + inset, outer.x + outer.width - inset) &&
    within(icon.x + icon.width, outer.x + inset, outer.x + outer.width - inset)
  );

interface InsetConfig {
  readonly inset: number;
  readonly iconGap: number;
}

/** Checks that a label (optionally sharing a row with `icon`) keeps `inset` from `outer`'s sides. */
function checkLabelInset(
  outer: Rect,
  label: PlacedLabel,
  icon: Rect | undefined,
  cfg: InsetConfig,
  subject: string,
  out: string[]
): void {
  const beside = icon !== undefined && Math.abs(label.y - icon.y) <= EPS;
  const room = outer.width - 2 * cfg.inset - (beside ? icon.width + cfg.iconGap : 0);
  if (textCrowdsInset(outer, label, cfg.inset, room))
    out.push(`${subject} is within ${cfg.inset} of its sides`);
}

/** Column text and icon inset checks (D764, D765, D816). */
function columnInsetViolations(column: ColumnLayout, cfg: InsetConfig, out: string[]): void {
  if (column.icon && iconCrowdsInset(column, column.icon, cfg.inset))
    out.push(`column ${column.ast}: its icon is within ${cfg.inset} of its sides`);
  if (column.title)
    checkLabelInset(column, column.title, column.icon, cfg, `column ${column.ast}: its title`, out);
}

/** Card text and icon inset checks (D764, D765, D816). */
function cardInsetViolations(card: CardLayout, cfg: InsetConfig, out: string[]): void {
  if (card.icon && iconCrowdsInset(card, card.icon, cfg.inset))
    out.push(`card ${card.ast}: its icon is within ${cfg.inset} of its sides`);
  for (const kind of ['title', 'ticket', 'assignee'] as const) {
    const label = card[kind];
    if (!label) continue;
    checkLabelInset(
      card,
      label,
      kind === 'title' ? card.icon : undefined,
      cfg,
      `card ${card.ast}: its ${kind}`,
      out
    );
  }
}

/** Card and column text and icons keep `labelInset` on both sides of their box (D764, D765, D816). */
function insetViolations(layout: KanbanLayout, out: string[]): void {
  const m = layout.units === 'cell' ? KANBAN_CELL_METRICS : KANBAN_METRICS;
  const cfg: InsetConfig = { inset: m.labelInset, iconGap: m.iconGap };
  for (const column of layout.columns) columnInsetViolations(column, cfg, out);
  for (const card of layout.cards) cardInsetViolations(card, cfg, out);
}

const isCentredOn = (rect: Rect, mid: number): boolean =>
  Math.abs(rect.x + rect.width / 2 - mid) <= EPS;

/** Checks placement of a column's icon and title together inside the shared title row (D816). */
function columnIconTitleViolations(
  column: ColumnLayout,
  icon: Rect,
  title: PlacedLabel,
  titleRow: number,
  where: string,
  out: string[]
): void {
  const mid = column.x + column.width / 2;
  if (overlaps(icon, title)) out.push(`${where}: its icon overlaps its title`);
  if (title.y < column.y - EPS || title.y + title.height > column.y + titleRow + EPS)
    out.push(`${where}: its title reaches outside the title row`);
  if (Math.abs(title.y - column.y) <= EPS) {
    const spanCentre = (icon.x + title.x + title.width) / 2;
    if (Math.abs(spanCentre - mid) > EPS)
      out.push(`${where}: its icon and title are off its centre`);
    return;
  }
  if (!isCentredOn(icon, mid)) out.push(`${where}: its icon is off its centre`);
  if (!isCentredOn(title, mid)) out.push(`${where}: its title is off its centre`);
}

/** Checks placement of a column title when the column has no icon. */
function columnTitleOnlyViolations(
  column: ColumnLayout,
  title: PlacedLabel,
  titleRow: number,
  where: string,
  out: string[]
): void {
  const mid = column.x + column.width / 2;
  if (Math.abs(title.y - column.y) > EPS) out.push(`${where}: its title is not at its top`);
  if (title.height > titleRow + EPS) out.push(`${where}: its title is taller than the title row`);
  if (!isCentredOn(title, mid)) out.push(`${where}: its title is off its centre`);
}

/** Column header (title and optional icon) placement inside the shared title row (D816). */
function columnHeaderViolations(
  column: ColumnLayout,
  titleRow: number,
  where: string,
  out: string[]
): void {
  const { icon, title } = column;
  if (!icon) {
    if (title) columnTitleOnlyViolations(column, title, titleRow, where, out);
    return;
  }
  if (!rectInside(icon, column)) out.push(`${where}: its icon is outside it`);
  if (Math.abs(icon.y - column.y) > EPS) out.push(`${where}: its icon is not at its top`);
  if (icon.y + icon.height > column.y + titleRow + EPS)
    out.push(`${where}: its icon is taller than the title row`);
  if (!title) {
    if (!isCentredOn(icon, column.x + column.width / 2))
      out.push(`${where}: its icon is off its centre`);
    return;
  }
  columnIconTitleViolations(column, icon, title, titleRow, where, out);
}

/** Whether a card's unstacked ticket/assignee row is tall enough to lift its title above `card.y`. */
function unstackedMetaLiftsTop(card: CardLayout, units: KanbanLayout['units']): boolean {
  if (units === 'cell') return false;
  const { ticket, assignee } = card;
  const stacked =
    ticket !== undefined && assignee !== undefined && assignee.y >= ticket.y + ticket.height - EPS;
  if (stacked) return false;
  const metaRow = Math.max(ticket?.height ?? 0, assignee?.height ?? 0);
  return metaRow * PX_META_ROW.lift > KANBAN_METRICS.cardPadY + EPS;
}

/** Whether `icon` stays within `card`'s horizontal bounds and vertical clearance. */
function iconInsideCard(card: CardLayout, icon: Rect, units: KanbanLayout['units']): boolean {
  const inX =
    within(icon.x, card.x, card.x + card.width) &&
    within(icon.x + icon.width, card.x, card.x + card.width);
  const inBottom = icon.y + icon.height <= card.y + card.height + EPS;
  const inTop = icon.y >= card.y - EPS || unstackedMetaLiftsTop(card, units);
  return inX && inBottom && inTop;
}

/** Card icon containment and separation from the title and ticket row (D816). */
function cardIconViolations(
  card: CardLayout,
  units: KanbanLayout['units'],
  where: string,
  out: string[]
): void {
  const { icon, title } = card;
  if (!icon) return;
  if (!iconInsideCard(card, icon, units)) out.push(`${where}: its icon is outside it`);
  if (title && overlaps(icon, title)) out.push(`${where}: its icon overlaps its title`);
  for (const below of [card.ticket, card.assignee])
    if (below && below.y < icon.y + icon.height - EPS)
      out.push(`${where}: its ticket row overlaps its icon`);
}

/** Every invariant `layout` breaks for `input`, one line each; empty when it holds them all. */
export function kanbanLayoutViolations(input: KanbanLayoutInput, layout: KanbanLayout): string[] {
  const out: string[] = [];
  numbers(layout, 'layout', out);
  if (out.length > 0) return out;

  if (layout.columns.length !== input.columns.length)
    out.push(`${layout.columns.length} columns laid out for ${input.columns.length} in the input`);
  const expected = input.columns.flatMap((c, k) => c.cards.map((card, i) => ({ card, k, i })));
  if (layout.cards.length !== expected.length)
    out.push(`${layout.cards.length} cards laid out for ${expected.length} in the input`);

  let ordinal = 0;
  let previousColumn: KanbanLayout['columns'][number] | undefined;
  layout.columns.forEach((column, k) => {
    ordinal++;
    const where = `column ${column.ast}`;
    const source = input.columns[k];
    if (source && column.ast !== source.ast)
      out.push(`column ${k} is ${column.ast}, not ${source.ast}`);
    if (column.ordinal !== ordinal)
      out.push(`${where} is numbered ${column.ordinal}, not ${ordinal}`);
    if (Math.abs(column.width - layout.sectionWidth) > EPS)
      out.push(`${where} is ${column.width} wide, not W = ${layout.sectionWidth}`);
    if (column.height < layout.titleRow - EPS) out.push(`${where} is shorter than the title row`);
    columnHeaderViolations(column, layout.titleRow, where, out);
    if (previousColumn && previousColumn.x + previousColumn.width > column.x + EPS)
      out.push(`column ${previousColumn.ast} overlaps ${column.ast}`);
    previousColumn = column;
  });

  let previousCard: KanbanLayout['cards'][number] | undefined;
  layout.cards.forEach((card, n) => {
    const where = `card ${card.ast}`;
    const want = expected[n];
    if (want && (card.ast !== want.card.ast || card.column !== want.k || card.index !== want.i))
      out.push(
        `card ${n} is ${card.ast} (column ${card.column}, place ${card.index}), not ${want.card.ast} (column ${want.k}, place ${want.i})`
      );
    const column = layout.columns[card.column];
    if (!column) {
      out.push(`${where} names column ${card.column}, which is not laid out`);
      return;
    }
    if (!rectInside(card, column))
      out.push(`${where} ${box(card)} is outside its column ${box(column)}`);
    const rowEnd = column.y + layout.titleRow;
    if (card.y < rowEnd - EPS) out.push(`${where} reaches into the title row`);
    if (card.index === 0 && Math.abs(card.y - rowEnd) > EPS)
      out.push(`${where}: the first card does not start under the shared title row`);
    if (card.title)
      for (const below of [card.ticket, card.assignee])
        if (below && below.y < card.title.y + card.title.height - EPS)
          out.push(`${where}: its ticket row overlaps its title`);
    cardIconViolations(card, layout.units, where, out);
    ticketRowViolations(card, where, out);
    if (previousCard && previousCard.column === card.column) {
      if (overlaps(previousCard, card)) out.push(`card ${previousCard.ast} overlaps ${card.ast}`);
      if (card.y < previousCard.y + previousCard.height - EPS)
        out.push(`${card.ast} is above ${previousCard.ast}`);
    }
    previousCard = card;
    if (card.bar) {
      const { bar } = card;
      if (
        !within(bar.x, card.x, card.x + card.width) ||
        !within(bar.y1, card.y, card.y + card.height) ||
        !within(bar.y2, bar.y1, card.y + card.height)
      )
        out.push(`${where}: its priority bar is outside it`);
    }
  });

  insetViolations(layout, out);

  // Pitfall 22: no box comes out with a negative size, whatever the config.
  const boxes: [string, Rect | undefined][] = [['the bounds', layout.bounds]];
  for (const c of layout.columns)
    boxes.push(
      [`column ${c.ast}`, c],
      [`column ${c.ast}'s icon`, c.icon],
      [`column ${c.ast}'s title`, c.title]
    );
  for (const c of layout.cards)
    boxes.push(
      [`card ${c.ast}`, c],
      [`card ${c.ast}'s icon`, c.icon],
      [`card ${c.ast}'s title`, c.title],
      [`card ${c.ast}'s ticket`, c.ticket],
      [`card ${c.ast}'s assignee`, c.assignee]
    );
  for (const [name, r] of boxes)
    if (r && (r.width < 0 || r.height < 0)) out.push(`${name} has a negative size ${box(r)}`);
  for (const c of layout.cards)
    if (c.bar && (c.bar.width < 0 || c.bar.y2 < c.bar.y1))
      out.push(`card ${c.ast}'s priority bar has a negative size`);

  for (const r of drawnRects(layout))
    if (!rectInside(r, layout.bounds)) out.push(`the bounds do not hold ${box(r)}`);
  return out;
}
