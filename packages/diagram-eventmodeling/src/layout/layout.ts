/**
 * The event modeling custom layout (spec #527 T3, `layoutKind: 'custom'`): `EventModel` in,
 * `EventModelLayout` out. It places what `eventModelStructure` gives (lanes, boxes, relations,
 * in v12's order) as v12's `getState()` and renderer did (`db.ts:381-498`, `renderer.ts`),
 * without the drawing or module state (R-ARCH-4). Every text is measured first, through core's
 * label layout and the injected measurer (pitfall 16); every length comes from the metrics table
 * (pitfall 13).
 *
 * Kept from v12: the first box at x 250; a box in the lane of the frame before it 10 after that
 * lane's right edge, else 80 before the previous box's `r` (`x + w + 10`), the stagger; boxes
 * top-aligned 15 below their lane's top; a box `clamp(text + 20, 80, 450) + 20` by
 * `clamp(text + 20, 80, 750) + 20`; lanes in index order, 10 apart, `max(70, tallest) + 30`
 * high, from x 0 to 15 past `maxR`; the lane label's baseline at `(30, lane.y + 30)`; relations
 * between lanes one segment from ⅔ of the source's width to ⅓ of the target's, bottom to top or
 * top to bottom, with v12's 10 × 7 head, tip at the end.
 *
 * Changed, as decided: each box at `max(stagger, lane.r + 10)`, so boxes never overlap (D521); a
 * relation within a lane from the source's right edge to the target's left edge, at each box's
 * middle (D521), and one that skips a box of its lane under the row instead (D659, `under.ts`),
 * the lanes holding one grown to fit while every box keeps v12's top; box text is the bold name and the data in mono, as written (D523), wrapped at
 * 430, measured with the theme font; the margin is `eventmodeling.padding` around what is drawn
 * (D224). New: a frame that names itself as its source gets a loop under its box's bottom edge
 * (bottom-right by default, moving to bottom-left or centre when a downward departure would cross
 * it; D659, #1457; v12 drew a line through the box), and text past the greatest box height is left
 * out and flagged (v12 clipped it). Relations leaving one side of a box leave from distinct points,
 * and one between lanes that would meet another box goes around it (D743, `detour.ts`).
 */
import type { RenderContext, Warning } from '@mermaid-js/core';
import {
  layoutLabel,
  layoutLiteralLine,
  Style,
  type FontKey,
  type LabelRole,
  type MeasuredLabel,
  type Run,
} from '@mermaid-js/core/text';
import { tagsOnly } from '@mermaid-js/core/text/tags-only';
import { EVENTMODELING_LAYOUT_FALLBACK } from '../codes.ts';
import { eventModelingConfig } from '../config.ts';
import type { EventModel, EventModelFrame } from '../model.ts';
import {
  eventModelStructure,
  type EventModelRelation,
  type EventModelStructure,
} from '../structure.ts';
import { expandTabs } from '../tabs.ts';
import { detourRoutes, type DetourLine } from './detour.ts';
import { drawn, headAt } from './geometry.ts';
import {
  EVENTMODELING_METRICS as M,
  FONT_WEIGHT,
  share,
  SOURCE_ANCHOR,
  SWIMLANE_MAX_FRAMES,
  TARGET_ANCHOR,
} from './metrics.ts';
import { planDepartures, upward, type LoopLegs } from './self-loop.ts';
import { swimlaneEventModel } from './swimlane.ts';
import { planUnder, type UnderRoute } from './under.ts';
import type {
  EventModelBoxLayout,
  EventModelLaneLayout,
  EventModelLayout,
  EventModelRelationLayout,
  EventModelRoute,
  EventModelTextLook,
  PlacedLabel,
  Point,
  Rect,
} from './types.ts';
import { unionRects } from '@mermaid-js/shared/layout';
import { growRect } from '@mermaid-js/core/layout';

