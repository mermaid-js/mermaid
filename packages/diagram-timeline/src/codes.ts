/**
 * The warning codes timeline's renderer raises itself, one definition each (D417). The layout's
 * `TIMELINE_CONFIG_IGNORED` is still defined where the layout reads its config (`layout/env.ts`).
 */

/**
 * Warning: author-set `cScaleInv<n>` theme variables on a theme whose timeline draws no bottom
 * rule (`timelineScaleColors: false`, i.e. the indigo and outlined families). Author `cScale<n>`
 * and `cScaleLabel<n>` overrides apply in every theme, and `cScaleInv<n>` applies in every theme
 * that draws a bottom rule (D766, D948, #1326, #9377).
 */
export const TIMELINE_PALETTE_IGNORED = 'TIMELINE_PALETTE_IGNORED';
