/**
 * The CDN build's ESM entry (D162, D163, D167; spec #218 T6), bundled to
 * `dist/mermaid.esm.min.mjs`: the `mermaid` API plus three things a page without a bundler
 * needs. `globalThis.mermaid` is set; the `globalThis.mermaidPlugins` queue is connected; and
 * `initialize({ cdnBase })` sets where first-party chunks (diagrams, their text entries, the
 * themes) load from (`cdn-base.ts`). The default base is the directory this file was loaded
 * from. Diagram text can never set it (it is an integrator-only key), so no URL in a diagram
 * ever leads to a load (R-PLUG-7).
 */
import { initCdnEntry } from '@mermaid-js/mermaid-base/internal';
import mermaid, { createMermaid as createSite } from './index.ts';

export * from './index.ts';

/**
 * `initialize()` of the default API object (also taking `cdnBase`, D163) and `createMermaid()`,
 * which wires each new instance to `cdnBase` and `globalThis.mermaidPlugins`.
 */
export const { initialize, createMermaid } = initCdnEntry(mermaid, createSite, import.meta.url);

export default mermaid;