/**
 * What the layout reads from the render context (`warn` for `EVENTMODELING_CONFIG_INVALID`,
 * `inline` for the HTML tags its labels lose).
 */
export type EventModelLayoutContext = Pick<RenderContext, 'config' | 'measurer' | 'theme'> &
  Partial<Pick<RenderContext, 'warn' | 'inline' | 'units'>>;

interface Env {
  /** A literal data line with its interior spacing preserved. */
  data(text: string, wrap: number): MeasuredLabel;
  /** A box name: `text` in the name's weight, wrapped at `wrap`. */
  name(text: string, wrap: number): MeasuredLabel;
  /** A lane label: `text` in the lane label font, not wrapped, its letter spacing in its width. */
  laneLabel(text: string): MeasuredLabel;
  /** The width of `text` in mono. */
  monoWidth(text: string): number;
  readonly look: EventModelTextLook;
}

/** How a weight is measured and drawn: a run style on the layout's font, or a font weight. */
interface Weighted {
  readonly style: number;
  readonly weight: number;
}

/**
 * A `weight` variable's value: `bold` is v12's bold run style in the normal font, so a theme
 * that keeps it measures and draws as before; `normal` is plain; a number is the font's weight.
 */
function weighted(value: string): Weighted {
  if (value === 'bold') return { style: Style.Bold, weight: FONT_WEIGHT };
  const n = Number(value);
  return { style: 0, weight: Number.isFinite(n) ? n : FONT_WEIGHT };
}

/**
 * `label` with `spacing` after each of its characters in its widths, as `letter-spacing` draws
 * it. The label itself when there is no spacing.
 */
function spaced(label: MeasuredLabel, spacing: number): MeasuredLabel {
  if (spacing === 0) return label;
  const widths = label.widths.map((w, k) => {
    let chars = 0;
    for (const run of label.lines[k] ?? []) chars += [...run.text].length;
    return w + spacing * chars;
  });
  return { ...label, widths, width: Math.max(0, ...widths) };
}

/** The label and width measurements of one layout, in its font and the theme's text settings. */
function environment(
  font: FontKey,
  { measurer, inline, theme, units, config }: EventModelLayoutContext
): Env {
  // No inline boxes here.
  const options = { inline: tagsOnly(inline) };
  const label = (
    text: string,
    wrap: number,
    key: FontKey,
    style: number,
    role: LabelRole
  ): MeasuredLabel => layoutLabel(text, key, wrap, measurer, { ...options, style, role });
  const name = weighted(theme.value('emNameFontWeight'));
  const nameFont: FontKey = { ...font, weight: name.weight };
  const lane = weighted(theme.value('emSwimlaneLabelFontWeight'));
  const laneFont: FontKey = {
    family: font.family,
    size: theme.number('emSwimlaneLabelFontSize'),
    weight: lane.weight,
  };
  const laneSpacing = theme.number('emSwimlaneLabelLetterSpacing');
  return {
    data:
      units?.id === 'cell' && config.ascii?.charset === 'ascii'
        ? (text, wrap) => layoutLiteralLine(text, font, wrap, measurer, Style.Mono)
        : (text, wrap) => label(literal(text), wrap, font, Style.Mono, 'node'),
    name: (text, wrap) => label(text, wrap, nameFont, name.style, 'node'),
    laneLabel: (text) => spaced(label(text, Infinity, laneFont, lane.style, 'group'), laneSpacing),
    monoWidth: (text) => measurer.width(text, font, Style.Mono),
    look: {
      radius: theme.number('emBoxRadius'),
      laneRadius: theme.number('emSwimlaneRadius'),
      ...(name.weight === FONT_WEIGHT ? {} : { nameWeight: name.weight }),
      laneFont,
      laneSpacing,
    },
  };
}

