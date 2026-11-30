/**
 * The JSON diagram's px metrics table (spec #1519, pitfall 13): every length the layout and
 * the renderer use that is not a theme variable. The values follow the design canvas: with the
 * redux font (14 px, a 16.1 px line) a header is 36.1 px high and a row 32.1 px, as the canvas's
 * 36 px and 32 px, and there are 14 px of padding at the sides. The border's width, the corner
 * radius and the drop shadow are the theme's (`strokeWidth`, `radius`, `dropShadow`).
 */
import type { LayoutMetrics } from '@mermaid-js/core/layout';

export const JSON_METRICS = Object.freeze({
  /** Between the box's side and its text. */
  padX: 14,
  /** Above and below a row's text. */
  rowPadY: 8,
  /** Above and below the header's text. */
  headerPadY: 10,
  /** Between the key column and the value column. */
  columnGap: 16,
  /** A colour swatch's side, and the gap between it and the value's text. */
  swatch: 12,
  swatchGap: 8,
  swatchRadius: 3,
  /** The header's font weight: bold. */
  headerWeight: 700,
  /** The width of the rule under the header and of the rules between rows. */
  rule: 1,
  /** The width of an edge (D795). */
  edge: 1.5,
  /** A port dot's radius and the width of its ring. */
  portRadius: 4,
  portRing: 2,
  /**
   * The collapsed marker of a folded row (#1527, D795, D796): three dots `dot` px wide, `dotGap`
   * apart, at the right of the row.
   */
  dot: 4,
  dotGap: 3,
  /**
   * The room a folded row takes for its marker: before the value's text, and after it (an 8 px
   * gap, then the three dots and their two gaps).
   */
  fold: Object.freeze({ before: 0, after: 8 + 3 * 4 + 2 * 3 }),
  /** Between boxes in a rank, between ranks, and between edges. */
  spacing: Object.freeze({ node: 24, rank: 80, edge: 20 }),
  /** Around the drawing. */
  diagramPadding: 8,
});

/**
 * What the box measure and the graph read from a metrics table: {@link JSON_METRICS} in px, or
 * the text output's cell table. `frame` is the border's thickness inside the box (0 in px,
 * where the outline is drawn on the box's edge), `headerRule` the room the rule under the
 * header takes (0 in px, where it is drawn on the header's bottom), and `grid` the layout's
 * grid (`LayoutGraph.grid`, cells only).
 */
export interface JsonBoxMetrics {
  readonly padX: number;
  readonly rowPadY: number;
  readonly headerPadY: number;
  readonly columnGap: number;
  /** A colour swatch's side and its gap to the text; 0 in cells, where there are no colours. */
  readonly swatch: number;
  readonly swatchGap: number;
  readonly headerWeight: number;
  /**
   * The room a folded row's collapsed marker takes (#1527): before the value's text (the text
   * output's `+ `) and after it (the SVG's three dots).
   */
  readonly fold: { readonly before: number; readonly after: number };
  readonly spacing: { readonly node: number; readonly rank: number; readonly edge: number };
  readonly diagramPadding: number;
  readonly frame?: number;
  readonly headerRule?: number;
  readonly grid?: number;
  /** px per unit across, for `json.maxValueWidth` (px): the cell's width in cells, 1 in px. */
  readonly pxPerUnit?: number;
  /** The engine's lengths (`LayoutGraph.metrics`): the cell profile's; px by default. */
  readonly engine?: LayoutMetrics;
}
