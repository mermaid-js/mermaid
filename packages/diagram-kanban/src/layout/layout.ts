/**
 * The kanban custom layout (spec #424 T3): v12's placement (`kanbanRenderer.ts:42-89`,
 * `shapes/kanbanItem.ts:32-152`, `clusters.js:308-418`) without its drawing or module state
 * (R-ARCH-4). Every label is measured first, read by core's label handler (#1368): a markdown
 * string as markdown, any other label plain unless `markdownAlwaysOn` is set (D712, amending
 * D372); every length comes from the metrics table, through the render's unit profile
 * (pitfall 13).
 *
 * Kept from v12: columns `W` wide and `W + 5` apart, each its own height; one title row,
 * `max(25, tallest title + the room a one-line title leaves under its line)`, shared by all; cards `W − 15` wide, centred, 5 apart; a card's height
 * `title + 20 + a`, with `a` half the taller of ticket and assignee (0 without either: checked
 * on a v12 render); the priority bar 2 in from the left, top and bottom. Changed: the margin is
 * `kanban.padding` (D378), `W` has a least value (`MIN_SECTION_WIDTH`), the bounds are what is
 * drawn (D224), a ticket and assignee that do not fit side by side are stacked, the card
 * growing to hold both (`STACKED_META_ROW`, D647), card and column text wraps `labelInset` in
 * from both sides of its box (D764), and a word wider than the wrap breaks (D765). In cells
 * (the text output, #466) the lengths are `KANBAN_CELL_METRICS` and the ticket row is a row of
 * its own (`CELL_META_ROW`).
 */
import type { Warning } from '@mermaid-js/core';
import { KANBAN_CONFIG_IGNORED } from '../codes.ts';
import { fromPx, growRect, type UnitProfile } from '@mermaid-js/core/layout';
import {
  layoutLabel,
  type FontKey,
  type LabelAlign,
  type LabelRole,
  type MeasuredLabel,
} from '@mermaid-js/core/text';
import { readLabel } from '@mermaid-js/core/text/markdown-warning';
import { isBarPriority } from '../priority.ts';
import type { KanbanLayoutContext } from './context.ts';
import { drawnRects, union } from './extent.ts';
import type { KanbanLayoutCard, KanbanLayoutInput } from './input.ts';
import {
  CELL_UNITS,
  COLUMN_TOP,
  configLengths,
  FONT_WEIGHT,
  KANBAN_METRICS,
  LENGTH_KEYS,
  METRIC_AXIS,
  PX_META_ROW,
  STACKED_META_ROW,
  TITLE_PROBE,
  type KanbanLengths,
  type KanbanUnits,
  type MetaRow,
} from './metrics.ts';
import type {
  CardLayout,
  ColumnLayout,
  KanbanIconSlot,
  KanbanLayout,
  PlacedLabel,
  PriorityBar,
} from './types.ts';

/** The metrics table in the render's units. */
type Lengths = { readonly [K in keyof KanbanLengths]: number };

/** The lengths and ticket row of a profile: cells have their own (#466); px converts the table. */
function unitsOf(units: UnitProfile): KanbanUnits {
  if (units.id === 'cell') return CELL_UNITS;
  const lengths = {} as Record<keyof KanbanLengths, number>;
  for (const key of LENGTH_KEYS)
    lengths[key] = fromPx(units, KANBAN_METRICS[key], METRIC_AXIS[key]);
  lengths.minWrap = fromPx(units, KANBAN_METRICS.minWrap, 'x', KANBAN_METRICS.minWrap);
  return { lengths, meta: PX_META_ROW };
}

interface Env {
  readonly lengths: Lengths;
  readonly meta: MetaRow;
  /** `W`, in the render's units. */
  readonly sectionWidth: number;
  readonly padding: number;
  readonly font: FontKey;
  /** False in cells: text output drops icons without reserving a slot (D816). */
  readonly drawIcons: boolean;
  /** One line height of the title font: the square icon's desired side (D816). */
  readonly iconSize: number;
  /** Width of one probe character: least title wrap to keep an icon beside its title. */
  readonly iconMinTitle: number;
  /** Room left under a one-line title in the title row (`max(0, titleRow − line)`). */
  readonly titleRoom: number;
  /**
   * Lays out `text` wrapped at `wrap`; undefined when there is no text. A word wider than `wrap`
   * is split between characters, in px as in cells, so it stays inside its box (D765; v12 let it
   * overflow). Read by core's label handler (#1368): `markdown` marks a markdown string the
   * parser unwrapped. `role` and `align` are for a whole-label provider, which is also told that
   * long words break: core's own label is aligned where it is drawn.
   */
  measure(text: string | undefined, wrap: number, how?: MeasureHow): MeasuredLabel | undefined;
}

interface MeasureHow {
  readonly markdown?: true;
  readonly role?: LabelRole;
  /** The side the renderer aligns the label's lines to; centred when absent. */
  readonly align?: LabelAlign;
}

