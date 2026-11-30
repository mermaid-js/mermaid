/**
 * The JSON diagram's cell metrics (#1532, DESIGN §6.3): the text output's counterpart of
 * `JSON_METRICS`, from the cell profile. A box is a frame one cell thick, the key column and
 * the value column start a profile's padding in from it, two cells apart, and each row is one
 * line with no padding above or below. A header takes its line and the rule under it.
 */
import type { UnitProfile } from '@mermaid-js/core/layout';
import type { JsonBoxMetrics } from '../layout/metrics.ts';

/** What a folded row draws before its summary (#1527): the folded subgraph's `+`, and a blank. */
export const FOLD_MARKER = '+ ';

/** The cells between the key column and the value column. */
const COLUMN_GAP = 2;

/** The cell table for `units` (the cell profile of `ascii.padding`). */
export function cellMetrics(units: UnitProfile): JsonBoxMetrics {
  const b = units.builder;
  return {
    padX: b.nodePad.x,
    rowPadY: 0,
    headerPadY: 0,
    columnGap: COLUMN_GAP,
    // Text output has no colours, so a hex colour value gets no swatch (D842).
    swatch: 0,
    swatchGap: 0,
    headerWeight: 400,
    // A folded row's marker is `+ ` before its summary, as a folded subgraph's `+` (#1527).
    fold: { before: FOLD_MARKER.length, after: 0 },
    spacing: b.spacing,
    diagramPadding: b.diagramPadding,
    frame: 1,
    headerRule: 1,
    grid: units.grid ?? 1,
    engine: units.engine,
    pxPerUnit: units.pxPerUnit.x,
  };
}
