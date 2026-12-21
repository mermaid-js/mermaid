/**
 * Layout services used by the API and SVG diagram renderers without loading the ASCII
 * character-cell grid layout modules (`grid*.ts`, `cellProfile`).
 */
export type { LayoutEngine, LayoutGraph, LayoutModel } from './types.ts';
export { isLayered, layeredPx, withMetrics } from './layered/engine.ts';
export { layoutTitles } from './title-ladder.ts';
export { fromPx, pxProfile, type BuilderMetrics, type UnitProfile } from './units.ts';
