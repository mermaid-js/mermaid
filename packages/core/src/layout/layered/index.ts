// The full `layered` engine (px + character-cell grid mode). Core's runtime subpath exports
// `layeredPx` from `./engine.ts` so SVG-only bundles omit the ASCII grid modules (R-ASCII-9).
import type { LayoutEngine } from '../types.ts';
import { createLayered } from './engine.ts';
import { gridHooks } from './grid.ts';

export { layoutSettings, TURN_BREAKPOINT, V12_SPACING, type SpacingConfig } from './engine.ts';

export const layered: LayoutEngine = /* @__PURE__ */ createLayered(gridHooks);