/** The boxes sized from their text and placed left to right (D521), with each lane's tallest. */
function sizeBoxes(
  model: EventModel,
  structure: EventModelStructure,
  env: Env
): {
  sized: Omit<EventModelBoxLayout, 'y' | 'name' | 'data'>[];
  texts: BoxText[];
  laneTallest: number[];
} {
  const laneRight: (number | undefined)[] = structure.lanes.map(() => undefined);
  const laneTallest: number[] = structure.lanes.map(() => 0);
  const sized: Omit<EventModelBoxLayout, 'y' | 'name' | 'data'>[] = [];
  const texts: BoxText[] = [];
  let previous: { x: number; width: number } | undefined;
  for (const box of structure.boxes) {
    const frame = model.frames[box.frame] as EventModelFrame;
    const text = boxText(env, box.name, box.data);
    const width = clamp(text.width + 2 * M.boxTextPadding, M.boxMinWidth, M.boxMaxWidth);
    const height = clamp(text.height + 2 * M.boxTextPadding, M.boxMinHeight, M.boxMaxHeight);
    const w = width + 2 * M.boxPadding;
    const h = height + 2 * M.boxPadding;
    const right = laneRight[box.lane];
    let x: number = M.contentStartX;
    if (previous) {
      const stagger = previous.x + previous.width + 2 * M.boxPadding - M.boxOverlap;
      x = right === undefined ? stagger : Math.max(stagger, right + M.boxPadding);
    }
    laneRight[box.lane] = x + w;
    laneTallest[box.lane] = Math.max(laneTallest[box.lane] ?? 0, h);
    previous = { x, width: w };
    texts.push(text);
    sized.push({
      frame: box.frame,
      ast: frame.astId,
      kind: frame.kind,
      lane: box.lane,
      x,
      width: w,
      height: h,
      ...(text.clipped ? { clipped: true as const } : {}),
    });
  }
  return { sized, texts, laneTallest };
}

/** Lays out an event model in px. */
export function layoutEventModel(
  model: EventModel,
  ctx: EventModelLayoutContext
): EventModelLayout {
  const font: FontKey = {
    family: ctx.theme.value('fontFamily'),
    size: ctx.theme.number('fontSize'),
    weight: FONT_WEIGHT,
  };
  const env = environment(font, ctx);
  const { padding } = eventModelingConfig(ctx.config.eventmodeling, ctx.warn ?? ignore);
  const structure = eventModelStructure(model);
  const { sized, texts, laneTallest } = sizeBoxes(model, structure, env);
  // D949 (#9358): core's swimlane engine places and routes, unless `layout: staggered` asks for
  // the type's own layout or the model is too large for the engine.
  if (useSwimlane(ctx.config.layout, model.frames.length, ctx.warn ?? ignore))
    return swimlaneEventModel({
      structure,
      sized,
      laneLabel: (label) => env.laneLabel(label),
      placeText: (k, rect) => placeText(texts[k] as BoxText, rect),
      config: ctx.config,
      font,
      look: env.look,
      padding,
    });
  let maxR = 0;
  for (const b of sized) maxR = Math.max(maxR, b.x + b.width + M.boxPadding);

  // The routes under a row (D659), in depths below the lane top, so their lanes can grow.
  const under = planUnder(structure.relations, sized, structure.lanes.length);

  // Lanes: stacked in index order.
  const lanes: EventModelLaneLayout[] = [];
  let y = 0;
  for (const [k, lane] of structure.lanes.entries()) {
    // A lane holding a route under its row or a self loop reaches `lanePadding` below it (D659).
    const fit = Math.max(M.laneMinHeight, laneTallest[k] ?? 0) + 2 * M.lanePadding;
    const height = Math.max(fit, (under.depth[k] as number) + M.lanePadding);
    const text = env.laneLabel(lane.label);
    const labelAt = { x: M.laneLabelX, y: y + M.laneLabelY };
    lanes.push({
      index: lane.index,
      band: lane.band,
      ...(lane.namespace === undefined ? {} : { namespace: lane.namespace }),
      id: `lane:${lane.index}`,
      x: 0,
      y,
      width: maxR + M.lanePadding,
      height,
      labelAt,
      label: placed(text, labelAt.x, labelAt.y - text.baseline),
    });
    y += height + M.laneGap;
  }

  const boxes: EventModelBoxLayout[] = sized.map((b, k) => {
    const top = (lanes[b.lane]?.y ?? 0) + M.lanePadding;
    return { ...b, y: top, ...placeText(texts[k] as BoxText, { ...b, y: top }) };
  });

  const { departures, loops } = planDepartures(
    structure.relations,
    boxes,
    lanes,
    underBoxesOf(under.routes, structure.relations)
  );
  const first = structure.relations.map((r, k) =>
    relationOf(r, boxes, lanes, under.routes.get(k), departures.get(k), loops.get(r.source))
  );
  // A relation between lanes that would meet another box takes a detour (D743).
  const lines = detourRoutes(first, boxes, lanes);
  const relations = first.map((r, k) => {
    const { points, noDetour } = lines[k] as DetourLine;
    return { ...r, points, head: headOf(points), ...(noDetour ? { noDetour } : {}) };
  });
  return {
    font,
    ...env.look,
    lanes,
    boxes,
    relations,
    padding,
    bounds: growRect(union(drawn(lanes, boxes, relations)), padding),
  };
}

