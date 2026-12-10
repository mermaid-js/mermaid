/**
 * The redux colour palettes, from v12 `theme-redux-color.js` and `theme-redux-dark-color.js`
 * (D151). Kept separate from `palettes.ts` so the lazily loaded redux colour themes do not pull
 * Tailwind hex lists into core's static closure (R-PERF-8).
 */
import { series } from './palettes.ts';

/** `borderColorArray`: Tailwind-400, one per subgraph slot (fuchsia..rose). */
export const TAILWIND_400: readonly string[] = /* @__PURE__ */ series(
  '#e879f9 #2dd4bf #fb923c #22d3ee #4ade80 #a78bfa #f87171 #facc15 #818cf8 #a3e635 #38bdf8 #fb7185'
);

/** `bkgColorArray` of `redux-color`: Tailwind-50 in the same hue order. */
export const TAILWIND_50: readonly string[] = /* @__PURE__ */ series(
  '#fdf4ff #f0fdfa #fff7ed #ecfeff #f0fdf4 #f5f3ff #fef2f2 #fefce8 #eef2ff #f7fee7 #f0f9ff #fff1f2'
);

/** `cScale0`–`cScale11`: v12's fixed Tailwind-300 set (purple in slot 3, not cyan). */
export const TAILWIND_300: readonly string[] = /* @__PURE__ */ series(
  '#f4a8ff #46ecd5 #ffb86a #dab2ff #7bf1a8 #c4b4ff #ffa2a2 #ffdf20 #a3b3ff #bbf451 #74d4ff #ffa1ad'
);
