/**
 * The CDN build's ESM entry (D162, D163, D167; spec #218 T6), bundled to
 * `dist/mermaid.esm.min.mjs`: the `mermaid` API plus three things a page without a bundler
 * needs. `globalThis.mermaid` is set; the `globalThis.mermaidPlugins` queue is connected; and
 * `initialize({ cdnBase })` sets where first-party chunks (diagrams, their text entries, the
 * themes) load from (`cdn-base.ts`). The default base is the directory this file was loaded
 * from. Diagram text can never set it (it is an integrator-only key), so no URL in a diagram
 * ever leads to a load (R-PLUG-7).
 */
import {
  connectPluginQueue,
  registerCdnGlobal,
  setDefaultBase,
  withCdnBase,
} from '@mermaid-js/mermaid-base/internal';
import mermaid, {
  createMermaid as createSite,
  initialize as initializeSite,
  type Mermaid,
} from './index.ts';

export * from './index.ts';

/** `initialize()` of the default API object, also taking `cdnBase` (D163). */
export const initialize = withCdnBase(initializeSite);

setDefaultBase(import.meta.url);
mermaid.initialize = initialize;

// A second copy of the build on the page (another URL): the first keeps `globalThis.mermaid`,
// the plugin queue and the startOnLoad render, so `.mermaid` elements render once.
const second = registerCdnGlobal(mermaid);

/**
 * A new `mermaid` API object of this build: its own registry and defaults, every plugin the
 * `globalThis.mermaidPlugins` queue has taken or takes later, and `initialize({ cdnBase })`.
 */
export function createMermaid(): Mermaid {
  const api = createSite();
  api.initialize = withCdnBase(api.initialize);
  if (!second) connectPluginQueue(api);
  return api;
}

export default mermaid;