/** For a layout run without a `warn` sink (unit tests, the invariants). */
const ignore = (): void => undefined;

/**
 * Whether the swimlane layout draws the model (D949): for every `layout` but `staggered`, the
 * type's own layout, and only up to `SWIMLANE_MAX_FRAMES` frames. Past that, `staggered` draws
 * it, with one `EVENTMODELING_LAYOUT_FALLBACK`. A layout name event modeling has no use for
 * (`elk`, `layered`, often set for a whole site) draws swimlane without a warning.
 */
function useSwimlane(
  layout: string | undefined,
  frames: number,
  warn: (w: Warning) => void
): boolean {
  if (layout === 'staggered') return false;
  if (frames <= SWIMLANE_MAX_FRAMES) return true;
  warn({
    code: EVENTMODELING_LAYOUT_FALLBACK,
    message: `This event model has ${frames} frames, more than the ${SWIMLANE_MAX_FRAMES} the swimlane layout draws; it is drawn with layout: staggered`,
    path: 'layout',
  });
  return false;
}

/** The box indices that have an `under` route ending on their bottom edge. */
function underBoxesOf(
  routes: ReadonlyMap<number, UnderRoute>,
  relations: readonly EventModelRelation[]
): Set<number> {
  const out = new Set<number>();
  for (const k of routes.keys()) {
    const r = relations[k] as EventModelRelation;
    out.add(r.source);
    out.add(r.target);
  }
  return out;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const placed = (text: MeasuredLabel, x: number, y: number): PlacedLabel => ({
  x,
  y,
  width: text.width,
  height: text.height,
  text,
});

/** A box's measured text: the name, the data, and the area they take together. */
interface BoxText {
  readonly name: MeasuredLabel;
  readonly data?: MeasuredLabel;
  /** Between the name and the data: one blank line (v12's `<br/><br/>`). */
  readonly gap: number;
  readonly width: number;
  readonly height: number;
  readonly clipped: boolean;
}

/**
 * The name (in its weight) and data (mono, D523), each wrapped at 430, and lines past what the greatest
 * box holds left out: the data's from the end first, then the name's.
 */
function boxText(env: Env, name: string, data: string | undefined): BoxText {
  const room = M.boxMaxHeight - 2 * M.boxTextPadding;
  const fullName = env.name(name, M.textWrap);
  const nameLabel = upTo(fullName, room);
  const gap = nameLabel.lineHeight;
  // Empty data (`""`, `{}`, a `[[ref]]` to an empty block) is no data: no gap, no line.
  const fullData = data === undefined || data === '' ? undefined : dataLabel(env, data);
  const dataLabelFit =
    fullData === undefined ? undefined : upTo(fullData, room - nameLabel.height - gap);
  const shown = dataLabelFit && dataLabelFit.lines.length > 0 ? dataLabelFit : undefined;
  const clipped =
    nameLabel.lines.length < fullName.lines.length ||
    (fullData !== undefined && (shown?.lines.length ?? 0) < fullData.lines.length);
  return {
    name: nameLabel,
    ...(shown ? { data: shown } : {}),
    gap,
    width: Math.max(nameLabel.width, shown?.width ?? 0),
    // Clipped text keeps the box at its greatest height, as in v12.
    height: clipped ? room : nameLabel.height + (shown ? gap + shown.height : 0),
    clipped,
  };
}

/** The characters core's label layout reads as markup in plain text, as character references. */
const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '\\': '&#92;' };
const MARKUP = /[&<\\]/g;
const BLANKS = /[ \t]/g;