/**
 * `W` in the render's units: the config's, at least what leaves card labels `minWrap` to wrap
 * at. In px that least is `MIN_SECTION_WIDTH`, which `configLengths` already raised to; in
 * cells it is wider than 36 px converts to, so a raise there is its own `KANBAN_CONFIG_IGNORED`
 * in place of `configLengths`' one (pitfall 22: one warning per render, naming what is drawn).
 */
function sectionWidthOf(
  ctx: KanbanLayoutContext,
  lengths: Lengths,
  asked: number,
  warnings: Warning[]
): number {
  const width = fromPx(ctx.units, asked, 'x');
  const least = lengths.wrapInset + lengths.minWrap;
  if (width >= least) return width;
  const path = 'kanban.sectionWidth';
  const at = warnings.findIndex((w) => w.path === path);
  const px = least * ctx.units.pxPerUnit.x;
  const warning: Warning = {
    code: KANBAN_CONFIG_IGNORED,
    message: `Ignored kanban.sectionWidth: a column narrower than ${least} ${ctx.units.id === 'cell' ? 'cells' : 'px'} (${px} px) leaves its cards no width; using ${least}`,
    path,
  };
  // `sectionWidth` is read first, so a warning of its own goes first.
  if (at < 0) warnings.unshift(warning);
  else warnings[at] = warning;
  return least;
}

function envOf(ctx: KanbanLayoutContext): Env {
  const warnings: Warning[] = [];
  const config = configLengths(ctx.config.kanban ?? {}, (w) => warnings.push(w));
  const convert = (px: number, axis: 'x' | 'y'): number => fromPx(ctx.units, px, axis);
  const { lengths, meta } = unitsOf(ctx.units);
  const sectionWidth = sectionWidthOf(ctx, lengths, config.sectionWidth, warnings);
  for (const w of warnings) ctx.warn(w);
  const font: FontKey = {
    family: ctx.theme.value('fontFamily'),
    size: ctx.theme.number('fontSize'),
    weight: FONT_WEIGHT,
  };
  const measure: Env['measure'] = (text, wrap, { markdown, role, align } = {}) => {
    if (text === undefined) return undefined;
    const source = readLabel(text, { markdown }, ctx);
    const label = layoutLabel(source.text, font, wrap, ctx.measurer, {
      ...source,
      ...(ctx.inline ? { inline: ctx.inline } : {}),
      ...(role ? { role } : {}),
      ...(align ? { align } : {}),
      breakWords: true,
    });
    return label.lines.length === 0 ? undefined : label;
  };
  const probe = measure(TITLE_PROBE, sectionWidth - lengths.titleInset);
  const line = heightOf(probe);
  return {
    lengths,
    meta,
    sectionWidth,
    padding: convert(config.padding, 'x'),
    font,
    drawIcons: ctx.units.id !== 'cell',
    iconSize: line,
    iconMinTitle: probe?.width ?? lengths.minWrap,
    titleRoom: Math.max(0, lengths.titleRow - line),
    measure,
  };
}

const placed = (text: MeasuredLabel, x: number, y: number): PlacedLabel => ({
  x,
  y,
  width: text.width,
  height: text.height,
  text,
});

const heightOf = (label: MeasuredLabel | undefined): number => label?.height ?? 0;

/** A measured icon + title header before placement, for both cards and columns (D816). */
interface MeasuredHeader {
  readonly title?: MeasuredLabel;
  readonly icon?: { readonly size: number; readonly reference: string; readonly beside: boolean };
  readonly height: number;
}

/**
 * Measures an item's title together with its icon slot (D816). When `room` holds a one-line
 * square icon, `iconGap` and at least one probe character of title, the icon sits beside the
 * title and the title wraps in the remaining width; in a very narrow box it stacks above the
 * title and shrinks to fit `room` so neither overflows.
 */
function measureHeader(
  env: Env,
  source: { readonly title: string; readonly markdown?: true; readonly icon?: string },
  room: number,
  how: MeasureHow
): MeasuredHeader {
  const titleHow: MeasureHow = { ...how, markdown: source.markdown };
  if (!env.drawIcons || source.icon === undefined) {
    const title = env.measure(source.title, room, titleHow);
    return { ...(title ? { title } : {}), height: heightOf(title) };
  }
  const { iconGap } = env.lengths;
  const slot = env.iconSize + iconGap;
  const beside = room >= slot + env.iconMinTitle;
  const size = beside ? env.iconSize : Math.min(env.iconSize, room);
  const title = env.measure(source.title, beside ? room - slot : room, titleHow);
  let height = size;
  if (title) height = beside ? Math.max(title.height, size) : size + iconGap + title.height;
  return {
    ...(title ? { title } : {}),
    icon: { size, reference: source.icon, beside },
    height,
  };
}

