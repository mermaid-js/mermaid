/**
 * Internal factory shared by `@mermaid-js/mermaid-base` and `mermaid/slim` (D925, replacing D587):
 * builds a `Mermaid` instance with every v12 first-party detector present and no diagram loaders
 * wired yet. First-party diagrams register through `registerPlugins()` (or
 * `registerExternalDiagrams()`) as eager plugin objects or detector-less lazy `{ id, loader }`
 * entries, filling their built-in first-party detector slot(s) in v12 order.
 */
import { readManifest, type PluginFormat } from '@mermaid-js/core';
import { createMermaid as createInstance, type Mermaid, type RegisterOptions } from './api.ts';
import { DETECTORS } from './generated/detectors.gen.ts';
import { kindOf, refuseNonDiagrams } from './plugin-kind.ts';
import type {
  AnyAsciiHook,
  AnyPlugin,
  Entry,
  ExternalDiagram,
  FirstPartyDiagramLoader,
  FirstPartyEntry,
  LayoutLoader,
  ManifestPlugin,
  MermaidPlugin,
  Registry,
} from './registry.ts';
import { sessionOf } from './seam.ts';

type Hook = AnyPlugin['ascii'];

interface Loaded {
  plugin: AnyPlugin;
  ascii?: Hook;
}

interface FirstPartyIndex {
  /** Row indices in `DETECTORS` keyed by first-party plugin id. */
  readonly rows: ReadonlyMap<string, readonly number[]>;
  /** Maps every v12 diagram type name in `DETECTORS` to its owning first-party plugin id. */
  readonly typeToId: ReadonlyMap<string, string>;
}

let cachedIndex: FirstPartyIndex | undefined;

/** First-party detector index, built lazily on first use. */
function firstPartyIndex(): FirstPartyIndex {
  if (cachedIndex) return cachedIndex;
  const rows = new Map<string, number[]>();
  const typeToId = new Map<string, string>();
  for (let i = 0; i < DETECTORS.length; i++) {
    const entry = DETECTORS[i]!;
    if (entry.id === undefined) continue;
    typeToId.set(entry.type, entry.id);
    const list = rows.get(entry.id);
    if (list) list.push(i);
    else rows.set(entry.id, [i]);
  }
  return (cachedIndex = { rows, typeToId });
}

/** Normalizes a first-party plugin id or v12 diagram type name to its owning plugin id. */
const pluginIdOf = (index: FirstPartyIndex, name: string): string | undefined =>
  index.rows.has(name) ? name : index.typeToId.get(name);

/** Calls `load` once; a rejection is forgotten so the next render retries. */
function memoOnce<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined;
  return () => {
    pending ??= load();
    pending.catch(() => (pending = undefined));
    return pending;
  };
}

/** The plugin `id` that a loader's module holds: the module itself, a named export or `default`. */
function pluginOf(module: unknown, id: string): Loaded {
  const m = module as Record<string, unknown> | null;
  const candidates = typeof m === 'object' && m !== null ? [m, m.default, ...Object.values(m)] : [];
  const plugin = candidates.find(
    (c): c is AnyPlugin =>
      typeof c === 'object' &&
      c !== null &&
      (c as AnyPlugin).id === id &&
      typeof (c as AnyPlugin).parse === 'function' &&
      typeof (c as AnyPlugin).render === 'function'
  );
  if (plugin === undefined)
    throw new TypeError(`The loader for "${id}" did not resolve to the "${id}" diagram plugin`);
  const ascii = (m as { ascii?: unknown }).ascii;
  return typeof ascii === 'function' ? { plugin, ascii: ascii as Hook } : { plugin };
}

/** `plugin` as the registry loads it: formats cut to what it can draw (a text hook is needed). */
function ready(
  entry: FirstPartyEntry,
  plugin: AnyPlugin,
  ascii?: Hook,
  hasAsciiLoader = false
): AnyPlugin {
  const hasHook = hasAsciiLoader || ascii !== undefined || typeof plugin.ascii === 'function';
  const declared: readonly string[] = plugin.formats ?? entry.formats ?? ['svg'];
  const formats = declared.filter(
    (f): f is PluginFormat => f === 'svg' || (f === 'ascii' && hasHook)
  );
  return { ...plugin, ...(ascii ? { ascii } : {}), formats };
}

type SlotFill =
  | { readonly id: string; readonly eager: AnyPlugin }
  | {
      readonly id: string;
      readonly loader: () => Promise<unknown>;
      readonly ascii?: () => Promise<unknown>;
    };

/** Extracts a lazy first-party slot fill when `p` has a valid `loader` (and optional `ascii`). */
function lazySlotFill(id: string, p: Record<string, unknown>): SlotFill | undefined {
  if (typeof p.loader !== 'function') return undefined;
  if (p.ascii !== undefined && typeof p.ascii !== 'function')
    throw new TypeError(`Diagram "${id}": ascii must be a function`);
  return {
    id,
    loader: p.loader as FirstPartyDiagramLoader['loader'],
    ascii: p.ascii as FirstPartyDiagramLoader['ascii'],
  };
}

