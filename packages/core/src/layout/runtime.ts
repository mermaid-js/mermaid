/** Layout helpers used before any graph is loaded. Keep the engine out of this entry. */
import type { LayoutEngine } from './types.ts';

export type * from './types.ts';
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
export { layoutTitles } from './title-ladder.ts';

/** Only a graph plugin built with this copy of core can supply its built-in engine. */
export const builtinLayered = Symbol('layered');

export interface GraphSource {
  readonly [builtinLayered]?: LayoutEngine;
}
