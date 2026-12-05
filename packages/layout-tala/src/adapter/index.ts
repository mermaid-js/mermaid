// Mermaid's own code, under the MIT License: see the NOTICE file.

// The Mermaid adapter, for the conformance harness and the bench. A render reaches the engine
// through the package's loader (`src/index.ts`).

export { layoutWithTala, talaEngine, talaEngineWith } from './engine.ts';
export type { TalaEngineOptions } from './engine.ts';
export { toTala } from './in.ts';
export type { TalaInput } from './in.ts';
export { toModel } from './out.ts';
export { DEFAULT_SEEDS, normalizeSeeds } from './seeds.ts';
export { hasTalaShape, talaShape } from './shapes.ts';
export { selectLayout } from './select.ts';
export {
  checkRenderSize,
  DEFAULT_RENDER_WORK_BUDGET,
  MAX_RENDER_EDGES,
  MAX_RENDER_NODES,
  RENDER_SIZE_CAP,
} from './size-cap.ts';
export type { SizeCap } from './size-cap.ts';
export type { SelectionObserver, SelectionStep } from './select.ts';
export { layoutAttempt } from './seed-result.ts';
export type { SeedInput, SeedResult } from './seed-result.ts';
