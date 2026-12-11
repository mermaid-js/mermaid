/**
 * Internal entry of `@mermaid-js/mermaid-base`, for `mermaid` and other tier packages built on
 * it. Not part of the public `@mermaid-js/mermaid-base` API surface.
 */
export { Analyser } from './analyser.ts';
export { createMermaid as createInstance, type CreateInstanceOptions } from './api.ts';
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
export { dedent } from './dom.ts';
export { DETECTORS } from './generated/detectors.gen.ts';
export { createSlim } from './index.ts';
export { connectPluginQueue, queueOwnedElsewhere, warnTwoCopies } from './plugin-queue.ts';
export { Registry, type AnyPlugin, type Detected, type FirstPartyEntry } from './registry.ts';