/**
 * `text` as written, through core's label layout (D523): `&`, `<` and `\` become character
 * references, which the layout decodes back to the characters after it has read tags, entities
 * and `\n` breaks, so none is read as markup and each is measured as drawn; each blank is a
 * no-break space, so a run of them stays (v12's `&nbsp;`) while a line can still wrap there. No
 * core change.
 */
const literal = (text: string): string =>
  text.replace(MARKUP, (m) => ESCAPES[m] ?? m).replace(BLANKS, '\u00a0');

/**
 * The data as one left-aligned label in mono: each source line laid out on its own, as written
 * ({@link literal}), wrapped at 430 less its indentation, which `indents` keeps. Tabs go to
 * the next tab stop first (`expandTabs`; the parser's data text has none left). A blank line
 * stays a blank line.
 */
function dataLabel(env: Env, text: string): MeasuredLabel {
  const lines: Run[][] = [];
  const indents: number[] = [];
  const widths: number[] = [];
  let lineHeight = 0;
  let baseline = 0;
  for (const written of text.split('\n')) {
    const source = expandTabs(written);
    const body = source.trimStart();
    const lead = source.slice(0, source.length - body.length);
    const indent = lead === '' ? 0 : Math.min(env.monoWidth(lead), M.textWrap / 2);
    const label = env.data(body, M.textWrap - indent);
    lineHeight = label.lineHeight;
    baseline = label.baseline;
    if (label.lines.length === 0) {
      lines.push([]);
      indents.push(0);
      widths.push(0);
      continue;
    }
    for (const [i, line] of label.lines.entries()) {
      lines.push(line);
      indents.push(indent + (label.indents[i] ?? 0));
      widths.push(indent + (label.widths[i] ?? 0));
    }
  }
  return measured({ lines, indents, widths, lineHeight, baseline, left: true });
}

/** The lines of a label and how they are set. */
interface LabelParts {
  readonly lines: Run[][];
  readonly indents: number[];
  readonly widths: number[];
  readonly lineHeight: number;
  readonly baseline: number;
  readonly left: boolean;
}

function measured({
  lines,
  indents,
  widths,
  lineHeight,
  baseline,
  left,
}: LabelParts): MeasuredLabel {
  let width = 0;
  for (const w of widths) width = Math.max(width, w);
  return {
    lines,
    indents,
    widths,
    width,
    height: lines.length * lineHeight,
    lineHeight,
    baseline,
    ...(left ? { left } : {}),
  };
}

/** `label` with only the lines that fit in `room`. */
function upTo(label: MeasuredLabel, room: number): MeasuredLabel {
  if (label.height <= room) return label;
  const n = label.lineHeight > 0 ? Math.max(0, Math.floor(room / label.lineHeight)) : 0;
  return measured({
    lines: label.lines.slice(0, n),
    indents: label.indents.slice(0, n),
    widths: label.widths.slice(0, n),
    lineHeight: label.lineHeight,
    baseline: label.baseline,
    left: label.left === true,
  });
}

