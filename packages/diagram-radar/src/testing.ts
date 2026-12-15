/**
 * `@mermaid-js/diagram-radar/testing`: what the conformance gates read and a render never does
 * (as pie's, #325): v12's Langium token names, the token stream and its trivia set, and the layout
 * invariants. They live outside the runtime entry, so the chunk mermaid loads for a radar render
 * stays small (D217).
 */
export { radarLayoutViolations } from './layout/invariants.ts';
export { LANGIUM_NAMES, RADAR_TRIVIA, RadarTokenKind, radarTokens } from './parser/index.ts';
export type { RadarToken } from './parser/index.ts';
export { radarTestContext, radarTestTheme, type RadarTestContext } from './test-context.ts';
export { renderRadar } from './render/index.ts';
export { RADAR_CONFIG_INVALID } from './config.ts';
export type { RadarRenderContext } from './render/index.ts';
export {
  detectRadar,
  parseRadar,
  RADAR_CURVE_SKIPPED,
  RADAR_EMPTY_RANGE,
  RADAR_MISSING_ENTRY,
  RADAR_NO_AXES,
  RADAR_TICKS_CLAMPED,
  RADAR_UNKNOWN_AXIS,
} from './parser/index.ts';
export type * from './parser/ast.ts';
export type { RadarParseOptions, RadarParseResult } from './parser/index.ts';
export type { RadarAxis, RadarCurve, RadarEntry, RadarModel, RadarOptions } from './model.ts';
export { layoutRadar } from './layout/index.ts';
export type { RadarLayout, RadarLayoutContext } from './layout/index.ts';
