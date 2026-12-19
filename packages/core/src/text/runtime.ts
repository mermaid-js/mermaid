/**
 * Text services used by the API before a diagram loads. Keep these imports separate from
 * `./index.ts` so esbuild leaves label layout and markup parsing in the diagram chunks.
 */
export { resolveFontFamily } from './fonts.ts';
export { inlineSpans } from './inline.ts';
export { markMonotone, SMALLER, Style } from './measurer.ts';
export type { FontKey, Measurer, StyleBits, VerticalMetrics } from './measurer.ts';
export { tableMeasurer } from './table.ts';
