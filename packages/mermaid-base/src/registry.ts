/**
 * The diagram and layout registry (DESIGN §12, R-PLUG-6, R-LAYOUT-2). One instance per
 * `mermaid` API object; nothing here is module-level state.
 */
import {
  MermaidError,
  readManifest,
  type AsciiHook,
  type DiagramPlugin,
  type ExtensionPlugin,
  type LayoutSupport,
  type LazyExtension,
} from '@mermaid-js/core';
import { checkFragment, type ConfigFragment, type ResolvedConfig } from '@mermaid-js/core/config';
import { cellLayout, type CellLayoutSource } from '@mermaid-js/core/internal/cell-layout';
import { layeredPx as layered, type LayoutEngine } from '@mermaid-js/core/internal/layout-runtime';
import { lineHops } from '@mermaid-js/core/layout/hops';
import {
  detectText,
  diagramStart,
  firstPartyDetects,
  type PreprocessResult,
} from '@mermaid-js/core/preprocess';
import { THEME_VARIABLE_TABLE, type ThemeRuleTable } from '@mermaid-js/core/theme';
import { unregisteredPluginHint, why } from './errors.ts';
import type { FirstPartyDiagramId } from './generated/detectors.gen.ts';
import {
  checkLayout,
  isNonEmpty,
  kindOf,
  needs,
  refuseNonDiagrams,
  typeError,
} from './plugin-kind.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- D166: the registry holds plugins of every model and layout type
export type AnyPlugin = DiagramPlugin<any, any> & CellLayoutSource<any, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- D76: the registry holds ascii hooks of every model and layout type
export type AnyAsciiHook = AsciiHook<any, any>;

/** A row of the generated first-party table. Rows without `load` have no v13 package yet. */
export interface FirstPartyEntry {
  /** The v12 diagram type (`flowchart-v2`), as `detectType` reports it. */
  readonly type: string;
  /** v12's detector, run on the text from the diagram's first line. */
  readonly pattern: RegExp;
  /** The plugin id (`flowchart`). */
  readonly id?: string;
  readonly formats?: readonly string[];
  /** The config section the type reads on top of its plugin's (`swimlane`, D534). */
  readonly section?: string;
  /** The type's default layout, below every config layer (`elk`, `swimlane`; D534). */
  readonly layout?: string;
  readonly load?: () => Promise<AnyPlugin>;
  /** The lazily loaded text-output hook (manifest key `ascii`, D76). */
  readonly loadAscii?: () => Promise<AnyAsciiHook>;
}

/** A lazy third-party diagram: detected eagerly, loaded on first use. */
export interface LazyDiagram {
  /** Its plugin kind (D920). */
  readonly kind?: 'diagram';
  readonly id: string;
  /** As `DiagramPlugin.detector`: the cleaned text and the integrator's config. */
  detector(text: string, config?: Readonly<Record<string, unknown>>): boolean;
  loader(): Promise<AnyPlugin | { diagram: AnyPlugin }>;
  readonly formats?: readonly string[];
}

/**
 * A plugin given by its package.json `mermaid` manifest (DESIGN §12.1, R-PLUG-3). A diagram
 * needs the eager `detector` and is loaded on first use; an extension has no detector and is
 * loaded on registration (its activation); a layout package registers each of its `names`
 * lazily and is loaded when a diagram names one (D177). `load` imports the manifest's `entry`.
 */
export interface ManifestPlugin {
  /** The `mermaid` value of the plugin's package.json; checked by `readManifest`. */
  readonly manifest: unknown;
  /** The detector module's function (diagrams only). */
  readonly detector?: (text: string, config?: Readonly<Record<string, unknown>>) => boolean;
  load(): Promise<unknown>;
  /** Imports the manifest's `ascii` entry (diagrams with one); its `ascii` export is the hook. */
  readonly loadAscii?: () => Promise<unknown>;
  /**
   * The fragment the manifest's `config` module exports (layouts with one), loaded eagerly
   * with the manifest, like a detector (D153).
   */
  readonly config?: ConfigFragment;
  /**
   * The extension the same `config` module exports as `extension` (layouts with one), loaded
   * with it. It runs only on renders laid out by one of the package's names, as
   * `LayoutLoader.extension` (ELK's warnings).
   */
  readonly extension?: ExtensionPlugin;
}

/** An extension in the registry: either eager hooks or a lazy loader descriptor (D911). */
export type RegisteredExtension = ExtensionPlugin | LazyExtension;

/**
 * A lazy first-party diagram for filling an unloaded first-party slot on
 * `@mermaid-js/mermaid-base` and `mermaid/slim` (D925): reuses the built-in first-party
 * detector(s) for `id` in v12 order and loads the diagram module on first use. A bundler puts
 * the imported module in a chunk of its own. Replacing a first-party slot with `{ replace: true }`
 * requires a `DiagramPlugin`, `LazyDiagram`, or `ManifestPlugin` (with a `detector`).
 */
export interface FirstPartyDiagramLoader {
  /** Its plugin kind (D920). */
  readonly kind?: 'diagram';
  readonly id: FirstPartyDiagramId;
  /** Loads the diagram module (e.g. a dynamic import of `@mermaid-js/diagram-flowchart`). */
  loader(): Promise<unknown>;
  /**
   * Optional lazy text-output hook loader (e.g. a dynamic import of
   * `@mermaid-js/diagram-flowchart/ascii`), loaded only when `format: 'ascii'` is requested.
   */
  readonly ascii?: () => Promise<unknown>;
}

/** `registerExternalDiagrams` input (v12's): a diagram, given or by manifest (D920, D925). */
export type ExternalDiagram = AnyPlugin | LazyDiagram | FirstPartyDiagramLoader | ManifestPlugin;

