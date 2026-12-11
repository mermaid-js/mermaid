/**
 * The max CDN build's ESM entry (D910, D911, D913, D163, D167), bundled to
 * `dist/mermaid-max.esm.min.mjs` and `dist/mermaid-max.esm.mjs`: the `@mermaid-js/mermaid-max`
 * API plus what a page without a bundler needs. `globalThis.mermaid` is set; the
 * `globalThis.mermaidPlugins` queue is connected; `startOnLoad` defaults to `true`; and
 * `initialize({ cdnBase })` sets where chunks (diagrams, plugins, layout engines, themes) load
 * from. The default base is the directory this file was loaded from.
 */
import { initCdnEntry } from '@mermaid-js/mermaid-base/internal';
import mermaid, { createMermaid as createSite } from './index.ts';

export * from './index.ts';

/**
 * `initialize()` of the default API object (also taking `cdnBase`, D163) and `createMermaid()`,
 * which wires each new max instance to `cdnBase` and `globalThis.mermaidPlugins`.
 */
export const { initialize, createMermaid } = initCdnEntry(mermaid, createSite, import.meta.url);

export default mermaid;
