// Draws a packet diagram on the text grid (D347): each row a run of boxes sharing borders, two
// columns a bit (32 bits give 65 columns), the rows one table when there are no bit numbers and
// apart when a line of them sits above each row; the title centred below. Junctions come from
// the canvas merging what is drawn (`junction`).
import {
  Canvas,
  cellMeasurer,
  cellWidth,
  drawBox,
  drawText,
  type GlyphSet,
} from '@mermaid-js/core/ascii';
import {
  boxOwnership,
  flatRuns,
  losesEmphasis,
  markRuns,
  type StyleCells,
} from '@mermaid-js/shared/ascii/styles';
import type { CellPadding } from '@mermaid-js/core/layout';
import {
  layoutLabel,
  type InlineSpans,
  type LabelOptions,
  type MeasuredLabel,
} from '@mermaid-js/core/text';
import type { MarkdownWarningContext } from '@mermaid-js/core/text/markdown-warning';
import { packetLabelSource } from '../label-source.ts';
import type { PacketField, PacketModel, PacketPiece } from '../model.ts';
import { centredTitleLines, cut } from '@mermaid-js/shared/ascii';

/** Columns a bit takes; a piece of `n` bits is `COLUMNS * n + 1` wide, borders included. */
const COLUMNS = 2;

export interface DrawOptions {
  readonly glyphs: GlyphSet;
  readonly styleCells?: StyleCells;
  readonly showBits: boolean;
  readonly descending: boolean;
  /** `ascii.padding` (D77): `roomy` puts a blank line above and below each label. */
  readonly padding: CellPadding;
  /** `ascii.maxWidth`: a longer title wraps to it (or to the drawing, when that is wider). */
  readonly maxWidth?: number;
  readonly inline?: InlineSpans;
  /** The render's config and warnings, for the label handler (#1368). */
  readonly config: MarkdownWarningContext['config'];
  readonly warn: MarkdownWarningContext['warn'];
}

/** What text cannot show of the bold and italic it was given. */
export interface Emphasis {
  /** Indices of the fields whose label is bold or italic. */
  readonly fields: readonly number[];
  /** Whether the title is. */
  readonly title: boolean;
}

export interface Drawn {
  readonly text: string;
  readonly emphasis: Emphasis;
}

/** The cell measurer ignores the font; one key serves every text. */
const FONT = { family: '', size: 1, weight: 400 } as const;

/** A label's lines as plain text (core label layout: entities decoded, `<br>` broken). */
function plainLines(label: MeasuredLabel): string[] {
  return label.lines.map((line) => line.map((r) => r.text).join(''));
}

interface Placed {
  readonly x: number;
  readonly text: string;
}

/**
 * The bit numbers of one piece, where the SVG puts them: a one-bit piece's number centred over
 * its cell, a wider piece's leading bit from its first cell and trailing bit up to its last.
 */
function bitNumbers(p: PacketPiece, x: number, descending: boolean): Placed[] {
  const bits = p.end - p.start + 1;
  const [leading, trailing] = descending ? [p.end, p.start] : [p.start, p.end];
  const first = x + 1;
  const last = x + COLUMNS * bits - 1;
  if (bits === 1) {
    const t = String(leading);
    return [{ x: Math.max(0, first - Math.floor((t.length - 1) / 2)), text: t }];
  }
  const t = String(trailing);
  return [
    { x: first, text: String(leading) },
    { x: last - t.length + 1, text: t },
  ];
}

function markField(
  canvas: Canvas,
  x: number,
  y: number,
  measured: MeasuredLabel,
  shown: string,
  truncated: boolean
) {
  const owners = canvas.ownership;
  if (!owners) return;
  const length = cellWidth(shown);
  owners.mark(x, y, length, { role: 'label' });
  markRuns(
    owners.mark.bind(owners),
    x,
    y,
    flatRuns(measured.lines, false),
    length - Number(truncated)
  );
}

