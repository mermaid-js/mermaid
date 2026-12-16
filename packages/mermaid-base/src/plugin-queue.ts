/**
 * The CDN plugin queue (D167, spec #218 T6): a third-party CDN script pushes itself onto
 * `globalThis.mermaidPlugins`, before or after mermaid loads. `connectPluginQueue` drains what
 * is queued into the discovered-list seam and replaces the array's `push`, so later pushes
 * register at once. Draws wait for registrations still in flight, each for a limited time.
 *
 * Every API object of one build copy (the default one and each `createMermaid()`) takes every
 * entry, the ones queued before it was made too. A second copy of the build on the page finds
 * the queue already connected: it warns once and leaves the queue to the first copy.
 */
import type { Mermaid } from './api.ts';
import { setDefaultBase, withCdnBase } from './cdn-base.ts';
import { sessionOf, type AddOptions } from './seam.ts';
import { addDiscovered } from './discovery.ts';
import type { DiscoveredPlugin } from './registry.ts';

/** Where the queue lives: `globalThis` in the CDN build. */
export interface PluginQueueScope {
  mermaidPlugins?: unknown;
}

/**
 * Marks a connected queue (a non-enumerable property); the value is the build copy that owns
 * it. A string key, shared by every copy on the page (no `Symbol.for`: nothing of the build's
 * state is registered page-wide).
 */
const OWNER = 'mermaid:pluginQueueOwner';
/** This build copy. */
const COPY = {};

interface Connection {
  /** Every entry the queue took, in order: an API object connected later registers them too. */
  readonly taken: unknown[];
  readonly apis: { readonly api: Mermaid; readonly options?: AddOptions }[];
}

const connections = new WeakMap<object, Connection>();
let warnedCopies = false;

/**
 * One queue entry as a discovered package. An entry is anything `registerPlugins`
 * takes (a diagram, a lazy diagram, an extension, a layout loader, or one by manifest) with its
 * npm `package` name, or a discovered-list entry: one with a `plugin`, or a layout with `names`.
 * A pushed array, such as a layout package's `LayoutLoader[]`, is one entry per item, each
 * named by its own fields: push `{ ...loader, package }` items to name the package. The
 * package name is the name in warnings; without one, the plugin id (or the manifest's, or a
 * layout's name) stands in. Detection and hook order are the order the page queued the entries in. An entry
 * that cannot even be read (a throwing getter) becomes an unnamed one, which the registry
 * skips with a warning.
 */
function toDiscovered(entry: unknown): DiscoveredPlugin {
  try {
    const e = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
    if ('package' in e && ('plugin' in e || 'names' in e))
      return { kind: 'names' in e ? 'layout' : 'plugin', ...e } as DiscoveredPlugin;
    const manifest = e.manifest as Record<string, unknown> | undefined;
    const name = e.package ?? manifest?.id ?? e.id ?? e.name;
    return {
      kind: 'plugin',
      package: typeof name === 'string' ? name : '',
      plugin: entry as never,
    };
  } catch {
    return { kind: 'plugin', package: '', plugin: undefined as never };
  }
}

function register(api: Mermaid, item: unknown, options?: AddOptions): void {
  addDiscovered(api, [item].flat().map(toDiscovered), options).catch(() => undefined);
}

/** Warns, once per build copy, that a second copy of mermaid is on the page. */
function warnTwoCopies(): void {
  if (warnedCopies) return;
  warnedCopies = true;
  console.warn(
    'mermaid: two copies of mermaid are loaded on this page; the later one leaves the plugin ' +
      'queue, globalThis.mermaid and the startOnLoad render to the first. Load mermaid once.'
  );
}

/** Whether another copy of the build connected the queue of `scope` (it warns once). */
function queueOwnedElsewhere(scope: PluginQueueScope = globalThis as PluginQueueScope): boolean {
  const queue = scope.mermaidPlugins as { [OWNER]?: unknown } | undefined;
  const owner = Array.isArray(queue) ? queue[OWNER] : undefined;
  if (owner === undefined || owner === COPY) return false;
  warnTwoCopies();
  return true;
}

