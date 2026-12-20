/**
 * The CDN build's ESM entry (D162, D163, D167; spec #218 T6), bundled to
 * `dist/mermaid.esm.min.mjs`: the `mermaid` API plus three things a page without a bundler
 * needs. `globalThis.mermaid` is set; the `globalThis.mermaidPlugins` queue is connected; and
 * first-party chunks (diagrams, their text entries, the themes) load from the directory this
 * file was loaded from (`cdn-base.ts`). `initialize({ cdnBase })` is disabled (D945), so no
 * config and no URL in a diagram ever leads to a load from elsewhere (R-PLUG-7).
 */
import { initCdnEntry } from '@mermaid-js/mermaid-base/internal';
import mermaid, { createMermaid as createSite } from './index.ts';

export * from './index.ts';

/**
 * `initialize()` of the default API object and `createMermaid()`, which wires each new
 * instance to `globalThis.mermaidPlugins`.
 */
export const { initialize, createMermaid } = initCdnEntry(mermaid, createSite, import.meta.url);

export default mermaid;
