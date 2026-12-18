/**
 * Shared layout contract for graph diagrams and the default `layered` engine (DESIGN §6).
 */
import { layered } from './layered/index.ts';
import { builtinLayered } from './runtime.ts';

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
export { layered };
export {
  layoutSettings,
  TURN_BREAKPOINT,
  V12_SPACING,
  type SpacingConfig,
} from './layered/index.ts';
export { boxCrossings, countCrossings, titleCrossings, validateLayout } from './validate.ts';
export { validateGrid } from './validate-grid.ts';
export {
  cellProfile,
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

/** Keep the engine link internal to core and out of diagram package declarations. */
export const graphLayout: { readonly layoutKind: 'graph' } = Object.freeze({
  layoutKind: 'graph',
  [builtinLayered]: layered,
});
