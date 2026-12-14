/**
 * Internal entry of `@mermaid-js/mermaid-base`, for `mermaid` and other tier packages built on
 * it. Not part of the public `@mermaid-js/mermaid-base` API surface.
 */
export { Analyser } from './analyser.ts';
export { createMermaid as createInstance } from './api.ts';
export { cdnUrl, setCdnBase, setDefaultBase, withCdnBase } from './cdn-base.ts';
export {
  defaultIdPrefix,
  directiveConfig,
  isPlain,
  mergeInto,
  optionsKey,
  SiteConfigs,
  snapshot,
  textConfig,
  type Plain,
  type Sections,
  type SiteConfig,
  type Snapshot,
  type TextConfigs,
} from './config-snapshot.ts';
export { addDiscovered, type DiscoveredPlugin } from './discovery.ts';
export { createDomAdapter } from './dom.ts';
export { dedent } from './dom-shared.ts';
export { DETECTORS } from './generated/detectors.gen.ts';
export { createSlim } from './slim.ts';
export { connectPluginQueue, initCdnEntry, registerCdnGlobal } from './plugin-queue.ts';
export { registerExtensionsSync } from './register-extensions.ts';
export {
  Registry,
  type AnyPlugin,
  type Detected,
  type FirstPartyEntry,
  type RegisteredExtension,
} from './registry.ts';
