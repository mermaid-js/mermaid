// Mermaid's own code, under the MIT License: see the NOTICE file.

// What the engine tells the package's extension about one render. A `LayoutEngine` returns a
// model and has no warning channel, so the engine leaves notes and the extension's
// `postLayout` turns them into warnings, as `@mermaid-js/layout-elk` does.

/** A warning the engine wants reported for the render. */
export interface EngineNote {
  readonly code: string;
  readonly message: string;
}

// Keyed by the render's own config object, the one `ctx.config` the engine and the hooks
// share, and removed when read. A render has its own config object, so nothing here outlives
// a render or is seen by another one, or by another `createMermaid()` instance.
const notes = new WeakMap<object, EngineNote[]>();

/** Leaves a note for the render with `config`. One note for each code. */
export function note(config: object | undefined, engineNote: EngineNote): void {
  if (config === undefined) return;
  const list = notes.get(config) ?? [];
  if (!list.some((n) => n.code === engineNote.code)) list.push(engineNote);
  notes.set(config, list);
}

/** The notes left for the render with `config`, once. */
export function takeNotes(config: object): EngineNote[] {
  const found = notes.get(config) ?? [];
  notes.delete(config);
  return found;
}