/**
 * `registerPlugins` input (D920): a diagram, an extension (eager or lazy, D911) or a layout,
 * given or by manifest.
 */
export type MermaidPlugin = ExternalDiagram | RegisteredExtension | LayoutLoader;

/** `registerLayoutLoaders` input (R-LAYOUT-2): an engine `(graph, ctx?) → LayoutModel`. */
export interface LayoutLoader {
  /** Its plugin kind (D920). */
  readonly kind?: 'layout';
  /** A layout has a name, not an id: this tells it apart from a lazy diagram's literal. */
  readonly id?: never;
  readonly name: string;
  /** The engine, or a module holding it as `layout` or `default`. */
  readonly loader: () => Promise<
    LayoutEngine | { layout: LayoutEngine } | { default: LayoutEngine }
  >;
  /**
   * The layout plugin's config fragment (D153), known from registration on, before the engine
   * loads. Loaders of one package share one fragment object (one id).
   */
  readonly config?: ConfigFragment;
  /**
   * The layout plugin's own hooks (an extension plugin, D174: ELK's warnings). They run only on
   * renders laid out by this loader's name, so other renders keep the stream writer. Loaders of
   * one package share one.
   */
  readonly extension?: ExtensionPlugin;
  /**
   * What the engine honours beyond the plain graph (D784): `pin` for `LayoutNode.pin`. A graph
   * with a pin laid out by an engine without it warns `LAYOUT_PIN_IGNORED`.
   * An offer: a value this Mermaid does not know is never asked for.
   */
  readonly supports?: readonly LayoutSupport[];
}

/**
 * One entry of the discovered list (D166): one package the CDN queue was given. Discovered
 * diagrams are detected in the order they were handed over. `plugin` is anything `registerPlugins`
 * takes (a `plugin: "layout"` manifest too, D177); `layout` registers each of `names` lazily,
 * as `registerLayoutLoaders` does, with the package's config fragment if it has one (D153).
 */
export type DiscoveredPlugin =
  | {
      readonly kind: 'plugin';
      /** The npm package name (`@scope/name`), the name in warnings. */
      readonly package: string;
      readonly plugin: MermaidPlugin;
    }
  | {
      readonly kind: 'layout';
      readonly package: string;
      /** The layout names it answers to (`elk`, `elk.stress`). */
      readonly names: readonly string[];
      readonly loader: LayoutLoader['loader'];
      readonly config?: ConfigFragment;
      /** Its hooks, run only on renders laid out by one of `names` (`LayoutLoader.extension`). */
      readonly extension?: ExtensionPlugin;
      /** `LayoutLoader.supports`, for each of `names`. */
      readonly supports?: readonly LayoutSupport[];
    };

/** The `PLUGIN_SKIPPED` warning: a package (or one of its names) not registered, and why. */
export interface SkippedPlugin {
  readonly code: 'PLUGIN_SKIPPED';
  readonly message: string;
  readonly package: string;
}

export interface Entry extends Detected {
  readonly formats: readonly string[];
  /**
   * A first-party row's own formats, which bound its plugin's: a type can draw fewer formats
   * than the package that serves it (a manifest's `typeOptions` `formats`).
   */
  readonly rowFormats?: readonly string[];
  /**
   * `firstParty` is core's `firstPartyDetects` for the source: a first-party row's test on the
   * text from the diagram's start (front matter, leading directives and comments skipped), then
   * on v12's comment-cut text. `clean` is the text third-party detectors are given (core's
   * `detectText`), built on first use.
   */
  readonly detect: (
    firstParty: (test: (text: string) => boolean) => boolean,
    clean: () => string,
    config: Readonly<Record<string, unknown>> | undefined
  ) => boolean;
  readonly load?: () => Promise<AnyPlugin>;
  readonly loadAscii?: () => Promise<AnyAsciiHook>;
  /** An eagerly given plugin (no loader): ready as soon as the entry is active. */
  readonly eager?: AnyPlugin;
}

/** A diagram, extension or layout package checked and ready to enter a source. */
export type Resolved =
  | { readonly extension: RegisteredExtension }
  | { readonly diagram: Entry }
  | { readonly layouts: readonly LayoutLoader[] };

/** The id of an extension (given, or by manifest) without loading it; else undefined. */
function extensionIdOf(def: MermaidPlugin): string | undefined {
  try {
    const kind = kindOf(def);
    if (kind === 'extension') return (def as ExtensionPlugin).id;
    if (kind !== 'manifest') return undefined;
    const manifest = readManifest((def as ManifestPlugin).manifest);
    return manifest.plugin === 'extension' ? manifest.id : undefined;
  } catch {
    return undefined;
  }
}

/** A discovered entry: `[package, seq, value]`. */
type Found<T> = readonly [pkg: string, seq: number, value: T];

export interface Detected {
  /** v12 diagram type. */
  readonly type: string;
  /** Plugin id; undefined when the type has no v13 package (R-COMPAT-7). */
  readonly id: string | undefined;
  /** {@link FirstPartyEntry.section}. */
  readonly section?: string;
  /** {@link FirstPartyEntry.layout}. */
  readonly layout?: string;
}

/** One `PLUGIN_SKIPPED` warning naming `pkg` and why it was skipped. */
export const skippedWarning = (pkg: string, reason: string): SkippedPlugin => ({
  code: 'PLUGIN_SKIPPED',
  message: `Plugin package "${pkg}" was skipped: ${reason}`,
  package: pkg,
});

/** Names the built-in engine answers to silently (DESIGN §6.1): `layered` and v12's `dagre`. */
export const builtIn = (name: string): boolean => name === 'layered' || name === 'dagre';

