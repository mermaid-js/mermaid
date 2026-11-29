/**
 * The JSON diagram's px metrics table (spec #1519, pitfall 13): every length the layout and
 * the renderer use that is not a theme variable. The values are the design canvas's: a 36 px
 * header and 32 px rows at the redux font size, 14 px of padding at the sides. The border's
 * width, the corner radius and the drop shadow are the theme's (`strokeWidth`, `radius`,
 * `dropShadow`).
 */
export const JSON_METRICS = Object.freeze({
  /** Between the box's side and its text. */
  padX: 14,
  /** Above and below a row's text. */
  rowPadY: 7,
  /** Above and below the header's text. */
  headerPadY: 9,
  /** Between the key column and the value column. */
  columnGap: 16,
  /** The header's font weight: bold. */
  headerWeight: 700,
  /** The width of the rule under the header and of the rules between rows. */
  rule: 1,
  /** Between boxes in a rank, between ranks, and between edges. */
  spacing: Object.freeze({ node: 24, rank: 80, edge: 20 }),
  /** Around the drawing. */
  diagramPadding: 8,
});
