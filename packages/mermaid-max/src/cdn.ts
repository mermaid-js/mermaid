/**
 * The max CDN build's ESM entry (D908, D909, D911, D163, D167), bundled to
 * `dist/mermaid-max.esm.min.mjs` and `dist/mermaid-max.esm.mjs`: the `@mermaid-js/mermaid-max`
 * API plus what a page without a bundler needs. `globalThis.mermaid` is set; the
 * `globalThis.mermaidPlugins` queue is connected; `startOnLoad` defaults to `true`; and
 * `initialize({ cdnBase })` sets where chunks (diagrams, plugins, layout engines, themes) load
 * from. The default base is the directory this file was loaded from.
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
 * A new max `mermaid` API object of this build: its own registry and defaults, every plugin
 * the `globalThis.mermaidPlugins` queue has taken or takes later, and `initialize({ cdnBase })`.
 */
export function createMermaid(): Mermaid {
  const api = createSite();
  api.initialize = withCdnBase(api.initialize);
  if (!second) connectPluginQueue(api);
  return api;
}

export default mermaid;