/**
 * Lazy chunks loaded under a layout name that are no engine: flowchart's lane part, the one
 * part `layoutParts` may name (`layoutPart`, first-party only, #651). Never a `layout` (`find`),
 * and no loader replaces them (`registerLayouts`; discovery refuses every `LAZY_LAYOUTS` name).
 */
const NOT_ENGINES: ReadonlySet<string> = new Set(['flowchartLanes']);

/**
 * First-party engines loaded on first use (D280, D284), each its own chunk outside core's
 * closure (R-PERF-8). A diagram reaches one only when it is its `layoutEngine.default` (D285),
 * unless a loader of the same name is registered or the engine is a peer of `layered`.
 */
const LAZY_LAYOUTS = new Map<string, LayoutLoader['loader']>([
  ['tree', () => import('@mermaid-js/core/layout/tree').then((m) => m.tree)],
  ['compass', () => import('@mermaid-js/core/layout/compass').then((m) => m.compass)],
  ['swimlane', () => import('@mermaid-js/core/layout/swimlane')],
]);

/** Optional layout plugin names that report a package-specific missing-plugin state (D888, #1711). */
const OPTIONAL_LAYOUT_STATES = new Map<string, LayoutFound['state']>([
  ['tidy-tree', 'tidy-tree'],
  ['grid', 'grid'],
]);

/**
 * A lazy first-party engine that nobody replaced: only for a diagram that names it (D285),
 * unless it is a peer of `layered` (D327, D502, D535). A chunk that is no engine: never.
 */
function isGatedLayout(
  name: string,
  declares: boolean,
  loader: LayoutLoader['loader'] | undefined
): boolean {
  return (
    NOT_ENGINES.has(name) ||
    (!declares &&
      name !== 'compass' &&
      name !== 'swimlane' &&
      loader !== undefined &&
      loader === LAZY_LAYOUTS.get(name))
  );
}

/** The engine a render asks for: `layout`, through the diagram's aliases (D284). */
export function layoutName(config: ResolvedConfig, plugin: AnyPlugin): string {
  const name = String(config.layout ?? 'layered');
  const aliases = plugin.layoutEngine?.aliases;
  return aliases && Object.hasOwn(aliases, name) ? aliases[name]! : name;
}

/**
 * v12's ELK names, `elk` and `elk.<algorithm>` (D171). Without an ELK engine registered they draw
 * with the built-in engine and warn `ELK_NOT_INSTALLED` (D173). Core never names the package.
 */
/** `elk` or `elk.<anything>`: a name only an ELK layout plugin lays out (D171, D173). */
export const isElkName = (name: string): boolean => name === 'elk' || name.startsWith('elk.');

/** A `layout` name's engine (`Registry.layout`). */
export interface LayoutFound {
  readonly engine: LayoutEngine;
  readonly state: 'ready' | 'missing' | 'unknown' | 'elk' | 'tidy-tree' | 'grid';
  /** The engine to load before a synchronous render can draw. */
  readonly need?: string;
  /** The diagram's default, drawing in place of an unknown or uninstalled engine. */
  readonly standIn?: string;
}

/** What a loader resolved to: the plugin or engine itself, or the module that exports it. */
const unwrap = <T>(m: T | { diagram: T } | { layout: T } | { default: T }): T => {
  const o = m as Record<string, unknown> | null;
  return typeof o === 'object' &&
    o !== null &&
    !(typeof o.parse === 'function' && typeof o.render === 'function') &&
    ('diagram' in o || 'layout' in o || 'default' in o)
    ? ((o.diagram ?? o.layout ?? o.default) as T)
    : (m as T);
};

/** Theme variables core defines: a fragment's own must not reuse them. */
const THEME_NAMES: ReadonlySet<string> = new Set(Object.keys(THEME_VARIABLE_TABLE));

const HOOKS = 'postParse postLayout postRender afterMount'.split(' ');
const LAYOUT_EXT_BANNED = 'claims inline glyphs resources'.split(' ');

function checkExtension(value: unknown): RegisteredExtension {
  const p = value as Record<string, unknown>;
  if (typeof value !== 'object' || !value || !isNonEmpty(p.id))
    typeError('An extension plugin needs a non-empty string id');
  const label = `Extension "${p.id}"`;
  needs(
    label,
    p,
    HOOKS.filter((h) => p[h] !== undefined)
  );
  if ('detector' in p) typeError(`${label} must not have a detector`);
  if ('load' in p || 'needs' in p) needs(label, p, ['load', 'needs']);
  return value as RegisteredExtension;
}

/**
 * A layout loader's extension (D174) runs only on renders that layout draws, which is known only
 * once the config is resolved: after parse claims are read and while inline providers, glyphs
 * and resources are gathered for every render. So it may have hooks and a config fragment, never
 * those (DESIGN §12.2).
 */
function checkLayoutExtension(value: unknown): ExtensionPlugin {
  const p = checkExtension(value);
  const bad =
    'load' in p
      ? 'be lazy'
      : LAYOUT_EXT_BANNED.find((k) => p[k as keyof ExtensionPlugin] !== undefined);
  if (bad !== undefined)
    typeError(
      `A layout extension "${p.id}" must not ${bad === 'be lazy' ? bad : `have "${bad}"`}: register it with registerPlugins`
    );
  return p;
}

/** Replaces an existing item with the same `id` in place, or appends `item`. */
function upsertById<T extends { readonly id?: string }>(list: T[], item: T): void {
  const at = list.findIndex((e) => e.id === item.id);
  if (at >= 0) list[at] = item;
  else list.push(item);
}

