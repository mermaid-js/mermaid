/**
 * Internal factory shared by `@mermaid-js/mermaid-base` and `mermaid/slim` (D925, amending D587):
 * builds a `Mermaid` instance with every v12 first-party detector present and no diagram loaders
 * wired yet. First-party diagrams register through `registerPlugins()` (or
 * `registerExternalDiagrams()`) as eager plugin objects or detector-less lazy `{ id, loader }`
 * entries, filling their built-in first-party detector slot(s) in v12 order.
 */
import type { PluginFormat } from '@mermaid-js/core';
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
  MermaidPlugin,
} from './registry.ts';
import { sessionOf } from './seam.ts';

type Hook = AnyPlugin['ascii'];

interface Loaded {
  plugin: AnyPlugin;
  ascii?: Hook;
}

/** Row indices in `DETECTORS` keyed by first-party plugin id. */
const FIRST_PARTY_ROWS: ReadonlyMap<string, readonly number[]> = (() => {
  const map = new Map<string, number[]>();
  for (let i = 0; i < DETECTORS.length; i++) {
    const id = DETECTORS[i]!.id;
    if (id === undefined) continue;
    const list = map.get(id);
    if (list) list.push(i);
    else map.set(id, [i]);
  }
  return map;
})();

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
  filled: ReadonlySet<string>,
  replace: boolean
): SlotFill | undefined {
  if (replace || 'manifest' in def) return undefined;
  const p = def as unknown as Record<string, unknown>;
  if (p.kind !== undefined && p.kind !== 'diagram') return undefined;
  const id = p.id;
  if (typeof id !== 'string' || !FIRST_PARTY_ROWS.has(id) || filled.has(id)) return undefined;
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
function applySlot(entries: Entry[], fill: SlotFill): void {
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
  for (const index of FIRST_PARTY_ROWS.get(fill.id)!)
    entries[index] = filledEntry(DETECTORS[index]!, entries[index]!, fill, loadOnce, loadAscii);
}

/** Links unloaded first-party rows by `id` so `{ replace: true }` replacements match their slots. */
function attachReplacedSlots(
  entries: Entry[],
  reset: (id: string) => void,
  rest: readonly MermaidPlugin[],
  filled: ReadonlySet<string>
): void {
  for (const def of rest) {
    const kind = kindOf(def);
    if (kind === 'extension' || kind === 'layout') continue;
    const id = (def as { id?: unknown }).id;
    if (typeof id !== 'string' || !FIRST_PARTY_ROWS.has(id) || filled.has(id)) continue;
    for (const index of FIRST_PARTY_ROWS.get(id)!) entries[index] = { ...entries[index]!, id };
    reset(id);
  }
}

/**
 * A new `mermaid` API object with every v12 detector and no first-party diagram loaders (D925).
 * First-party diagrams register through `registerPlugins()` or `registerExternalDiagrams()`.
 */
export function createBase(
  version?: string,
  layoutParts?: Readonly<Record<string, LayoutLoader['loader']>>
): Mermaid {
  const empty: FirstPartyEntry[] = DETECTORS.map((e) => ({ type: e.type, pattern: e.pattern }));
  const api = createInstance(empty, DETECTORS, layoutParts, version);
  const k = sessionOf(api);
  const filled = new Set<string>();
  const baseRegisterPlugins = api.registerPlugins;
  const baseRegisterExternalDiagrams = api.registerExternalDiagrams;

  async function register(
    defs: readonly (MermaidPlugin | readonly LayoutLoader[])[],
    options: RegisterOptions = {},
    diagramsOnly: boolean
  ): Promise<void> {
    const flat: MermaidPlugin[] = defs.flat();
    if (diagramsOnly) refuseNonDiagrams(flat);
    const { lazyLoad = true, replace = false } = options;
    const seen = new Set(filled);
    const fills: SlotFill[] = [];
    const rest: MermaidPlugin[] = [];
    for (const def of flat) {
      const fill = asSlotFill(def, seen, replace);
      if (fill) {
        seen.add(fill.id);
        fills.push(fill);
      } else {
        rest.push(def);
      }
    }
    const delegate = () =>
      diagramsOnly
        ? baseRegisterExternalDiagrams(rest as readonly ExternalDiagram[], options)
        : baseRegisterPlugins(rest, options);

    k.analyser.invalidate();
    try {
      for (const fill of fills) {
        applySlot(k.registry.entries, fill);
        filled.add(fill.id);
        k.registry.reset(fill.id);
        if (!('eager' in fill) && !lazyLoad) await k.registry.load(fill.id);
      }
      if (rest.length > 0) {
        await delegate();
        if (replace)
          attachReplacedSlots(k.registry.entries, (id) => k.registry.reset(id), rest, filled);
      }
    } finally {
      k.analyser.invalidate();
    }
  }

  api.registerPlugins = (plugins, options) => register(plugins, options, false);
  api.registerExternalDiagrams = (diagrams, options) => register(diagrams, options, true);
  return api;
}