/** Classifies `def` as an unloaded first-party diagram slot fill, or `undefined` to delegate. */
function asSlotFill(
  def: MermaidPlugin,
  rows: ReadonlyMap<string, readonly number[]>,
  filled: ReadonlySet<string>,
  replace: boolean
): SlotFill | undefined {
  if (replace || 'manifest' in def) return undefined;
  const p = def as unknown as Record<string, unknown>;
  if (p.kind !== undefined && p.kind !== 'diagram') return undefined;
  const id = p.id;
  if (typeof id !== 'string' || !rows.has(id)) return undefined;
  if (filled.has(id)) {
    if ('loader' in p && typeof p.loader === 'function' && !('detector' in p))
      throw new TypeError(
        `"${id}" is a first-party diagram id or type; pass { replace: true } to replace it`
      );
    return undefined;
  }
  if ('loader' in p) return lazySlotFill(id, p);
  return typeof p.parse === 'function' && typeof p.render === 'function'
    ? { id, eager: def as AnyPlugin }
    : undefined;
}

/** Builds the filled registry entry for one `DETECTORS` row of a first-party diagram. */
function filledEntry(
  row: FirstPartyEntry,
  existing: Entry,
  fill: SlotFill,
  loadOnce?: () => Promise<Loaded>,
  loadAscii?: () => Promise<AnyAsciiHook>
): Entry {
  if ('eager' in fill) {
    const loaded = ready(row, fill.eager);
    const formats = loaded.formats?.filter((f) => row.formats?.includes(f) ?? true) ?? [];
    return {
      ...row,
      id: row.id,
      formats,
      rowFormats: row.formats,
      detect: existing.detect,
      load: () => Promise.resolve(loaded),
      eager: loaded,
    };
  }
  return {
    ...row,
    id: row.id,
    formats: row.formats ?? [],
    rowFormats: row.formats,
    detect: existing.detect,
    load: () => loadOnce!().then((l) => ready(row, l.plugin, l.ascii, loadAscii !== undefined)),
    ...(loadAscii ? { loadAscii } : {}),
  };
}

/** Applies a validated first-party slot fill across every `DETECTORS` row for `fill.id`. */
function applySlot(
  entries: Entry[],
  rows: ReadonlyMap<string, readonly number[]>,
  fill: SlotFill
): void {
  const loadOnce =
    'eager' in fill ? undefined : memoOnce(() => fill.loader().then((m) => pluginOf(m, fill.id)));
  const loadAscii =
    'eager' in fill || fill.ascii === undefined
      ? undefined
      : memoOnce(() =>
          fill.ascii!().then((m) => {
            const hook = typeof m === 'function' ? m : (m as { ascii?: unknown } | null)?.ascii;
            if (typeof hook !== 'function')
              throw new TypeError(`The ascii entry of "${fill.id}" has no ascii function`);
            return hook as AnyAsciiHook;
          })
        );
  for (const index of rows.get(fill.id)!)
    entries[index] = filledEntry(DETECTORS[index]!, entries[index]!, fill, loadOnce, loadAscii);
}

/** The diagram plugin id of a `{ replace: true }` registration (including manifests). */
function replacedDiagramId(def: MermaidPlugin): string | undefined {
  try {
    const kind = kindOf(def);
    if (kind === 'extension' || kind === 'layout') return undefined;
    if (kind === 'manifest') {
      const manifest = readManifest((def as ManifestPlugin).manifest);
      return manifest.plugin === 'diagram' ? manifest.id : undefined;
    }
    const id = (def as { id?: unknown }).id;
    return typeof id === 'string' ? id : undefined;
  } catch {
    // An invalid definition that threw before committing is skipped so we never mask its error.
    return undefined;
  }
}

/**
 * Links unloaded first-party rows for replacements actually committed in `registry.replaced`,
 * without resetting already-loaded plugins (`lazyLoad: false`) and marking each replaced plugin id
 * filled (D166). Plugin-level replacements attach all rows of `pid`; type-level replacements
 * (e.g. `classDiagram`, `flowchart-v2`) leave sibling rows untouched so per-type semantics hold.
 */
function attachReplacedSlots(
  registry: Registry,
  index: FirstPartyIndex,
  rest: readonly MermaidPlugin[],
  filled: Set<string>
): void {
  for (const def of rest) {
    const rawId = replacedDiagramId(def);
    if (rawId === undefined || !registry.replaced.has(rawId)) continue;
    const pid = pluginIdOf(index, rawId);
    if (pid === undefined) continue;
    if (rawId === pid) {
      for (const rowIndex of index.rows.get(pid)!)
        if (registry.entries[rowIndex]!.id === undefined)
          registry.entries[rowIndex] = { ...registry.entries[rowIndex]!, id: pid };
    }
    filled.add(pid);
    registry.order = undefined;
  }
}

