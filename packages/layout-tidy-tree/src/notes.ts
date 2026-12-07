// Per-render notes left by the engine for the package's `postLayout` hook (R-ARCH-6).
// Keyed by the render's frozen `ctx.config` object and deleted when read, so nothing here
// outlives a render or leaks across `createMermaid()` instances.

/** A warning the engine wants reported for one render. */
export interface EngineNote {
  readonly code: string;
  readonly message: string;
}

const byConfig = new WeakMap<object, Map<string, EngineNote>>();

/** Records a note for the render with `config`, deduplicated by warning code. */
export function note(config: object | undefined, entry: EngineNote): void {
  if (!config) return;
  let bucket = byConfig.get(config);
  if (!bucket) {
    bucket = new Map();
    byConfig.set(config, bucket);
  }
  if (!bucket.has(entry.code)) bucket.set(entry.code, entry);
}

/** Drains and returns the notes recorded for the render with `config`. */
export function takeNotes(config: object): EngineNote[] {
  const bucket = byConfig.get(config);
  if (!bucket) return [];
  byConfig.delete(config);
  return [...bucket.values()];
}