/** Discovered items whose ids are not overridden by `explicit`, followed by `explicit`. */
function mergeDiscovered<T extends { readonly id?: string }>(
  discovered: readonly Found<T>[],
  explicit: readonly T[]
): T[] {
  const ids = new Set(explicit.map((e) => e.id));
  return [...discovered.filter((d) => !ids.has(d[2].id)).map((d) => d[2]), ...explicit];
}

function validateLayoutLoaders(loaders: readonly LayoutLoader[]): void {
  const own = loaders.flatMap((l) => [l.config, l.extension?.config]);
  for (const f of new Set(own)) if (f !== undefined) checkFragment(f, THEME_NAMES);
  for (const l of loaders) if (l.extension !== undefined) checkLayoutExtension(l.extension);
}

const belongs = (kind: string, id: string, who: string): string =>
  `${kind} "${id}" belongs to "${who}"`;

/** A discovered layout name: what `layoutEntry` returns for it. */
interface FoundLayout extends Pick<LayoutLoader, 'name' | 'extension' | 'supports'> {
  readonly package: string;
  readonly seq: number;
  readonly value: LayoutLoader['loader'];
}

/** Why a discovered layout cannot take this name, in diagnostic priority order. */
function layoutConflict(
  name: string,
  duplicate: boolean,
  owner: FoundLayout | undefined,
  seq: number
): string | undefined {
  if (!isNonEmpty(name)) return 'a layout name is empty';
  if (duplicate) return `layout "${name}" was already discovered`;
  if (builtIn(name) || LAZY_LAYOUTS.has(name)) return `"${name}" is a first-party layout`;
  if (owner && owner.seq < seq) return belongs('layout', name, owner.package);
  return undefined;
}

export class Registry {
  /** @internal First-party rows, in v12 order (ADR-6); `slim.ts` fills unloaded slots (D925). */
  readonly entries: Entry[];
  /** Every first-party id and v12 type, for the collision rules (D166). */
  readonly #firstPartyNames = new Set<string>();
  /** @internal Explicit `{ replace: true }` registrations, by the first-party id they take over; `slim.ts` checks it (D925). */
  readonly replaced = new Map<string, Entry>();
  /** Discovered diagrams, in the order handed over; the first one with an id wins it. */
  readonly #discovered: Found<Entry>[] = [];
  /** Explicit diagrams, in call order. */
  readonly #external: Entry[] = [];
  /** @internal Detection order, rebuilt after each registration; `slim.ts` clears it after linking replaced slots (D925). */
  order: Entry[] | undefined;
  /** Discovered extensions, in the order handed over. */
  readonly #discoveredExtensions: Found<RegisteredExtension>[] = [];
  /** Every discovered (package, kind, id or name) seen so far, registered or not. */
  readonly #claimed = new Set<string>();
  /** How many discovered entries were handed over so far: the next one's `seq`. */
  #handed = 0;
  /** Explicit extensions, in call order (a repeated id keeps its place). */
  readonly #explicitExtensions: RegisteredExtension[] = [];
  readonly #plugins = new Map<string, AnyPlugin>();
  readonly #loading = new Map<string, Promise<AnyPlugin>>();
  readonly #asciiHooks = new Map<string, { hook?: AnyAsciiHook }>();
  /** Private cell placement of each loaded plugin object, scoped to this registry. */
  readonly cellLayouts = new WeakMap<AnyPlugin, NonNullable<AnyPlugin['layout']>>();
  /** Explicitly registered layouts by name, with their extension (D174) and supports (D784). */
  readonly #layoutLoaders = new Map<string, LayoutLoader>();
  /** Whether any ELK name (`elk`, `elk.*`) has a registered or discovered loader. */
  #elkRegistered = false;
  readonly #discoveredLayouts: FoundLayout[] = [];
  readonly #layouts = new Map<string, LayoutEngine>();
  readonly #layoutLoading = new Map<string, readonly [LayoutLoader['loader'], Promise<void>]>();
  /** First-party drawing parts injected by `mermaid` (e.g. `flowchartLanes`, #651). */
  readonly #lazyParts: Readonly<Record<string, LayoutLoader['loader']>> | undefined;
  readonly #fragmentsById = new Map<string, ConfigFragment>();
  #fragmentList: readonly ConfigFragment[] = [];
  #rules: ThemeRuleTable | undefined;

  /**
   * `firstParty`: the generated table, with loaders (`mermaid`) or without (`mermaid-base`).
   * `names`: every first-party row, for the collision rules (D166), whatever was loadable;
   * `mermaid-base` passes the full detector table.
   * `layoutParts`: first-party drawing-part loaders (e.g. `flowchartLanes` from `mermaid`).
   */
  constructor(
    firstParty: readonly FirstPartyEntry[],
    names: readonly { readonly type: string; readonly id?: string }[] = firstParty,
    layoutParts?: Readonly<Record<string, LayoutLoader['loader']>>
  ) {
    this.#lazyParts = layoutParts;
    for (const e of names) {
      this.#firstPartyNames.add(e.type);
      if (e.id !== undefined) this.#firstPartyNames.add(e.id);
    }
    this.entries = firstParty.map((e) => ({
      ...e,
      id: e.id,
      formats: e.formats ?? [],
      rowFormats: e.formats,
      detect: (detects) => detects((text) => e.pattern.test(text)),
    }));
  }

  /**
   * The config fragments of the registered plugins (D153), in registration order. The array
   * is replaced, never changed, when a fragment is added: compare it by identity.
   */
  fragments(): readonly ConfigFragment[] {
    return this.#fragmentList;
  }

