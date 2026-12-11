/**
 * The discovered-list seam (D166): how the CDN `globalThis.mermaidPlugins` queue (D167) hands
 * the plugins a page queued to an API object. `mermaid` discovers nothing by itself (D585);
 * the name is from the time it did. Pure: no `node:fs`, no globals.
 */
import type { Warning } from '@mermaid-js/core';
import type { Mermaid } from './api.ts';
import { sessionOf, type AddOptions } from './seam.ts';
import type { DiscoveredPlugin } from './registry.ts';

export type { DiscoveredPlugin, SkippedPlugin } from './registry.ts';

/**
 * Registers discovered packages on `api`. Diagrams are detected after every first-party type
 * and before explicit `registerExternalDiagrams` ones, in the order they were handed over: the
 * order of `list`, call after call, whichever finishes loading first. Extensions load now;
 * layouts load when a diagram names them. Never throws: a skipped package gives one
 * `PLUGIN_SKIPPED` warning, returned here and added to the next render's warnings. A draw waits
 * for the registration at most `options.timeLimitMs` (5 s), then renders without it, with one
 * `PLUGIN_SKIPPED` warning per package; it still registers if it ends. A package that timed
 * out can so be named in two warnings: this one, and a later one if its registration then
 * skips it (an id another package holds). Count packages by `package`, not by warning.
 */
export function addDiscovered(
  api: Mermaid,
  list: readonly DiscoveredPlugin[],
  options?: AddOptions
): Promise<readonly Warning[]> {
  return sessionOf(api).discovery.add(list, options);
}