/** Draws `model`; returns the text and what it could not show. */
export function drawPacket(model: PacketModel, options: DrawOptions): Drawn {
  const { glyphs, showBits, descending } = options;
  const { bitsPerRow } = model;
  // Core's glyph sets have no ellipsis; `~` keeps the `ascii` charset pure ASCII.
  const mark = glyphs.name === 'unicode' ? '…' : '~';
  const labelOptions: LabelOptions = options.inline ? { inline: options.inline } : {};
  const reading: MarkdownWarningContext = {
    config: options.config,
    warn: options.warn,
    ...(options.inline ? { inline: options.inline } : {}),
  };
  const measure = (label: string | PacketField): MeasuredLabel => {
    const source = packetLabelSource(label, reading);
    return layoutLabel(source.text, FONT, Infinity, cellMeasurer, { ...source, ...labelOptions });
  };
  const labels = model.fields.map(measure);
  const title = model.title ? measure(model.title) : undefined;
  const emphasis: Emphasis = {
    fields: labels.flatMap((l, i) => (losesEmphasis(l, !!options.styleCells) ? [i] : [])),
    title: title !== undefined && losesEmphasis(title, !!options.styleCells),
  };
  // A label is one line in text: its lines join with a space.
  const labelText = labels.map((l) => plainLines(l).join(' ').trim());

  const labelPad = options.padding === 'roomy' ? 1 : 0;
  const boxHeight = 3 + 2 * labelPad;
  // Without bit numbers the rows share their borders (one table); with them, a number line
  // sits above each row's boxes.
  const rowStride = showBits ? boxHeight + 1 : boxHeight - 1;
  const firstBoxLine = showBits ? 1 : 0;
  const canvas = new Canvas(0, 0, options.styleCells);
  model.rows.forEach((pieces, r) => {
    const y = r * rowStride + firstBoxLine;
    const numbers: Placed[] = [];
    for (const p of pieces) {
      const bits = p.end - p.start + 1;
      const first = p.start % bitsPerRow;
      const column = descending ? bitsPerRow - first - bits : first;
      const x = column * COLUMNS;
      const width = COLUMNS * bits + 1;
      const rect = { x, y, width, height: boxHeight };
      boxOwnership(canvas, undefined, rect);
      drawBox(canvas, glyphs, rect);
      const inner = width - 2;
      const label = cut(labelText[p.field]!, inner, mark);
      if (label !== '') {
        const left = x + 1 + Math.floor((inner - cellWidth(label)) / 2);
        const atY = y + 1 + labelPad;
        drawText(canvas, left, atY, label);
        markField(canvas, left, atY, labels[p.field]!, label, label !== labelText[p.field]);
      }
      if (showBits) numbers.push(...bitNumbers(p, x, descending));
    }
    // Left to right, a number that would touch or overlap the one drawn before it is left out,
    // so two never read as one: the next may start only after a blank column.
    if (canvas.ownership) canvas.ownership.owner = { role: 'axis' };
    numbers.sort((a, b) => a.x - b.x);
    let nextFree = 0;
    for (const n of numbers) {
      if (n.x < nextFree) continue;
      drawText(canvas, n.x, y - 1, n.text);
      nextFree = n.x + n.text.length + 1;
    }
  });

  canvas.ownership?.finish(0, 0, []);
  return { text: finish(canvas, title, options), emphasis };
}

/** The rows' text with the title's lines centred under them. */
function finish(canvas: Canvas, title: MeasuredLabel | undefined, options: DrawOptions): string {
  const body = canvas.toString();
  const lines = body === '' ? [] : body.split('\n');
  if (!title) return lines.join('\n');
  const width = Math.max(0, ...lines.map(cellWidth));
  const titleLines = centredTitleLines(
    plainLines(title).map((line) => line.trim()),
    width,
    options.maxWidth
  );
  if (options.styleCells) markTitle(options.styleCells, title, titleLines, lines.length);
  return [...lines, ...titleLines].join('\n');
}

/** The title can wrap between words. Match each visible grapheme with its measured style in
 * source order while omitting the whitespace consumed by centering or wrapping. */
function markTitle(mark: StyleCells, title: MeasuredLabel, lines: string[], top: number): void {
  const tokens = flatRuns(title.lines, false).flatMap((r) => (r.text.trim() ? [r] : []));
  let token = 0;
  for (const [i, line] of lines.entries()) {
    mark(0, top + i, cellWidth(line), { role: 'label' });
    let from = 0;
    while (token < tokens.length) {
      const current = tokens[token]!;
      const at = line.indexOf(current.text, from);
      if (at < 0) break;
      markRuns(mark, cellWidth(line.slice(0, at)), top + i, [current]);
      from = at + current.text.length;
      token++;
    }
  }
}