  /** Checks and adds a plugin's fragment; one per id, a later one replaces it. */
  #addFragment(fragment: unknown): void {
    if (fragment === undefined) return;
    const f = checkFragment(fragment, THEME_NAMES);
    if (this.#fragmentsById.get(f.id) === f) return;
    this.#fragmentsById.delete(f.id);
    this.#fragmentsById.set(f.id, f);
    this.#fragmentList = Object.freeze([...this.#fragmentsById.values()]);
    const rules: Record<string, string> = {};
    for (const x of this.#fragmentList) Object.assign(rules, x.themeVariables);
    this.#rules = Object.keys(rules).length > 0 ? Object.freeze(rules) : undefined;
  }

  /** The fragments' theme variables with their defaults, for `createTheme`; undefined if none. */
  themeRules(): ThemeRuleTable | undefined {
    return this.#rules;
  }

  /** The `{ replace: true }` plugin that took over a first-party row (by its id or its type). */
  #replacementOf(row: Entry): Entry | undefined {
    return (
      (row.id === undefined ? undefined : this.replaced.get(row.id)) ?? this.replaced.get(row.type)
    );
  }

  /** First-party (replacements in their slot), then discovered as handed over, then explicit. */
  #detectionOrder(): Entry[] {
    if (this.order) return this.order;
    const out: Entry[] = [];
    const seen = new Set<Entry>();
    for (const e of this.entries) {
      const r = this.#replacementOf(e);
      if (!r) out.push(e);
      else if (!seen.has(r)) {
        seen.add(r);
        out.push(r);
      }
    }
    out.push(...mergeDiscovered(this.#discovered, this.#external));
    return (this.order = out);
  }

  /** The v12 type of every registered entry, in detection order. */
  types(): string[] {
    return this.#detectionOrder().map((e) => e.type);
  }

  /** The diagram type of `src`, or throws `MermaidError` (v12 order; first match wins). */
  detect(src: string, pre: PreprocessResult, config?: Readonly<Record<string, unknown>>): Detected {
    const start = diagramStart(src, pre);
    const body = src.slice(start);
    // No character lower-cases to a `-`, so the start is tested as written.
    if (body.trimStart().startsWith('---')) {
      throw new MermaidError(
        'SYNTAX',
        'Diagrams beginning with --- are not valid. If you were trying to use a YAML front-matter, ' +
          "please ensure that you've correctly opened and closed the YAML front-matter with un-indented `---` blocks",
        { source: src, offset: start, length: 3 }
      );
    }
    // `body.trim().toLowerCase() === 'error'` without lower-casing the body: `\s` is what `trim`
    // removes, and only ASCII letters fold to `e`, `r` and `o` under `/i`.
    if (/^\s*error\s*$/i.test(body)) return { type: 'error', id: undefined };
    let clean: string | undefined;
    const cleaned = () => (clean ??= detectText(src, start, pre));
    const detects = firstPartyDetects(src, start, pre);
    for (const e of this.#detectionOrder()) {
      // The entry itself: its type, id, section and layout (D534).
      if (e.detect(detects, cleaned, config)) return e;
    }
    throw new MermaidError(
      'UNSUPPORTED_DIAGRAM',
      `No diagram type detected matching given configuration for text: ${body.slice(0, 200)}${unregisteredPluginHint()}`,
      { source: src, offset: start }
    );
  }

  /**
   * A first-party type's default layout (D534), for `preload`: `elk` for `flowchart-elk`,
   * `swimlane` for `swimlane`. The type only, never a plugin id (`flowchart` must not load ELK).
   */
  layoutOf(type: string): string | undefined {
    return this.entries.find((x) => x.type === type)?.layout;
  }

  /** The loaded plugin for a detected type, if any. */
  plugin(id: string): AnyPlugin | undefined {
    return this.#plugins.get(id);
  }

  #entryFor(typeOrId: string): Entry | undefined {
    const match = (e: Entry): boolean => e.type === typeOrId || e.id === typeOrId;
    const explicit = this.#external.find(match);
    if (explicit) return explicit;
    // A type finds its own row before a row whose plugin id it is (`c4` after `c4beta`).
    const first = this.entries.find((e) => e.type === typeOrId) ?? this.entries.find(match);
    if (first) return this.#replacementOf(first) ?? first;
    return this.replaced.get(typeOrId) ?? this.#discovered.find((d) => match(d[2]))?.[2];
  }