/**
 * Registers every entry queued on `scope.mermaidPlugins` with `api`, empties the queue, and
 * makes later `push` calls register directly (`push` is replaced first, so a push made while
 * the queue drains registers too). `push` returns how many entries the queue has taken in all,
 * as an array's `push` returns its new length. A missing or non-array value becomes a new
 * array. A second API object of the same build copy also gets every entry taken so far. Each
 * entry registers on its own, so one that never finishes holds up no other. Never throws: a
 * bad entry is skipped with a `PLUGIN_SKIPPED` warning on the next draw. Returns false (and
 * connects nothing) when another copy of the build owns the queue.
 */
export function connectPluginQueue(
  api: Mermaid,
  scope: PluginQueueScope = globalThis as PluginQueueScope,
  options?: AddOptions
): boolean {
  if (queueOwnedElsewhere(scope)) return false;
  const current = scope.mermaidPlugins;
  const known = Array.isArray(current) ? connections.get(current) : undefined;
  if (known) {
    if (known.apis.some((a) => a.api === api)) return true;
    known.apis.push({ api, options });
    for (const item of known.taken) register(api, item, options);
    return true;
  }
  const queue: unknown[] = Array.isArray(current) ? current : [];
  scope.mermaidPlugins = queue;
  const connection: Connection = { taken: [], apis: [{ api, options }] };
  connections.set(queue, connection);
  const take = (items: readonly unknown[]): void => {
    for (const item of items) {
      connection.taken.push(item);
      for (const a of [...connection.apis]) register(a.api, item, a.options);
    }
  };
  Object.defineProperty(queue, OWNER, { configurable: true, value: COPY });
  Object.defineProperty(queue, 'push', {
    configurable: true,
    writable: true,
    value: (...items: unknown[]): number => {
      take(items);
      return connection.taken.length;
    },
  });
  take(queue.splice(0));
  return true;
}

/** Marks the default API object of a CDN build copy, as `globalThis.mermaid`. */
const CDN_COPY = 'mermaid:cdnCopy';

/**
 * Registers `api` as `globalThis.mermaid`, connects `globalThis.mermaidPlugins`, and enables the
 * CDN `startOnLoad: true` default (attaching the `window` `load` listener, D913). When another
 * copy of the build already owns the page, warns once, disables `api.contentLoaded`, and returns
 * `true` (a second copy).
 */
export function registerCdnGlobal(api: Mermaid): boolean {
  const g = globalThis as { mermaid?: Record<PropertyKey, unknown> };
  const otherCopy = g.mermaid !== (api as unknown) && g.mermaid?.[CDN_COPY] === true;
  const second = queueOwnedElsewhere() || otherCopy;
  if (second) {
    warnTwoCopies();
    sessionOf(api).startOnLoad?.setCdn(false);
    api.contentLoaded = () => undefined;
    return true;
  }
  Object.defineProperty(api, CDN_COPY, { value: true });
  g.mermaid = api as never;
  connectPluginQueue(api);
  sessionOf(api).startOnLoad?.setCdn(true);
  return false;
}

/**
 * Wires a CDN build's ESM entry (D162, D163, D167, D913): sets the default chunk base to
 * `entryUrl`, wraps `mermaid.initialize` with `withCdnBase` (a pass-through since D945), registers `globalThis.mermaid` and the
 * plugin queue, and returns `{ initialize, createMermaid }` for the entry to re-export.
 */
export function initCdnEntry<T extends Mermaid>(
  mermaid: T,
  createSite: () => T,
  entryUrl: string
): { readonly initialize: T['initialize']; readonly createMermaid: () => T } {
  const initialize = withCdnBase(mermaid.initialize) as T['initialize'];
  setDefaultBase(entryUrl);
  mermaid.initialize = initialize;
  const second = registerCdnGlobal(mermaid);
  return {
    initialize,
    createMermaid(): T {
      const api = createSite();
      api.initialize = withCdnBase(api.initialize) as T['initialize'];
      if (!second) connectPluginQueue(api);
      return api;
    },
  };
}
