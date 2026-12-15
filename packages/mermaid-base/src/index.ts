/**
 * `@mermaid-js/mermaid-base` (D910, D925): the `mermaid` API without first-party diagram loaders.
 * Shares the exact same public API as `mermaid` and `@mermaid-js/mermaid-max` (default instance,
 * named methods, and zero-arg `createMermaid()`). Register first-party diagrams (eager objects or
 * lazy `{ id, loader }` entries), third-party diagrams, extensions and layouts via
 * `registerPlugins()`. Every v12 type is detected in v12 order (ADR-6); unregistered types reject
 * with `UNSUPPORTED_DIAGRAM`. `startOnLoad` defaults to `false` (D913).
 */
import type { Mermaid } from './api.ts';
import { createBase } from './slim.ts';
import { VERSION } from './version.ts';

export * from './exports.ts';

/** A new `mermaid` API object with its own registry and defaults, and no bundled diagrams. */
export function createMermaid(): Mermaid {
  return createBase(VERSION);
}

const mermaid = createMermaid();

// Rendering and parsing entry points.
export const { render, prepare, renderSync, preload, parse, initialize } = mermaid;
// DOM adapter and introspection.
export const { run, mount, contentLoaded, detectType, supportsFormat } = mermaid;
// Plugin, layout and icon registration.
export const {
  registerPlugins,
  registerExternalDiagrams,
  registerLayoutLoaders,
  registerIconPacks,
} = mermaid;
// Deprecated v12 compatibility helpers (D643).
export const { setParseErrorHandler, init, getRegisteredDiagramsMetadata } = mermaid;

export default mermaid;
