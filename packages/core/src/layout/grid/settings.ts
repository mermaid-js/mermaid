/**
 * The `grid` config section as the engine reads it (D879): core does not merge grid's defaults
 * into the resolved config, so the engine applies v12's here. A value of the wrong kind falls
 * back to its default, as v12's `readGridConfig` did (develop a9d92c6abe,
 * `layout-algorithms/grid/placement.ts`). `placements` is `resolvePlacements`' to read;
 * `curve`, `edgeCornerRadius` and `lineHops` are read where the edge line is drawn (G4).
 */

export type HorizontalAlign = 'left' | 'center' | 'right';
export type VerticalAlign = 'top' | 'center' | 'bottom';

export interface GridSettings {
  /** Automatic placement's width in columns; 0 picks `ceil(sqrt(n))`. */
  columns: number;
  rowGap: number;
  columnGap: number;
  /** Between items stacked in one cell. */
  cellGap: number;
  /** The least padding inside a group. */
  containerPadding: number;
  /** Between a group's title and its content. */
  titleGap: number;
  horizontalAlign: HorizontalAlign;
  verticalAlign: VerticalAlign;
}

/** v12's defaults (`GRID_DEFAULTS`), the ones core's `grid` schema documents. */
export const GRID_DEFAULTS: Readonly<GridSettings> = {
  columns: 0,
  rowGap: 50,
  columnGap: 50,
  cellGap: 20,
  containerPadding: 20,
  titleGap: 8,
  horizontalAlign: 'center',
  verticalAlign: 'center',
};

const HORIZONTAL: ReadonlySet<unknown> = new Set(['left', 'center', 'right']);
const VERTICAL: ReadonlySet<unknown> = new Set(['top', 'center', 'bottom']);

/** A finite number of at least 0, or undefined. */
const length = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;

/** `ctx.config.grid` with v12's defaults for what is missing or not of its kind. */
export function gridSettings(section: unknown): GridSettings {
  const s = (typeof section === 'object' && section !== null ? section : {}) as Record<
    string,
    unknown
  >;
  const d = GRID_DEFAULTS;
  const columns = length(s.columns);
  return {
    columns: columns === undefined ? d.columns : Math.trunc(columns),
    rowGap: length(s.rowGap) ?? d.rowGap,
    columnGap: length(s.columnGap) ?? d.columnGap,
    cellGap: length(s.cellGap) ?? d.cellGap,
    containerPadding: length(s.containerPadding) ?? d.containerPadding,
    titleGap: length(s.titleGap) ?? d.titleGap,
    horizontalAlign: HORIZONTAL.has(s.horizontalAlign)
      ? (s.horizontalAlign as HorizontalAlign)
      : d.horizontalAlign,
    verticalAlign: VERTICAL.has(s.verticalAlign)
      ? (s.verticalAlign as VerticalAlign)
      : d.verticalAlign,
  };
}