/** Places a measured header left-aligned at `anchor` or centred on `anchor`, starting at `y`. */
function placeHeader(
  header: MeasuredHeader,
  anchor: number,
  y: number,
  iconGap: number,
  align: 'left' | 'centre'
): { readonly icon?: KanbanIconSlot; readonly title?: PlacedLabel } {
  const start = (width: number): number => (align === 'centre' ? anchor - width / 2 : anchor);
  if (!header.icon)
    return header.title ? { title: placed(header.title, start(header.title.width), y) } : {};
  const { size, reference, beside } = header.icon;
  if (!header.title) return { icon: { x: start(size), y, width: size, height: size, reference } };
  if (beside) {
    const iconX = start(size + iconGap + header.title.width);
    return {
      icon: { x: iconX, y, width: size, height: size, reference },
      title: placed(header.title, iconX + size + iconGap, y),
    };
  }
  return {
    icon: { x: start(size), y, width: size, height: size, reference },
    title: placed(header.title, start(header.title.width), y + size + iconGap),
  };
}

/** One card, its top at `top`, centred on `centre`. */
function cardOf(
  env: Env,
  source: KanbanLayoutCard,
  column: number,
  index: number,
  centre: number,
  top: number
): CardLayout {
  const { lengths } = env;
  const wrap = env.sectionWidth - lengths.wrapInset;
  const header = measureHeader(env, source, wrap, { role: 'node', align: 'left' });
  const ticket = env.measure(source.ticket, wrap, { role: 'node', align: 'left' });
  const assignee = env.measure(source.assigned, wrap, { role: 'node', align: 'right' });
  const width = env.sectionWidth - lengths.cardInset;
  const left = centre - width / 2;
  // Side by side, the ticket starts and the assignee ends `labelInset` in from the card's edges;
  // when the two widths fill that row, which is the wrap (D764), they no longer fit and are
  // stacked (D647).
  const stacked =
    ticket !== undefined &&
    assignee !== undefined &&
    ticket.width + assignee.width >= width - 2 * lengths.labelInset;
  const meta = stacked ? STACKED_META_ROW : env.meta;
  // The ticket row's height: an empty label measures 0 high, so a card without either adds
  // nothing (v12 `heightAdj`, of which the card grows by `meta.grow`).
  const metaRow = stacked
    ? heightOf(ticket) + heightOf(assignee)
    : Math.max(heightOf(ticket), heightOf(assignee));
  const height = header.height + 2 * lengths.cardPadY + metaRow * meta.grow;
  const titleTop = top + lengths.cardPadY - metaRow * meta.lift;
  const metaTop = titleTop + header.height;
  const bar: PriorityBar | undefined =
    source.priority !== undefined && isBarPriority(source.priority)
      ? {
          x: left + lengths.barInsetX,
          y1: top + lengths.barInsetY,
          y2: top + height - lengths.barInsetY,
          width: lengths.barWidth,
          priority: source.priority,
        }
      : undefined;
  return {
    ast: source.ast,
    column,
    index,
    x: left,
    y: top,
    width,
    height,
    ...placeHeader(header, left + lengths.labelInset, titleTop, lengths.iconGap, 'left'),
    ...(ticket ? { ticket: placed(ticket, left + lengths.labelInset, metaTop) } : {}),
    ...(assignee
      ? {
          assignee: placed(
            assignee,
            left + width - lengths.labelInset - assignee.width,
            stacked ? metaTop + heightOf(ticket) : metaTop
          ),
        }
      : {}),
    ...(bar ? { bar } : {}),
  };
}

export function layoutKanban(input: KanbanLayoutInput, ctx: KanbanLayoutContext): KanbanLayout {
  const env = envOf(ctx);
  const { lengths, sectionWidth: W } = env;
  const top = -COLUMN_TOP * W;
  // Headers first: the tallest sets the row every column shares.
  const headers = input.columns.map((c) =>
    measureHeader(env, c, W - lengths.titleInset, { role: 'group' })
  );
  const titleRow = Math.max(lengths.titleRow, ...headers.map((h) => h.height + env.titleRoom));
  const columns: ColumnLayout[] = [];
  const cards: CardLayout[] = [];
  let ordinal = 0;
  input.columns.forEach((source, k) => {
    ordinal++;
    // v12 centres column k (from 1) at `W·k + 5(k − 1)`: the first one's left edge is at W / 2.
    const left = W / 2 + k * (W + lengths.columnGap);
    const centre = left + W / 2;
    const stackTop = top + titleRow;
    let y = stackTop;
    source.cards.forEach((card, i) => {
      const laid = cardOf(env, card, k, i, centre, y);
      cards.push(laid);
      y += laid.height + lengths.cardGap;
    });
    columns.push({
      ast: source.ast,
      ordinal,
      x: left,
      y: top,
      width: W,
      height:
        Math.max(y - stackTop + lengths.stackEnd, lengths.stackMin) + titleRow - lengths.titleRow,
      ...placeHeader(headers[k]!, centre, top, lengths.iconGap, 'centre'),
    });
  });
  const stroke = lengths.stroke;
  // A column's outline is the theme's (D909); in cells a border is a cell, as a card's is.
  const columnStroke =
    ctx.units.id === 'cell' ? stroke : ctx.theme.number('kanbanColumnStrokeWidth');
  return {
    units: ctx.units.id,
    font: env.font,
    sectionWidth: W,
    titleRow,
    radius: lengths.radius,
    stroke,
    columnStroke,
    columns,
    cards,
    bounds: growRect(union(drawnRects({ columns, cards, stroke, columnStroke })), env.padding),
  };
}
