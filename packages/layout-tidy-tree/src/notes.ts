// Per-render notes left by the engine for the package's `postLayout` hook (R-ARCH-6).
// Keyed by the render's frozen `ctx.config` object and deleted when read, so nothing here
// outlives a render or leaks across `createMermaid()` instances.

/** A warning the engine wants reported for one render. */
export interface EngineNote {
  readonly code: string;
  readonly message: string;
}

const notes = new WeakMap<object, EngineNote[]>();

/** Records a note for the render with `config`. One note per warning code. */
export function note(config: object | undefined, engineNote: EngineNote): void {
  if (config === undefined) return;
  const list = notes.get(config) ?? [];
  if (!list.some((n) => n.code === engineNote.code)) list.push(engineNote);
  notes.set(config, list);
}

/** Drains and returns the notes recorded for the render with `config`. */
export function takeNotes(config: object): EngineNote[] {
  const found = notes.get(config) ?? [];
  notes.delete(config);
  return found;
}
