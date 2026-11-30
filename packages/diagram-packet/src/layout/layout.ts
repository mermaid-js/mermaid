/**
 * The packet custom layout (spec #421 T3, `layoutKind: 'custom'`): `PacketModel` in,
 * `PacketLayout` out. It follows v12's `renderer.ts` with the drawing taken out: every label,
 * bit number and the title is measured first through the injected measurer, in `fontFamily`
 * (pitfall 16), then placed where v12 put it. The measurements shrink a label that is wider than
 * its piece (D343), grow a row to a label of more lines than fit it (D740) and grow the bounds
 * (D344); rows of one-line labels keep v12's positions. Every length comes from the metrics
 * table, the checked config or the theme (pitfall 13).
 *
 * v12 bugs fixed on the way: a `paddingX` wider than a piece no longer gives a negative width
 * (D342), and the viewBox no longer clips a title or label that runs past it (D344).
 */
import type { RenderContext } from '@mermaid-js/core';
import {
  layoutLabel,
  type FontKey,
  type LabelSource,
  type MeasuredLabel,
  type Measurer,
  type Run,
} from '@mermaid-js/core/text';
import { packetConfig } from '../config.ts';
import { packetLabelSource } from '../label-source.ts';
import type { PacketModel, PacketPiece } from '../model.ts';
import { FIT_STEPS, NORMAL_WEIGHT, PACKET_METRICS as m } from './metrics.ts';
import type {
  BitNumber,
  PacketLayout,
  PacketPieceLayout,
  PacketRowLayout,
  PlacedLabel,
  Rect,
} from './types.ts';
import { RectUnion } from '@mermaid-js/shared/layout';

/** What the layout reads from the render context. */
export type PacketLayoutContext = Pick<RenderContext, 'config' | 'measurer' | 'theme' | 'warn'> &
  Partial<Pick<RenderContext, 'inline'>>;

