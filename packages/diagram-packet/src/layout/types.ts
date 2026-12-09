/**
 * PacketLayout: the plain-data result of the packet custom layout (`layoutKind: 'custom'`, spec
 * #421 §Layout). Every length is in px (D216), in the diagram's coordinates: the renderer draws
 * them as they are, with no transform of its own. Rectangles have their top-left corner at `x`,
 * `y`.
 */
import type { AstId } from '@mermaid-js/core/parser-kit';
import type { FontKey } from '@mermaid-js/core/text';
import type { PlacedLabel as Label, Rect } from '@mermaid-js/shared/layout';
import type { PacketConfig } from '../config.ts';

export type { Rect };

/**
 * A measured label and the box it takes. Draw it with `SvgWriter.label()` at the box's centre,
 * in `font`. When truncated with an ellipsis to stay inside its piece (D810), `fullText` holds
 * the untruncated plain text for the block's `<title>`.
 */
export interface PlacedLabel extends Label {
  readonly font: FontKey;
  readonly fullText?: string;
}

/** One bit number, v12's `text.packetByte`: its baseline at `y`, anchored at `x`. */
export interface BitNumber {
  readonly text: string;
  /** The bit it numbers. */
  readonly bit: number;
  /** v12's classes `packetByte start` / `packetByte end`. */
  readonly role: 'start' | 'end';
  readonly x: number;
  /** The baseline (`dominant-baseline: auto`), `bitNumberGap` above the row. */
  readonly y: number;
  readonly anchor: 'start' | 'middle' | 'end';
  /** The measured box the number covers, for the bounds. */
  readonly box: Rect;
}

/** One piece of a field in one row: v12's `rect.packetBlock`, its label and bit numbers. */
export interface PacketPieceLayout {
  /** Index into `PacketModel.fields`. */
  readonly field: number;
  /** The field's AST id; `first` says whether this piece carries its `data-ast` (D345). */
  readonly ast: AstId;
  readonly first: boolean;
  /** First and last bit of the piece (absolute bit numbers). */
  readonly start: number;
  readonly end: number;
  /** `end - start + 1`. */
  readonly bits: number;
  /** The rectangle: `bits * bitWidth - paddingX` wide (never below 0, D342), the row's height tall. */
  readonly box: Rect;
  /**
   * The field's label, centred on the box; its font shrinks when it is wider than the box, down
   * to the bit-number size (D343), then overflowing lines truncate with an ellipsis and `fullText`
   * keeps the untruncated text (D810). A taller label grows the row (D740).
   */
  readonly label: PlacedLabel;
  /**
   * None without `showBits`; one, centred, for a one-bit piece; else leading and trailing. A
   * number that would meet another is left out (D747, D861).
   */
  readonly bitNumbers: readonly BitNumber[];
  /**
   * The bit numbers left out because they would meet another number in the row (D747, D861),
   * each where it would have been drawn; absent when none is. Not drawn: the layout invariants
   * read it, to check that a number is missing only where it is crowded.
   */
  readonly droppedBitNumbers?: readonly BitNumber[];
}

export interface PacketRowLayout {
  /** The row's top: `pY` below the row above's bottom, `pY` for the first (v12's `r * (rowHeight + pY) + pY`). */
  readonly y: number;
  /** `rowHeight`, or the row's tallest label when that is taller (D740). */
  readonly height: number;
  /** In model order (bit order); `descending` mirrors their `x`, not their order. */
  readonly pieces: readonly PacketPieceLayout[];
}

export interface PacketLayout {
  /** v12's canvas: `bitWidth * bitsPerRow + 2` wide. */
  readonly width: number;
  /**
   * `pY` below the last row's bottom, plus `rowHeight` for a title: v12's
   * `(rowHeight + pY) * (rows + 1) - (title ? 0 : rowHeight)` while no row grows (D740).
   */
  readonly height: number;
  /** The checked `packet` options the layout used (`packetConfig`), `bitsPerRow` the model's. */
  readonly options: PacketConfig;
  /** `pY`: `paddingY`, plus `bitsPadding` with `showBits` (v12 `db.ts:26-28`). */
  readonly paddingY: number;
  readonly rows: readonly PacketRowLayout[];
  /** The title, its first line centred on (`width / 2`, `height - (rowHeight + pY) / 2`). */
  readonly title?: PlacedLabel;
  /** The pieces' stroke width (`packetBlockStrokeWidth`). */
  readonly strokeWidth: number;
  /** The fonts measured in: labels start at `label` (and may shrink), bit numbers, title. */
  readonly fonts: {
    readonly label: FontKey;
    readonly byte: FontKey;
    readonly title: FontKey;
  };
  /** v12's viewBox, grown to cover everything drawn (D344). */
  readonly bounds: Rect;
}
