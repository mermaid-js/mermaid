/**
 * Shared layout contract for graph diagrams and the default `layered` engine (DESIGN §6).
 */
export type {
  Box,
  Dir,
  EdgeCurve,
  EdgeRouting,
  EdgePort,
  EndMarker,
  LayoutContext,
  LayoutEdge,
  LayoutEngine,
  LayoutGraph,
  LayoutGroup,
  LayoutModel,
  LayoutModelEdge,
  LayoutModelGroup,
  LayoutModelNode,
  LayoutNode,
  LayoutPlacement,
  LayoutSpacing,
  Point,
  RoutePoint,
  Side,
  Size,
  TitlePosition,
} from './types.ts';
export {
  layered,
  layoutSettings,
  TURN_BREAKPOINT,
  V12_SPACING,
  type SpacingConfig,
} from './layered/index.ts';
export { boxCrossings, countCrossings, titleCrossings, validateLayout } from './validate.ts';
export { validateGrid } from './validate-grid.ts';
export { cellProfile } from './cell-profile.ts';
export {
  fromPx,
  pxProfile,
  type BuilderMetrics,
  type CellPadding,
  type LayoutMetrics,
  type UnitProfile,
} from './units.ts';
export { growRect } from './rect.ts';
export { withTitleRoom } from './title-room.ts';
export { layoutTitles } from './title-ladder.ts';