/** Lays out a packet diagram in px. */
export function layoutPacket(model: PacketModel, ctx: PacketLayoutContext): PacketLayout {
  // The parse already warned about each option it could not use (`PACKET_CONFIG_INVALID`).
  const checked = packetConfig(ctx.config.packet ?? {}).config;
  const options = { ...checked, bitsPerRow: model.bitsPerRow };
  const { rowHeight, bitWidth, bitsPerRow, paddingX, showBits } = options;
  const descending = options.bitOrder === 'descending';
  const pY = options.paddingY + (showBits ? m.bitsPadding : 0);
  const pitch = rowHeight + pY;

  const family = ctx.theme.value('fontFamily');
  const font = (size: number): FontKey => ({ family, size, weight: NORMAL_WEIGHT });
  // Packet's own theme variables (its table, `plugin.ts`): the theme needs the table.
  const fonts = {
    label: font(ctx.theme.number('packetLabelFontSize')),
    byte: font(ctx.theme.number('packetByteFontSize')),
    title: font(ctx.theme.number('packetTitleFontSize')),
  };
  const strokeWidth = ctx.theme.number('packetBlockStrokeWidth');
  const inline = ctx.inline ? { inline: ctx.inline } : {};
  const measure = (source: LabelSource, f: FontKey): MeasuredLabel =>
    layoutLabel(source.text, f, Infinity, ctx.measurer, { ...source, ...inline });
  // Each label is read once: a field split over rows is measured once per piece.
  const sources = model.fields.map((f) => packetLabelSource(f, ctx));
  const { ascent, descent } = ctx.measurer.metrics(fonts.byte);

  /**
   * A label in a piece `width` wide, shrunk to fit it down to the bit-number size (D343), then
   * truncated with an ellipsis if it still exceeds `width` (D810). The height never shrinks it: a
   * taller label grows its row instead (D740, #1267).
   */
  const fitted = (source: LabelSource, width: number): Fitted => {
    let f = fonts.label;
    let t = measure(source, f);
    const min = Math.min(fonts.label.size, fonts.byte.size);
    // A measurer need not scale with the size, so the last step is the floor itself; any line
    // that still exceeds `width` is truncated with an ellipsis.
    for (let i = 1; t.width > width && f.size > min; i++) {
      const scaled = f.size * (Math.max(width, 0) / t.width);
      f = font(i < FIT_STEPS ? Math.max(min, scaled) : min);
      t = measure(source, f);
    }
    if (t.width <= width) return { text: t, font: f };
    return { text: truncateLabel(t, width, f, ctx.measurer), font: f, fullText: plainText(t) };
  };

  const bitNumber = (
    bit: number,
    role: BitNumber['role'],
    x: number,
    y: number,
    anchor: BitNumber['anchor']
  ): BitNumber => {
    const text = String(bit);
    const w = ctx.measurer.width(text, fonts.byte, 0);
    const left = x - w * ANCHOR_SHARE[anchor];
    return {
      text,
      bit,
      role,
      x,
      y,
      anchor,
      box: { x: left, y: y - ascent, width: w, height: ascent + descent },
    };
  };

  const firstPiece = new Set<number>();
  const widthOf = (p: PacketPiece): number =>
    Math.max(0, (p.end - p.start + 1) * bitWidth - paddingX);
  const piece = (p: PacketPiece, rowY: number, h: number, label: Fitted): PacketPieceLayout => {
    const f = model.fields[p.field]!;
    const bits = p.end - p.start + 1;
    const first = p.start % bitsPerRow;
    const column = descending ? bitsPerRow - first - bits : first;
    const x = column * bitWidth + m.margin;
    const width = widthOf(p);
    const box: Rect = { x, y: rowY, width, height: h };
    const cx = x + width / 2;
    const cy = rowY + h / 2;
    const placed: PlacedLabel = {
      x: cx - label.text.width / 2,
      y: cy - label.text.height / 2,
      width: label.text.width,
      height: label.text.height,
      ...label,
    };
    const bitNumbers: BitNumber[] = [];
    if (showBits) {
      const y = rowY - m.bitNumberGap;
      const [leading, trailing] = descending ? [p.end, p.start] : [p.start, p.end];
      if (bits === 1) bitNumbers.push(bitNumber(leading, 'start', cx, y, 'middle'));
      else {
        bitNumbers.push(bitNumber(leading, 'start', x, y, 'start'));
        bitNumbers.push(bitNumber(trailing, 'end', x + width, y, 'end'));
      }
    }
    const isFirst = !firstPiece.has(p.field);
    firstPiece.add(p.field);
    return {
      field: p.field,
      ast: f.astId,
      first: isFirst,
      start: p.start,
      end: p.end,
      bits,
      box,
      label: placed,
      bitNumbers,
    };
  };

  // v12's fixed pitch, plus what the rows above grew by: a row is as tall as its tallest label
  // (D740), so with one-line labels every position is v12's.
  let grown = 0;
  const rows: PacketRowLayout[] = model.rows.map((pieces, r) => {
    const y = r * pitch + pY + grown;
    const labels = pieces.map((p) => fitted(sources[p.field]!, widthOf(p)));
    const height = labels.reduce((h, l) => Math.max(h, l.text.height), rowHeight);
    grown += height - rowHeight;
    const placed = pieces.map((p, i) => piece(p, y, height, labels[i]!));
    return { y, height, pieces: dropCrowdedEnds(placed) };
  });

  const width = bitWidth * bitsPerRow + 2 * m.margin;
  const height = pitch * (rows.length + 1) - (model.title ? 0 : rowHeight) + grown;

  // The title's first line is centred where v12 centred its one line; more lines grow down. A
  // title taller than the row pitch moves down to sit on the last row instead of over it, the
  // one place a measurement moves something (output changes only where v12 overlapped).
  let title: PlacedLabel | undefined;
  if (model.title) {
    const text = measure(packetLabelSource(model.title, ctx), fonts.title);
    const last = rows[rows.length - 1];
    const bottom = last ? last.y + last.height : -Infinity;
    const y = Math.max(height - pitch / 2 - text.lineHeight / 2, bottom);
    title = {
      x: width / 2 - text.width / 2,
      y,
      width: text.width,
      height: text.height,
      text,
      font: fonts.title,
    };
  }

  const box = new Box();
  box.add({ x: 0, y: 0, width, height });
  const half = strokeWidth / 2;
  for (const row of rows)
    for (const p of row.pieces) {
      const b = p.box;
      box.add({
        x: b.x - half,
        y: b.y - half,
        width: b.width + strokeWidth,
        height: b.height + strokeWidth,
      });
      box.add(p.label);
      for (const n of p.bitNumbers) box.add(n.box);
    }
  if (title) box.add(title);

  return {
    width,
    height,
    options,
    paddingY: pY,
    rows,
    ...(title ? { title } : {}),
    strokeWidth,
    fonts,
    bounds: box.rect(),
  };
}