/**
 * The text block centred in the box (v12's middle-aligned table cell inside the 10 px inset):
 * the name centred on the box, the data starting at the text area's left edge.
 */
function placeText(
  text: BoxText,
  { x, y, width, height }: Rect
): Pick<EventModelBoxLayout, 'name' | 'data'> {
  const inset = M.boxPadding + M.boxTextPadding;
  const top = y + (height - text.height) / 2;
  const name = placed(text.name, x + (width - text.name.width) / 2, top);
  if (!text.data) return { name };
  return { name, data: placed(text.data, x + inset, top + text.name.height + text.gap) };
}

/** A relation's route and first line; {@link detourRoutes} may redraw it and the head follows. */
function relationOf(
  r: EventModelRelation,
  boxes: readonly EventModelBoxLayout[],
  lanes: readonly EventModelLaneLayout[],
  below: UnderRoute | undefined,
  leaves: number | undefined,
  legs: LoopLegs | undefined
): Omit<EventModelRelationLayout, 'head'> {
  const s = boxes[r.source] as EventModelBoxLayout;
  const t = boxes[r.target] as EventModelBoxLayout;
  const laneTop = lanes[s.lane]?.y ?? 0;
  const [route, points] =
    bentRoute(r, s, t, laneTop, below, legs) ??
    straightRoute(s, t, upward(r, boxes, lanes), leaves);
  return {
    source: r.source,
    target: r.target,
    inferred: r.inferred,
    id: r.id,
    ...(r.astId === undefined ? {} : { astId: r.astId }),
    route,
    points,
  };
}

type Routed = [EventModelRoute, Point[]];

/** A self loop, or a relation under its row (D659); `undefined` for any other. */
function bentRoute(
  r: EventModelRelation,
  s: Rect,
  t: Rect,
  laneTop: number,
  below: UnderRoute | undefined,
  legs: LoopLegs | undefined
): Routed | undefined {
  if (r.source === r.target) {
    const [from, end] = legs as LoopLegs;
    return ['self', underRow(s, s, from, end, s.y + s.height + M.selfLoopDepth)];
  }
  if (!below) return undefined;
  return ['under', underRow(s, t, below.from, below.to, laneTop + below.depth)];
}

/**
 * A relation to the next box of its lane (`along`, D521), or between lanes: v12's segment to ⅓
 * of the target's width, from `leaves` on the source's edge (D743; v12's ⅔ when it is the only
 * relation leaving that side).
 */
function straightRoute(
  s: EventModelBoxLayout,
  t: EventModelBoxLayout,
  up: boolean | undefined,
  leaves: number | undefined
): Routed {
  if (up === undefined)
    return [
      'along',
      [
        { x: s.x + s.width, y: s.y + s.height / 2 },
        { x: t.x, y: t.y + t.height / 2 },
      ],
    ];
  return [
    up ? 'up' : 'down',
    [
      { x: leaves ?? s.x + share(s.width, SOURCE_ANCHOR), y: up ? s.y : s.y + s.height },
      { x: t.x + share(t.width, TARGET_ANCHOR), y: up ? t.y + t.height : t.y },
    ],
  ];
}

/** Down from the source's bottom at `from`, across at `channel`, up into the target's at `to`. */
function underRow(s: Rect, t: Rect, from: number, to: number, channel: number): Point[] {
  return [
    { x: from, y: s.y + s.height },
    { x: from, y: channel },
    { x: to, y: channel },
    { x: to, y: t.y + t.height },
  ];
}

/** v12's arrowhead (`0 0, 10 3.5, 0 7`, tip at the line's end) along the last segment. */
function headOf(points: readonly Point[]): [Point, Point, Point] {
  const tip = points[points.length - 1] as Point;
  const from = points[points.length - 2] ?? tip;
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const length = Math.hypot(dx, dy);
  return headAt(tip, length > 0 ? dx / length : 0, length > 0 ? dy / length : 1);
}

const union = unionRects;
