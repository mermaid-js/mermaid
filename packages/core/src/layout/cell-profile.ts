// The cell unit profile (DESIGN §6.3, D77, ADR-13), split from `units.ts` so SVG-only bundles
// carry neither the cell constants nor the character-cell grid hooks (R-ASCII-9, R-PERF-8).
import { GRID_HOOKS_KEY, registerGridHooks } from './layered/engine.ts';
import { gridHooks } from './layered/grid.ts';
import {
  freezeProfile,
  type BuilderMetrics,
  type CellPadding,
  type LayoutMetrics,
  type UnitProfile,
} from './units.ts';

let profiles: Readonly<Record<CellPadding, UnitProfile>> | undefined;

function buildCellProfiles(): Readonly<Record<CellPadding, UnitProfile>> {
  // The px constants scaled to cells by hand (about px / 8, ties up; research/ascii-snapping.md).
  // Port pitch 2 leaves a free cell between edge ends (D140).
  const engine: LayoutMetrics = {
    portPitch: 2,
    minPitch: 1,
    portSep: 2,
    trackMargin: 2,
    trackPitch: 1,
    trackSpread: 2,
    levelMargin: 3,
    levelPitch: 1,
    levelLead: 1,
    levelClear: 1,
    levelTouch: 0.5,
    snap: 2,
    bendSnap: 3,
    leanClear: 5,
    fan: 3,
    loop: 3,
    loopGap: 1,
    loopLabel: 3,
    corner: 1,
    turnBreakpoint: 80,
    // On the grid an end label starts in the row (or column) just off the side, with one blank
    // cell between it and the line.
    endLabelAlong: 0,
    endLabelAcross: 1,
  };
  // Register grid hooks for spread/cloned cell metrics and attach as a non-enumerable property so
  // independently bundled copies of core still find the grid factory (D955).
  registerGridHooks(gridHooks);
  Object.defineProperty(engine, GRID_HOOKS_KEY, { value: gridHooks });
  freezeProfile(engine);

  const compact: BuilderMetrics = freezeProfile({
    // A text-form box is label + 2·x + 2 wide and lines + 2·y + 2 high: label + 4 × lines + 2.
    nodePad: { x: 1, y: 0 },
    groupPad: 1,
    // The title sits on the group's top border.
    titlePad: 0,
    labelPatch: { x: 2, y: 0 },
    headRoom: 1,
    wrapWidth: 25,
    edgeWrap: 25,
    spacing: { node: 2, rank: 4, edge: 1 },
    minSpacing: { node: 2, rank: 3, edge: 1 },
    diagramPadding: 0,
  });

  // mermaid-ascii-like: box padding 1 each way, gaps of 5.
  const roomy: BuilderMetrics = freezeProfile({
    ...compact,
    nodePad: { x: 1, y: 1 },
    spacing: { node: 5, rank: 5, edge: 1 },
  });

  return {
    compact: freezeProfile({
      id: 'cell',
      pxPerUnit: { x: 8, y: 16 },
      builder: compact,
      engine,
      grid: 1,
    }),
    roomy: freezeProfile({
      id: 'cell',
      pxPerUnit: { x: 8, y: 16 },
      builder: roomy,
      engine,
      grid: 1,
    }),
  };
}

/** The cell profile for the ASCII backend; `compact` unless `ascii.padding` says `roomy`. */
export function cellProfile(padding: CellPadding = 'compact'): UnitProfile {
  return (profiles ??= buildCellProfiles())[padding];
}