/** Reserves in-flight `{ replace: true }` first-party plugin ids and returns a release callback. */
function trackReplacing(
  replacing: Map<string, number>,
  index: FirstPartyIndex,
  rest: readonly MermaidPlugin[]
): () => void {
  const pending: string[] = [];
  for (const def of rest) {
    const rawId = replacedDiagramId(def);
    const pid = rawId === undefined ? undefined : pluginIdOf(index, rawId);
    if (pid === undefined) continue;
    pending.push(pid);
    replacing.set(pid, (replacing.get(pid) ?? 0) + 1);
  }
  return () => {
    for (const pid of pending) {
      const left = (replacing.get(pid) ?? 1) - 1;
      if (left <= 0) replacing.delete(pid);
      else replacing.set(pid, left);
    }
  };
}

/** Collects all currently claimed first-party plugin ids (filled, replacing, or replaced). */
function claimedPluginIds(
  filled: ReadonlySet<string>,
  replacing: ReadonlyMap<string, number>,
  replaced: ReadonlyMap<string, Entry>,
  index: FirstPartyIndex
): Set<string> {
  const seen = new Set([...filled, ...replacing.keys()]);
  for (const key of replaced.keys()) {
    const pid = pluginIdOf(index, key);
    if (pid !== undefined) seen.add(pid);
  }
  return seen;
}

/** Splits `flat` into first-party slot fills and entries to delegate to the base registry. */
function partitionBatch(
  flat: readonly MermaidPlugin[],
  rows: ReadonlyMap<string, readonly number[]>,
  seen: Set<string>,
  replace: boolean
): { readonly fills: SlotFill[]; readonly rest: MermaidPlugin[] } {
  const fills: SlotFill[] = [];
  const rest: MermaidPlugin[] = [];
  for (const def of flat) {
    const fill = asSlotFill(def, rows, seen, replace);
    if (fill) {
      seen.add(fill.id);
      fills.push(fill);
    } else {
      rest.push(def);
    }
  }
  return { fills, rest };
}

/**
 * A new `mermaid` API object with every v12 detector and no first-party diagram loaders (D925).
 * First-party diagrams register through `registerPlugins()` or `registerExternalDiagrams()`.
 */
export function createBase(
  version?: string,
  layoutParts?: Readonly<Record<string, LayoutLoader['loader']>>
): Mermaid {
  const index = firstPartyIndex();
  const { rows } = index;
  const empty: FirstPartyEntry[] = DETECTORS.map((e) => ({ type: e.type, pattern: e.pattern }));
  const api = createInstance(empty, DETECTORS, layoutParts, version);
  const k = sessionOf(api);
  const vacant = [...k.registry.entries];
  const filled = new Set<string>();
  const replacing = new Map<string, number>();
  const baseRegisterPlugins = api.registerPlugins;
  const baseRegisterExternalDiagrams = api.registerExternalDiagrams;

  // Observe each import immediately, even if an earlier load rejects first. Return the original
  // promise so the caller still sees failures in registration order. A committed replacement
  // owns its rows and loaded plugin independently of the failed fill (D166).
  function trackLoad(id: string, pending: Promise<unknown>): Promise<unknown> {
    pending.catch(() => {
      if (k.registry.replaced.has(id)) return;
      filled.delete(id);
      for (const i of rows.get(id)!) k.registry.entries[i] = vacant[i]!;
      void k.registry.reset(id);
      k.analyser.invalidate();
    });
    return pending;
  }

  async function register(
    defs: readonly (MermaidPlugin | readonly LayoutLoader[])[],
    options: RegisterOptions = {},
    diagramsOnly: boolean
  ): Promise<void> {
    const flat: MermaidPlugin[] = defs.flat();
    if (diagramsOnly) refuseNonDiagrams(flat);
    const { lazyLoad = true, replace = false } = options;
    const seen = claimedPluginIds(filled, replacing, k.registry.replaced, index);
    const { fills, rest } = partitionBatch(flat, rows, seen, replace);
    const delegate = () =>
      diagramsOnly
        ? baseRegisterExternalDiagrams(rest as readonly ExternalDiagram[], options)
        : baseRegisterPlugins(rest, options);

    k.analyser.invalidate();
    try {
      // Commit all synchronous slot fills before any `await` so concurrent registrations see them.
      const eagerLoads: (() => Promise<unknown>)[] = [];
      for (const fill of fills) {
        applySlot(k.registry.entries, rows, fill);
        filled.add(fill.id);
        const pending = k.registry.reset(fill.id);
        if (pending) {
          const tracked = trackLoad(fill.id, pending);
          eagerLoads.push(() => tracked);
        } else if (!('eager' in fill) && !lazyLoad) {
          eagerLoads.push(() => trackLoad(fill.id, k.registry.load(fill.id)));
        }
      }
      for (const load of eagerLoads) await load();
      if (rest.length > 0) {
        const release = replace ? trackReplacing(replacing, index, rest) : undefined;
        try {
          await delegate();
        } finally {
          release?.();
          if (replace) attachReplacedSlots(k.registry, index, rest, filled);
        }
      }
    } finally {
      k.analyser.invalidate();
    }
  }

  api.registerPlugins = (plugins, options) => register(plugins, options, false);
  api.registerExternalDiagrams = (diagrams, options) => register(diagrams, options, true);
  return api;
}