  /** Loads the plugin `id` (a plugin id or v12 type); undefined if it has no package. */
  async load(typeOrId: string): Promise<AnyPlugin | undefined> {
    const entry = this.#entryFor(typeOrId);
    const id = entry?.id;
    if (id === undefined || !entry!.load) return undefined;
    const have = this.#plugins.get(id);
    if (have) return have;
    let pending = this.#loading.get(id);
    if (!pending) {
      const owner = this.#entryFor(id);
      pending = entry!.load().then((p) => {
        // A registration while this loaded may have replaced the entry.
        if (this.#entryFor(id) === owner) this.#plugins.set(id, p);
        return p;
      });
      this.#loading.set(id, pending);
      pending.catch(() => this.#loading.delete(id));
    }
    return pending;
  }

  /** Loads the plugin's own text hook or its lazy manifest entry (D76). */
  async loadAscii(typeOrId: string): Promise<AnyAsciiHook | undefined> {
    const entry = this.#entryFor(typeOrId);
    const id = entry?.id;
    if (!id || entry.rowFormats?.includes('ascii') === false) return undefined;
    // A replacement gets a fresh slot even if both entries export the same plugin object.
    const slot = this.#asciiHooks.get(id) ?? {};
    this.#asciiHooks.set(id, slot);
    const [plugin, { loadAscii }] = await Promise.all([
      this.load(id),
      import('./ascii/load-hook.ts'),
    ]);
    return plugin && loadAscii(plugin, entry, slot, this.cellLayouts);
  }

  /** The loaded text-output hook of plugin `id`, if any. */
  ascii(id: string): AnyAsciiHook | undefined {
    const plugin = this.#plugins.get(id);
    if (typeof plugin?.ascii === 'function') return plugin.ascii.bind(plugin);
    return this.#asciiHooks.get(id)?.hook;
  }

  formats(typeOrId: string): readonly string[] {
    const entry = this.#entryFor(typeOrId);
    const id = entry?.id;
    if (!id) return [];
    const plugin = this.#plugins.get(id);
    const all = plugin?.formats ?? entry.formats;
    const row = entry.rowFormats;
    const declared = row ? all.filter((f) => row.includes(f)) : all;
    return plugin && typeof plugin.ascii !== 'function' && !entry.loadAscii
      ? declared.filter((f) => f !== 'ascii')
      : declared;
  }

  /** @internal Forgets what was loaded for `id`; an eager entry is ready again at once. */
  reset(id: string): Promise<unknown> | undefined {
    this.order = undefined;
    this.#plugins.delete(id);
    this.#loading.delete(id);
    this.#asciiHooks.delete(id);
    const eager = this.#entryFor(id)?.eager;
    if (!eager) return undefined;
    this.#plugins.set(id, eager);
    return eager.ascii && eager[cellLayout] ? this.loadAscii(id) : undefined;
  }

  /** Checks one `registerPlugins` input; loads an extension's entry (its activation). */
  async #resolve(def: MermaidPlugin): Promise<Resolved> {
    const kind = kindOf(def);
    if (kind === 'extension') return { extension: checkExtension(def) };
    if (kind === 'layout') {
      checkLayout(def as LayoutLoader);
      return { layouts: [def as LayoutLoader] };
    }
    if (kind !== 'manifest') {
      const isPlugin = kind === 'plugin';
      return { diagram: diagramEntry(def as AnyPlugin | LazyDiagram, isPlugin) };
    }
    const manifestDef = def as ManifestPlugin;
    const manifest = readManifest(manifestDef.manifest);
    // Activation begins with registration. Diagram and layout entries stay lazy.
    const activation =
      manifest.plugin === 'extension' && manifestDef.detector === undefined
        ? manifestDef.load()
        : undefined;
    const [module, { resolveManifest }] = await Promise.all([
      activation,
      import('./manifest-loaders.ts'),
    ]);
    return resolveManifest(manifest, manifestDef, module, { diagramEntry, checkExtension });
  }

  /** Synchronously registers one eager or lazy extension (and its config fragment) in explicit order. */
  registerExtension(ext: RegisteredExtension): void {
    const checked = checkExtension(ext);
    this.#addFragment(checked.config);
    upsertById(this.#explicitExtensions, checked);
  }

  /**
   * Explicit third-party diagrams, detected after every first-party and discovered type
   * (ADR-6, D166), in call order. A first-party id or v12 type throws `TypeError` unless
   * `replace`, which puts the plugin in the slot of the first-party rows with that id or type.
   * Extensions join the hook order after the discovered ones ({@link extensions}).
   */
  async registerExternal(
    defs: readonly (MermaidPlugin | readonly LayoutLoader[])[],
    lazyLoad: boolean,
    replace = false,
    diagramsOnly = false
  ): Promise<void> {
    const flat: MermaidPlugin[] = defs.flat();
    if (diagramsOnly) refuseNonDiagrams(flat);
    for (const def of flat) {
      const r = await this.#resolve(def);
      if ('layouts' in r) {
        this.registerLayouts(r.layouts);
        continue;
      }
      if ('extension' in r) {
        this.registerExtension(r.extension);
        continue;
      }
      const entry = r.diagram;
      const id = entry.id!;
      if (this.#firstPartyNames.has(id)) {
        if (!replace)
          typeError(
            `"${id}" is a first-party diagram id or type; pass { replace: true } to replace it`
          );
        this.replaced.set(id, entry);
      } else {
        upsertById(this.#external, entry);
      }
      const text = this.reset(id);
      if (text) await text;
      if (!entry.eager && !lazyLoad) await this.load(id);
    }
  }

  /** Extension hook order: discovered as handed over, then explicit in call order. */
  extensions(): RegisteredExtension[] {
    return mergeDiscovered(this.#discoveredExtensions, this.#explicitExtensions);
  }

  #hasExplicitExt(id: string): boolean {
    return this.#explicitExtensions.some((e) => e.id === id);
  }

  /**
   * The discovered list: diagrams detected after first-party, in the order they were handed
   * over (the order of `list`, call after call), whichever entry finishes loading first;
   * extensions loaded now; layouts registered lazily. Never throws. Whatever cannot be used
   * gives one `PLUGIN_SKIPPED` warning naming the package: a first-party id or type, an id or
   * layout name an entry handed over earlier holds (also when that entry registers later and
   * displaces it), a repeated entry, a bad manifest, a failing extension entry. A layout
   * package loses only its offending names.
   */
  async registerDiscovered(list: readonly DiscoveredPlugin[]): Promise<SkippedPlugin[]> {
    const warnings: SkippedPlugin[] = [];
    const skip = (pkg: string, reason: string): void =>
      void warnings.push(skippedWarning(pkg, reason));
    // Taken before the first await, so the order is the one of the calls.
    const first = this.#handed;
    this.#handed += list.length;
    // Every entry resolves at once (extension entries load now), so slow entries share one
    // wait instead of adding up; they are then applied in list order.
    const resolved = list.map((item) => {
      const { package: name, kind } = item as { package?: unknown; kind?: unknown };
      if (kind !== 'plugin' || !isNonEmpty(name)) return undefined;
      const p = this.#resolveDiscovered((item as { plugin: MermaidPlugin }).plugin);
      p.catch(() => undefined);
      return p;
    });
    for (const [i, item] of list.entries()) {
      const { package: name, kind } = item as { package?: unknown; kind?: unknown };
      const pkg = isNonEmpty(name) ? name : '';
      const from = [pkg, first + i] as const;
      try {
        if (!pkg) typeError('it has no package name');
        if (kind === 'layout') {
          const layout = item as Extract<DiscoveredPlugin, { kind: 'layout' }>;
          if (typeof layout.loader !== 'function') typeError('its layout loader is missing');
          if (!Array.isArray(layout.names as unknown) || !layout.names.length)
            typeError('it names no layouts');
          this.#discoverLayouts(
            from,
            layout.names.map((n) => ({ ...layout, name: n })),
            skip
          );
        } else if (kind === 'plugin') {
          const text = this.#discoverPlugin(from, (await resolved[i])!, skip);
          if (text) await text;
        } else {
          typeError(`unknown kind ${JSON.stringify(kind)}`);
        }
      } catch (e) {
        skip(pkg || '(unnamed)', why(e));
      }
    }
    return warnings;
  }

  /**
   * A discovered plugin, resolved; an extension whose id is registered explicitly is not
   * loaded at all (explicit beats discovered, silently, as for diagrams and layouts).
   */
  async #resolveDiscovered(def: MermaidPlugin): Promise<Resolved | string> {
    const id = extensionIdOf(def);
    if (id !== undefined && this.#hasExplicitExt(id)) return id;
    return this.#resolve(def);
  }

  #claim(pkg: string, kind: string, id: string): void {
    const key = `${pkg}\0${kind}\0${id}`;
    if (this.#claimed.has(key)) typeError('it was already discovered');
    this.#claimed.add(key);
  }

  #placeDiscovered<T extends { readonly id?: string }>(
    list: Found<T>[],
    from: readonly [string, number],
    kind: 'extension' | 'diagram',
    value: T,
    skip: (pkg: string, reason: string) => void,
    beforePlace?: () => void
  ): void {
    const id = value.id!;
    const at = list.findIndex((d) => d[2].id === id);
    const owner = list[at];
    if (owner && owner[1] < from[1]) typeError(belongs(kind, id, owner[0]));
    beforePlace?.();
    if (owner) {
      skip(owner[0], belongs(kind, id, from[0]));
      list.splice(at, 1);
    }
    list.push([from[0], from[1], value]);
    list.sort((a, b) => a[1] - b[1]);
  }

  #discoverPlugin(
    from: readonly [string, number],
    r: Resolved | string,
    skip: (pkg: string, reason: string) => void
  ): Promise<unknown> | void {
    const pkg = from[0];
    if (typeof r === 'string') return this.#claim(pkg, 'extension', r);
    if ('layouts' in r) return this.#discoverLayouts(from, r.layouts, skip);
    if ('extension' in r) {
      const id = r.extension.id;
      this.#claim(pkg, 'extension', id);
      // Registered explicitly while its entry loaded: explicit wins, silently.
      if (this.#hasExplicitExt(id)) return;
      this.#placeDiscovered(this.#discoveredExtensions, from, 'extension', r.extension, skip, () =>
        this.#addFragment(r.extension.config)
      );
      return;
    }
    const entry = r.diagram;
    const id = entry.id!;
    this.#claim(pkg, 'diagram', id);
    if (this.#firstPartyNames.has(id)) typeError(`"${id}" is a first-party diagram id or type`);
    this.#placeDiscovered(this.#discovered, from, 'diagram', entry, skip);
    return this.reset(id);
  }

  #addLayoutFragments(l: LayoutLoader): void {
    this.#addFragment(l.config);
    this.#addFragment(l.extension?.config);
  }

