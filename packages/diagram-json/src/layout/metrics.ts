/**
 * The JSON diagram's px metrics table (spec #1519, pitfall 13): every length the layout and
 * the renderer use that is not a theme variable. The values follow the design canvas: with the
 * redux font (14 px, a 16.1 px line) a header is 36.1 px high and a row 32.1 px, as the canvas's
 * 36 px and 32 px, and there are 14 px of padding at the sides. The border's width, the corner
 * radius and the drop shadow are the theme's (`strokeWidth`, `radius`, `dropShadow`).
 */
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
  /** Between boxes in a rank, between ranks, and between edges. */
  spacing: Object.freeze({ node: 24, rank: 80, edge: 20 }),
  /** Around the drawing. */
  diagramPadding: 8,
});