/**
 * D747 (#1268): an end number that comes within `bitNumberSpace` of another number in its row is
 * dropped, the left one of two end numbers; start numbers always stay. Rows where nothing is
 * crowded come back as they were.
 */
function dropCrowdedEnds(pieces: PacketPieceLayout[]): PacketPieceLayout[] {
  const all = pieces.flatMap((p) => p.bitNumbers).sort((a, b) => a.box.x - b.box.x);
  const dropped = new Set<BitNumber>();
  all.forEach((a, i) => {
    const reach = a.box.x + a.box.width + m.bitNumberSpace;
    for (let j = i + 1; j < all.length && all[j]!.box.x < reach; j++) {
      const b = all[j]!;
      if (dropped.has(a)) return;
      if (dropped.has(b)) continue;
      if (a.role === 'end') dropped.add(a);
      else if (b.role === 'end') dropped.add(b);
    }
  });
  if (dropped.size === 0) return pieces;
  return pieces.map((p) => ({ ...p, bitNumbers: p.bitNumbers.filter((n) => !dropped.has(n)) }));
}

/** A label measured in the font it fits its piece's width in. */
interface Fitted {
  readonly text: MeasuredLabel;
  readonly font: FontKey;
  readonly fullText?: string;
}

const ELLIPSIS = '…';

/** The plain text of a laid-out label before truncation, for the block's `<title>` (D810). */
function plainText(label: MeasuredLabel): string {
  return label.lines.map((line) => line.map((r) => r.text).join('')).join('\n');
}

/**
 * Truncates each line of `label` that exceeds `maxWidth` with a trailing ellipsis (D810, matching
 * D506). When not even an ellipsis fits, the line is dropped; if every line is dropped, an empty
 * `MeasuredLabel` of zero size is returned so nothing overflows an ultra-narrow piece.
 */
function truncateLabel(
  label: MeasuredLabel,
  maxWidth: number,
  font: FontKey,
  measurer: Measurer
): MeasuredLabel {
  const lines: Run[][] = [];
  const widths: number[] = [];
  const indents: number[] = [];
  for (let i = 0; i < label.lines.length; i++) {
    const indent = label.indents[i] ?? 0;
    const width = label.widths[i]!;
    if (width <= maxWidth) {
      lines.push(label.lines[i]!);
      widths.push(width);
      indents.push(indent);
      continue;
    }
    const [runs, cutWidth] = withEllipsis(label.lines[i]!, maxWidth - indent, font, measurer);
    lines.push(runs);
    if (runs.length === 0) {
      widths.push(0);
      indents.push(0);
    } else {
      widths.push(indent + cutWidth);
      indents.push(indent);
    }
  }
  if (lines.every((l) => l.length === 0)) {
    return {
      lines: [],
      indents: [],
      widths: [],
      width: 0,
      height: 0,
      lineHeight: label.lineHeight,
      baseline: label.baseline,
    };
  }
  return { ...label, lines, indents, widths, width: Math.max(0, ...widths) };
}

/** `runs` cut from the end until it and an ellipsis fit in `room`, and its width. */
function withEllipsis(
  runs: readonly Run[],
  room: number,
  font: FontKey,
  measurer: Measurer
): [Run[], number] {
  const out = [...runs];
  let width = out.reduce((s, r) => s + r.width, 0);
  for (;;) {
    const last = out.pop();
    if (last === undefined) {
      const dots = measurer.width(ELLIPSIS, font, 0);
      return dots <= room ? [[{ text: ELLIPSIS, style: 0, width: dots }], dots] : [[], 0];
    }
    const rest = width - last.width;
    const dots = measurer.width(ELLIPSIS, font, last.style);
    if (last.kind !== 'box' && rest + dots <= room) {
      const chars = [...last.text];
      const textOf = (n: number): string => chars.slice(0, n).join('').trimEnd() + ELLIPSIS;
      const widthOf = (n: number): number => measurer.width(textOf(n), font, last.style);
      let lo = 0;
      let hi = chars.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (rest + widthOf(mid) <= room) lo = mid;
        else hi = mid - 1;
      }
      const run: Run = { ...last, text: textOf(lo), width: widthOf(lo) };
      out.push(run);
      return [out, rest + run.width];
    }
    width = rest;
  }
}

/** How much of a text's width lies left of its anchor. */
const ANCHOR_SHARE: Readonly<Record<BitNumber['anchor'], number>> = {
  start: 0,
  middle: 1 / 2,
  end: 1,
};

/** The union of what is drawn. */
const Box = RectUnion;