  /**
   * One package's layouts (a seam `layout` entry or a layout manifest): each name the package
   * may take is registered lazily; its config fragment joins when at least one name does.
   * Its extension runs on renders laid out by a name it holds, unless an explicit loader of
   * that name replaces it (with its own extension or none).
   */
  #discoverLayouts(
    [pkg, seq]: readonly [string, number],
    loaders: readonly LayoutLoader[],
    skip: (pkg: string, reason: string) => void
  ): void {
    validateLayoutLoaders(loaders);
    for (const l of loaders) {
      const { name } = l;
      const key = `${pkg}\0layout\0${String(name)}`;
      const at = this.#discoveredLayouts.findIndex((d) => d.name === name);
      const owner = this.#discoveredLayouts[at];
      const reason = layoutConflict(name, this.#claimed.has(key), owner, seq);
      if (reason !== undefined) {
        skip(pkg, reason);
        continue;
      }
      this.#claimed.add(key);
      this.#addLayoutFragments(l);
      if (owner) {
        skip(owner.package, belongs('layout', name, pkg));
        this.#discoveredLayouts.splice(at, 1);
      }
      const { loader: value, extension, supports } = l;
      this.#discoveredLayouts.push({ package: pkg, seq, name, value, extension, supports });
      this.#onLayout(name, !this.#layoutLoaders.has(name));
    }
  }

  #onLayout(name: string, forget: boolean): void {
    if (isElkName(name)) this.#elkRegistered = true;
    if (forget) {
      this.#layouts.delete(name);
      this.#layoutLoading.delete(name);
    }
  }

  /**
   * Explicit layout loaders (R-LAYOUT-2); they win over discovered ones of the same name.
   * Returns whether any brought an extension.
   */
  registerLayouts(loaders: readonly LayoutLoader[]): boolean {
    let hooked = false;
    for (const l of loaders) {
      if (l.extension !== undefined) {
        checkLayoutExtension(l.extension);
        hooked = true;
      }
    }
    for (const l of loaders) this.#addLayoutFragments(l);
    for (const l of loaders) {
      // Core's line-hop chunk (D537) and the drawing parts load under these names: no loader
      // replaces them.
      if (NOT_ENGINES.has(l.name)) continue;
      this.#layoutLoaders.set(l.name, l);
      this.#onLayout(l.name, true);
    }
    return hooked;
  }

  /**
   * The registered or discovered layout `name`, an explicit loader first: its extension (D174)
   * and what it supports (D784). First-party engines have none.
   */
  layoutEntry(name: string): Pick<LayoutLoader, 'extension' | 'supports'> | undefined {
    return this.#layoutLoaders.get(name) ?? this.#discoveredLayouts.find((d) => d.name === name);
  }

  #layoutLoader(name: string): LayoutLoader['loader'] | undefined {
    return (
      this.#layoutLoaders.get(name)?.loader ??
      this.#discoveredLayouts.find((d) => d.name === name)?.value ??
      LAZY_LAYOUTS.get(name) ??
      this.#lazyParts?.[name]
    );
  }

  /**
   * The engine for a `layout` name: `ready` when loaded, `missing` when registered but not
   * loaded, `unknown` when nobody registered it, `elk` for an ELK name while no ELK engine
   * is registered at all, and `tidy-tree` for `tidy-tree` when no loader is registered (D888).
   * For the last three the diagram's own default stands in (D282, D888), else the built-in
   * engine. `need` is the engine to load first. A lazy first-party engine is `unknown` to a
   * diagram whose default it is not (D285), except `compass` and `swimlane` (D502, D535).
   */
  layout(name: string, own?: DiagramPlugin['layoutEngine']): LayoutFound {
    const found = this.#find(name, name === own?.default);
    if (found.state === 'ready' || found.state === 'missing' || !own || own.default === name)
      return found;
    const standIn = this.#find(own.default, true);
    return { ...standIn, state: found.state, standIn: own.default };
  }

  #find(name: string, declares: boolean): LayoutFound {
    const loader = this.#layoutLoader(name);
    if (isGatedLayout(name, declares, loader)) return { engine: layered, state: 'unknown' };
    const engine = this.#layouts.get(name);
    if (engine) return { engine, state: 'ready' };
    if (loader) return { engine: layered, state: 'missing', need: name };
    if (builtIn(name)) return { engine: layered, state: 'ready' };
    if (isElkName(name) && !this.#elkRegistered) return { engine: layered, state: 'elk' };
    return { engine: layered, state: OPTIONAL_LAYOUT_STATES.get(name) ?? 'unknown' };
  }

  /**
   * The part of `plugin`'s drawing that layout `name` brings (`layoutParts`, flowchart's
   * swimlane lanes, #601): its name, and the part once loaded. A render hands the part on only
   * when `name` itself laid it out (ready, no stand-in). First-party only (#651): the part is
   * mermaid's own `flowchartLanes` (never an engine, nor any other name), and only with
   * mermaid's own engine `name`, not a loader registered under it.
   */
  layoutPart(plugin: AnyPlugin, name: string): [name?: string, part?: unknown] {
    const part = this.#layoutLoaders.has(name) || plugin.layoutParts?.get(name);
    return part === 'flowchartLanes' && this.#lazyParts?.[part]
      ? [part, this.#layouts.get(part)]
      : [];
  }

  /** Core's line-hop step (D537), part of core since D672. */
  readonly hops = lineHops;

  /** Loads `name` once; an engine whose loader was replaced while it loaded is dropped. */
  loadLayout(name: string): Promise<void> {
    const loader = this.#layoutLoader(name);
    if (!loader || this.#layouts.has(name)) return Promise.resolve();
    const inflight = this.#layoutLoading.get(name);
    if (inflight?.[0] === loader) return inflight[1];
    const pending: Promise<void> = loader()
      .then((m) => {
        const engine = unwrap<LayoutEngine>(m);
        if (typeof engine !== 'function') typeError(`Layout "${name}" loaded no engine`);
        if (this.#layoutLoader(name) === loader) this.#layouts.set(name, engine);
      })
      .finally(() => {
        if (this.#layoutLoading.get(name)?.[1] === pending) this.#layoutLoading.delete(name);
      });
    this.#layoutLoading.set(name, [loader, pending]);
    return pending;
  }
}

/** The registry row of a third-party diagram (checked; `isPlugin`: given eagerly). */
export function diagramEntry(
  def: AnyPlugin | LazyDiagram,
  isPlugin: boolean,
  loadAscii?: () => Promise<AnyAsciiHook>
): Entry {
  const p = def as unknown as Record<string, unknown>;
  if (!isNonEmpty(p.id)) typeError('A diagram plugin needs a non-empty string id');
  needs(
    `Diagram "${p.id}"`,
    p,
    isPlugin ? ['detector', 'parse', 'render'] : ['detector', 'loader']
  );
  const entry: Entry & { eager?: AnyPlugin; loadAscii?: () => Promise<AnyAsciiHook> } = {
    type: def.id,
    id: def.id,
    formats: def.formats ?? ['svg'],
    detect: (_firstParty, clean, config) => def.detector(clean(), config),
    load: isPlugin
      ? () => Promise.resolve(def as AnyPlugin)
      : async (): Promise<AnyPlugin> => unwrap<AnyPlugin>(await (def as LazyDiagram).loader()),
  };
  if (isPlugin) entry.eager = def as AnyPlugin;
  if (loadAscii) entry.loadAscii = loadAscii;
  return entry;
}
