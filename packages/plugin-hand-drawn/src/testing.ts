/**
 * Test-only entry (`@mermaid-js/plugin-hand-drawn/testing`): internal outline roles and sketch
 * helpers, left out of the build and tarball (#816).
 */
export { EDGE, GROUP, LABEL, MARK, NODE, COMPOSITE, optionsFor } from './roles.ts';
export {
  roughSeed,
  sketch,
  strokeLineDash,
  type SketchOptions,
  type SketchPath,
  type SketchTag,
} from './sketch.ts';
