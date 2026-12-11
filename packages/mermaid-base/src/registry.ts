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
  type LayoutManifest,
  type LayoutSupport,
  type LazyExtension,
  type PluginManifest,
} from '@mermaid-js/core';
import { checkFragment, type ConfigFragment, type ResolvedConfig } from '@mermaid-js/core/config';
import { layered, type LayoutEngine } from '@mermaid-js/core/layout';
import { lineHops } from '@mermaid-js/core/layout/hops';
import {
  detectText,
  diagramStart,
  firstPartyDetects,
  type PreprocessResult,
} from '@mermaid-js/core/preprocess';
import { THEME_VARIABLE_TABLE, type ThemeRuleTable } from '@mermaid-js/core/theme';
import { unregisteredPluginHint, why } from './errors.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- D166: the registry holds plugins of every model and layout type
export type AnyPlugin = DiagramPlugin<any, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- D76: the registry holds ascii hooks of every model and layout type
type AnyAsciiHook = AsciiHook<any, any>;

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

/** `registerExternalDiagrams` input (v12's): a diagram, given or by manifest (D920). */
export type ExternalDiagram = AnyPlugin | LazyDiagram | ManifestPlugin;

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

interface Entry extends Detected {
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
type Resolved =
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

interface Found<T> {
  readonly package: string;
  /** Its place in the order entries were handed to `registerDiscovered`. */
  readonly seq: number;
  readonly value: T;
}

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

/** Names the built-in engine answers to silently (DESIGN §6.1): `layered` and v12's `dagre`. */
const FIRST_PARTY_LAYOUTS: ReadonlySet<string> = new Set(['layered', 'dagre']);

export const builtIn = (name: string): boolean => FIRST_PARTY_LAYOUTS.has(name);

/**
 * Lazy chunks loaded under a layout name that are no engine: flowchart's lane part, the one
 * part `layoutParts` may name (`layoutPart`, first-party only, #651). Never a `layout` (`find`),
 * and no loader replaces them (`registerLayouts`; discovery refuses every `LAZY_LAYOUTS` name).
 */
const NOT_ENGINES: ReadonlySet<string> = new Set(['flowchartLanes']);

/**
 * First-party engines loaded on first use (D280, D284), each its own chunk outside core's
 * closure (R-PERF-8). A diagram reaches one only when it is its `layoutEngine.default` (D285),
 * unless a loader of the same name is registered or the engine is in `PEER_LAYOUTS`.
 */
const LAZY_LAYOUTS = new Map<string, LayoutLoader['loader']>([
  ['tree', () => import('@mermaid-js/core/layout/tree').then((m) => m.tree)],
  ['compass', () => import('@mermaid-js/core/layout/compass').then((m) => m.compass)],
  ['swimlane', () => import('@mermaid-js/core/layout/swimlane')],
]);

/**
 * Lazy first-party engines that are peers of `layered` (D327, D502, D535): any graph
 * diagram may select one with `layout`, mindmap included, so D285's gate does not apply to them.
 * Only `tree` itself keeps the gate: a diagram reaches it only when it is its
 * `layoutEngine.default`.
 */
const PEER_LAYOUTS: ReadonlySet<string> = new Set([
  'compass', // D327, D502
  'swimlane', // D535
]);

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

/** Extracts a manifest's export from a loaded module, or falls back to `fallback`. */
function moduleExport(
  module: unknown,
  manifest: { readonly export?: string },
  fallback: (m: Record<string, unknown>) => unknown
): unknown {
  if (typeof module !== 'object' || module === null || Array.isArray(module)) return module;
  const m = module as Record<string, unknown>;
  return manifest.export !== undefined ? m[manifest.export] : fallback(m);
}

/** The plugin a loaded entry module holds: `manifest.export`, the default export, or itself. */
const entryExport = (module: unknown, manifest: PluginManifest): unknown =>
  moduleExport(module, manifest, (m) =>
    typeof m.id === 'string' ? m : (m.default ?? m.diagram ?? m.extension)
  );

/** What a layout entry module holds: `manifest.export`, the default export, or itself. */
const layoutsOf = (module: unknown, manifest: LayoutManifest): unknown =>
  moduleExport(module, manifest, (m) => m.default ?? m.layouts ?? m.layout);

/** A layout manifest (D177) as loaders: each name lazily, one shared load of the entry. */
function layoutPackage(manifest: LayoutManifest, def: ManifestPlugin): LayoutLoader[] {
  const label = manifest.id ?? manifest.names[0]!;
  if (def.detector !== undefined)
    throw new TypeError(`Layout package "${label}" must not have a detector`);
  if (manifest.config !== undefined && def.config === undefined)
    throw new TypeError(`Layout package "${label}" needs its config fragment`);
  let pending: Promise<unknown> | undefined;
  const entry = (): Promise<unknown> => {
    if (!pending) {
      pending = def.load().then((m) => layoutsOf(m, manifest));
      pending.catch(() => (pending = undefined));
    }
    return pending;
  };
  if (def.extension !== undefined && manifest.config === undefined)
    throw new TypeError(`Layout package "${label}" has an extension but no "config" module`);
  return manifest.names.map((name) => ({
    name,
    ...(def.config !== undefined ? { config: def.config } : {}),
    ...(def.extension !== undefined ? { extension: def.extension } : {}),
    supports: manifest.supports,
    loader: async () => {
      const found = await entry();
      if (typeof found === 'function') return found as LayoutEngine;
      const l = Array.isArray(found)
        ? (found as unknown[]).find((x) => (x as LayoutLoader | null)?.name === name)
        : undefined;
      if (typeof (l as LayoutLoader | undefined)?.loader !== 'function')
        throw new TypeError(`Layout entry of "${label}" has no layout "${name}"`);
      return (l as LayoutLoader).loader();
    },
  }));
}

type Kind = 'plugin' | 'lazy' | 'manifest' | 'extension' | 'layout';

/**
 * Members only a diagram has: an untagged plugin with any of them is checked as a diagram. A
 * `loader` makes a lazy diagram or a layout, which `kindOf` tells apart first.
 */
const DIAGRAM_MEMBERS = ['detector', 'parse', 'render', 'layoutKind'] as const;

/**
 * A plugin's kind (D920): its `kind` tag, else its members. An untagged plugin with any diagram
 * member is a diagram, so `checkDiagram` names what it lacks instead of it passing as an
 * extension that never runs.
 */
function kindOf(def: MermaidPlugin): Kind {
  if ('manifest' in def) return 'manifest';
  const tag = (def as { kind?: unknown }).kind;
  if (tag !== undefined) return taggedKind(def, tag);
  if ('loader' in def) return 'name' in def && !('id' in def) ? 'layout' : 'lazy';
  return DIAGRAM_MEMBERS.some((m) => m in def) ? 'plugin' : 'extension';
}

function taggedKind(def: MermaidPlugin, tag: unknown): Kind {
  if (tag === 'extension' || tag === 'layout') return tag;
  if (tag === 'diagram') return 'loader' in def ? 'lazy' : 'plugin';
  throw new TypeError(`Unknown plugin kind ${JSON.stringify(tag)}`);
}

/**
 * `registerExternalDiagrams` (D920): throws for a plugin that is not a diagram, naming it by its
 * id or name, before any registers.
 */
function refuseNonDiagrams(defs: readonly MermaidPlugin[]): void {
  for (const def of defs) {
    const kind = kindOf(def);
    const m = kind === 'manifest' ? readManifest((def as ManifestPlugin).manifest) : undefined;
    if (m ? m.plugin === 'diagram' : kind !== 'extension' && kind !== 'layout') continue;
    const d = (m ?? def) as { id?: string; name?: string; names?: readonly string[] };
    throw new TypeError(
      `"${d.id ?? d.name ?? d.names?.[0] ?? m?.plugin ?? kind}" is not a diagram: register it with registerPlugins`
    );
  }
}

/** Throws unless each of `members` is a function of `p`, which `what` names. */
function needs(what: string, p: object, members: readonly string[]): void {
  for (const m of members)
    if (typeof (p as Record<string, unknown>)[m] !== 'function')
      throw new TypeError(`${what}: ${m} must be a function`);
}

function checkDiagram(def: AnyPlugin | LazyDiagram, eager: boolean): void {
  const p = def as unknown as Record<string, unknown>;
  if (typeof p.id !== 'string' || p.id === '')
    throw new TypeError('A diagram plugin needs a non-empty string id');
  needs(`Diagram "${p.id}"`, p, eager ? ['detector', 'parse', 'render'] : ['detector', 'loader']);
}

/** A loaded diagram plugin: it has `parse` and `render`, and it may have a `layout` method. */
const isDiagramPlugin = (m: object): boolean =>
  typeof (m as { parse?: unknown }).parse === 'function' &&
  typeof (m as { render?: unknown }).render === 'function';

/** What a loader resolved to: the plugin or engine itself, or the module that exports it. */
const unwrap = <T>(m: T | { diagram: T } | { layout: T } | { default: T }): T =>
  typeof m === 'object' &&
  m !== null &&
  !isDiagramPlugin(m) &&
  ('diagram' in m || 'layout' in m || 'default' in m)
    ? ((m as { diagram?: T }).diagram ??
      (m as { layout?: T }).layout ??
      (m as { default: T }).default)
    : (m as T);

/** Theme variables core defines: a fragment's own must not reuse them. */
const THEME_NAMES: ReadonlySet<string> = new Set(Object.keys(THEME_VARIABLE_TABLE));

const HOOKS = ['postParse', 'postLayout', 'postRender', 'afterMount'] as const;

function checkExtension(value: unknown): RegisteredExtension {
  const p = value as Record<string, unknown>;
  if (typeof value !== 'object' || value === null || typeof p.id !== 'string' || p.id === '')
    throw new TypeError('An extension plugin needs a non-empty string id');
  for (const h of HOOKS)
    if (p[h] !== undefined && typeof p[h] !== 'function')
      throw new TypeError(`Extension "${p.id}": ${h} must be a function`);
  if ('detector' in p) throw new TypeError(`Extension "${p.id}" must not have a detector`);
  if ('load' in p || 'needs' in p) {
    if (typeof p.load !== 'function')
      throw new TypeError(`Extension "${p.id}": load must be a function`);
    if (typeof p.needs !== 'function')
      throw new TypeError(`Extension "${p.id}": needs must be a function`);
  }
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
  if ('load' in p)
    throw new TypeError(
      `A layout extension "${p.id}" must not be lazy: register it with registerExternalDiagrams`
    );
  for (const key of ['claims', 'inline', 'glyphs', 'resources'] as const)
    if (p[key] !== undefined)
      throw new TypeError(
        `A layout extension "${p.id}" must not have "${key}": register it with registerPlugins`
      );
  return p;
}

/** The order entries were handed over in, whichever finished registering first. */
const bySeq = (a: { readonly seq: number }, b: { readonly seq: number }): number => a.seq - b.seq;

export class Registry {
  /** First-party rows, in v12 order (ADR-6). */
  private readonly entries: Entry[] = [];
  /** Every first-party id and v12 type, for the collision rules (D166). */
  private readonly firstPartyNames = new Set<string>();
  /** Explicit `{ replace: true }` registrations, by the first-party id they take over. */
  private readonly replaced = new Map<string, Entry>();
  /** Discovered diagrams, in the order handed over; the first one with an id wins it. */
  private discovered: Found<Entry>[] = [];
  /** Explicit diagrams, in call order. */
  private readonly external: Entry[] = [];
  /** Detection order, rebuilt after each registration. */
  private order: Entry[] | undefined;
  /** Discovered extensions, in the order handed over. */
  private discoveredExtensions: Found<RegisteredExtension>[] = [];
  /** Every discovered (package, kind, id or name) seen so far, registered or not. */
  private readonly claimed = new Set<string>();
  /** How many discovered entries were handed over so far: the next one's `seq`. */
  private handed = 0;
  /** Explicit extensions, in call order (a repeated id keeps its place). */
  private readonly explicitExtensions: RegisteredExtension[] = [];
  private readonly plugins = new Map<string, AnyPlugin>();
  private readonly loading = new Map<string, Promise<AnyPlugin>>();
  private readonly asciiHooks = new Map<string, AnyAsciiHook>();
  /** Explicitly registered layouts by name, with their extension (D174) and supports (D784). */
  private readonly layoutLoaders = new Map<string, LayoutLoader>();
  /** Whether any ELK name (`elk`, `elk.*`) has a registered or discovered loader. */
  private elkRegistered = false;
  private discoveredLayouts: (Found<LayoutLoader['loader']> &
    Pick<LayoutLoader, 'name' | 'extension' | 'supports'>)[] = [];
  private readonly layouts = new Map<string, LayoutEngine>([['layered', layered]]);
  private readonly layoutLoading = new Map<
    string,
    { readonly loader: LayoutLoader['loader']; readonly pending: Promise<void> }
  >();
  /** First-party drawing parts injected by `mermaid` (e.g. `flowchartLanes`, #651). */
  private readonly lazyParts: Readonly<Record<string, LayoutLoader['loader']>> | undefined;
  private readonly fragmentsById = new Map<string, ConfigFragment>();
  private fragmentList: readonly ConfigFragment[] = [];
  private rules: ThemeRuleTable | undefined;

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
    this.lazyParts = layoutParts;
    for (const e of names) {
      this.firstPartyNames.add(e.type);
      if (e.id !== undefined) this.firstPartyNames.add(e.id);
    }
    for (const e of firstParty) {
      // The row's own fields (type, id, section, layout, loaders) come along.
      this.entries.push({
        ...e,
        id: e.id,
        formats: e.formats ?? [],
        rowFormats: e.formats,
        detect: (detects) => detects((text) => e.pattern.test(text)),
      });
    }
  }

  /**
   * The config fragments of the registered plugins (D153), in registration order. The array
   * is replaced, never changed, when a fragment is added: compare it by identity.
   */
  fragments(): readonly ConfigFragment[] {
    return this.fragmentList;
  }

  /** Checks and adds a plugin's fragment; one per id, a later one replaces it. */
  private addFragment(fragment: unknown): void {
    const f = checkFragment(fragment, THEME_NAMES);
    if (this.fragmentsById.get(f.id) === f) return;
    this.fragmentsById.delete(f.id);
    this.fragmentsById.set(f.id, f);
    this.fragmentList = Object.freeze([...this.fragmentsById.values()]);
    const rules: Record<string, string> = {};
    for (const x of this.fragmentList) Object.assign(rules, x.themeVariables);
    this.rules = Object.keys(rules).length > 0 ? Object.freeze(rules) : undefined;
  }

  /** The fragments' theme variables with their defaults, for `createTheme`; undefined if none. */
  themeRules(): ThemeRuleTable | undefined {
    return this.rules;
  }

  /** The `{ replace: true }` plugin that took over a first-party row (by its id or its type). */
  private replacementOf(row: Entry): Entry | undefined {
    return (
      (row.id === undefined ? undefined : this.replaced.get(row.id)) ?? this.replaced.get(row.type)
    );
  }

  /** The discovered entry `match` finds, unless an explicit one has its id. */
  private discoveredFor(match: (e: Entry) => boolean): Entry | undefined {
    const hit = this.discovered.find((d) => match(d.value))?.value;
    return hit && !this.external.some((e) => e.id === hit.id) ? hit : undefined;
  }

  /** First-party (replacements in their slot), then discovered as handed over, then explicit. */
  private detectionOrder(): Entry[] {
    if (this.order) return this.order;
    const out: Entry[] = [];
    const seen = new Set<Entry>();
    for (const e of this.entries) {
      const r = this.replacementOf(e);
      if (!r) out.push(e);
      else if (!seen.has(r)) out.push(r);
      if (r) seen.add(r);
    }
    const explicit = new Set(this.external.map((e) => e.id));
    for (const { value } of this.discovered) if (!explicit.has(value.id)) out.push(value);
    out.push(...this.external);
    return (this.order = out);
  }

  /** The v12 type of every registered entry, in detection order. */
  types(): string[] {
    return this.detectionOrder().map((e) => e.type);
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
    for (const e of this.detectionOrder()) {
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
    return this.plugins.get(id);
  }

  private entryFor(typeOrId: string): Entry | undefined {
    const match = (e: Entry): boolean => e.type === typeOrId || e.id === typeOrId;
    const explicit = this.external.find(match);
    if (explicit) return explicit;
    // A type finds its own row before a row whose plugin id it is (`c4` after `c4beta`).
    const first = this.entries.find((e) => e.type === typeOrId) ?? this.entries.find(match);
    if (first) return this.replacementOf(first) ?? first;
    return this.replaced.get(typeOrId) ?? this.discoveredFor(match);
  }

  /** Loads the plugin `id` (a plugin id or v12 type); undefined if it has no package. */
  async load(typeOrId: string): Promise<AnyPlugin | undefined> {
    const entry = this.entryFor(typeOrId);
    const id = entry?.id;
    if (!entry || id === undefined || !entry.load) return undefined;
    const have = this.plugins.get(id);
    if (have) return have;
    let pending = this.loading.get(id);
    if (!pending) {
      const owner = this.entryFor(id);
      pending = entry.load().then((p) => {
        // A registration while this loaded may have replaced the entry.
        if (this.entryFor(id) === owner) this.plugins.set(id, p);
        return p;
      });
      this.loading.set(id, pending);
      pending.catch(() => this.loading.delete(id));
    }
    return pending;
  }

  /** `typeOrId`'s entry, unless its row draws no text (a type without its plugin's ascii). */
  private textEntryFor(typeOrId: string): Entry | undefined {
    const entry = this.entryFor(typeOrId);
    return entry?.rowFormats?.includes('ascii') === false ? undefined : entry;
  }

  /**
   * Loads the text-output hook of `typeOrId` (D76, only for `format: 'ascii'`): the plugin's
   * own `ascii` method, else its lazily loaded `ascii` entry. Undefined when it has neither.
   */
  async loadAscii(typeOrId: string): Promise<AnyAsciiHook | undefined> {
    const entry = this.textEntryFor(typeOrId);
    const id = entry?.id;
    if (!entry || id === undefined) return undefined;
    const have = this.ascii(id);
    if (have) return have;
    if (!(await this.load(id))) return this.ascii(id);
    // The plugin may carry its own ascii hook.
    const registered = this.ascii(id);
    if (registered) return registered;
    if (!entry.loadAscii) return undefined;
    const hook = await entry.loadAscii();
    if (typeof hook !== 'function')
      throw new TypeError(`The ascii entry of "${id}" has no ascii function`);
    this.asciiHooks.set(id, hook);
    return hook;
  }

  /** The loaded text-output hook of plugin `id`, if any. */
  ascii(id: string): AnyAsciiHook | undefined {
    const plugin = this.plugins.get(id);
    if (typeof plugin?.ascii === 'function')
      return (model, layout, ctx) => plugin.ascii!(model, layout, ctx);
    return this.asciiHooks.get(id);
  }

  formats(typeOrId: string): readonly string[] {
    const entry = this.entryFor(typeOrId);
    if (!entry?.id) return [];
    const all = this.plugins.get(entry.id)?.formats ?? entry.formats;
    const row = entry.rowFormats;
    return row ? all.filter((f) => row.includes(f)) : all;
  }

  /** Forgets what was loaded for `id`; an eager entry is ready again at once. */
  private reset(id: string): void {
    this.order = undefined;
    this.plugins.delete(id);
    this.loading.delete(id);
    this.asciiHooks.delete(id);
    const now = this.entryFor(id);
    if (now?.eager) this.plugins.set(id, now.eager);
  }

  /** Checks one `registerPlugins` input; loads an extension's entry (its activation). */
  private async resolve(def: MermaidPlugin): Promise<Resolved> {
    const kind = kindOf(def);
    if (kind === 'extension') return { extension: checkExtension(def) };
    if (kind === 'layout') {
      needs(`Layout "${(def as LayoutLoader).name}"`, def, ['loader']);
      return { layouts: [def as LayoutLoader] };
    }
    if (kind !== 'manifest') {
      const isPlugin = kind === 'plugin';
      return { diagram: diagramEntry(def as AnyPlugin | LazyDiagram, isPlugin) };
    }
    const manifestDef = def as ManifestPlugin;
    const { manifest: raw, detector, loadAscii } = manifestDef;
    const manifest = readManifest(raw);
    if (manifest.plugin === 'layout') return { layouts: layoutPackage(manifest, manifestDef) };
    if (manifest.plugin === 'extension') {
      if (detector !== undefined)
        throw new TypeError(`Extension "${manifest.id}" must not have a detector`);
      const loaded = checkExtension(
        entryExport(await manifestDef.load(), manifest) as ExtensionPlugin
      );
      if (loaded.id !== manifest.id)
        throw new TypeError(
          `Extension entry has id "${loaded.id}", its manifest says "${manifest.id}"`
        );
      return { extension: loaded };
    }
    if (typeof detector !== 'function')
      throw new TypeError(`Diagram "${manifest.id}" needs its detector function`);
    if (manifest.ascii !== undefined && typeof loadAscii !== 'function')
      throw new TypeError(`Diagram "${manifest.id}" needs loadAscii for its ascii entry`);
    return {
      diagram: diagramEntry(
        {
          id: manifest.id,
          detector,
          formats: manifest.formats,
          loader: async () => {
            const plugin = entryExport(await manifestDef.load(), manifest) as AnyPlugin | undefined;
            if (plugin?.id !== manifest.id)
              throw new TypeError(
                `Diagram entry has id "${String(plugin?.id)}", its manifest says "${manifest.id}"`
              );
            return plugin;
          },
        },
        false,
        manifest.ascii === undefined || !loadAscii
          ? undefined
          : async () => {
              const m = (await loadAscii()) as { ascii?: AnyAsciiHook } | AnyAsciiHook | undefined;
              return (typeof m === 'function' ? m : m?.ascii) as AnyAsciiHook;
            }
      ),
    };
  }

  /** Synchronously registers one eager or lazy extension (and its config fragment) in explicit order. */
  registerExtension(ext: RegisteredExtension): void {
    const checked = checkExtension(ext);
    if (checked.config !== undefined) this.addFragment(checked.config);
    const at = this.explicitExtensions.findIndex((e) => e.id === checked.id);
    if (at >= 0) this.explicitExtensions[at] = checked;
    else this.explicitExtensions.push(checked);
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
      const r = await this.resolve(def);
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
      if (this.firstPartyNames.has(id)) {
        if (!replace)
          throw new TypeError(
            `"${id}" is a first-party diagram id or type; pass { replace: true } to replace it`
          );
        this.replaced.set(id, entry);
      } else {
        const at = this.external.findIndex((e) => e.id === id);
        if (at >= 0) this.external[at] = entry;
        else this.external.push(entry);
      }
      this.reset(id);
      if (!entry.eager && !lazyLoad) await this.load(id);
    }
  }

  /** Extension hook order: discovered as handed over, then explicit in call order. */
  extensions(): RegisteredExtension[] {
    const explicit = new Set(this.explicitExtensions.map((e) => e.id));
    return [
      ...this.discoveredExtensions.filter((d) => !explicit.has(d.value.id)).map((d) => d.value),
      ...this.explicitExtensions,
    ];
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
      void warnings.push({
        code: 'PLUGIN_SKIPPED',
        message: `Plugin package "${pkg}" was skipped: ${reason}`,
        package: pkg,
      });
    // One package may give several entries; each (package, kind, id or name) counts once, also
    // across batches still registering at the same time (the CDN queue's pushes).
    const known = this.claimed;
    const claim = (key: string): void => {
      if (known.has(key)) throw new TypeError('it was already discovered');
      known.add(key);
    };
    // Taken before the first await, so the order is the one of the calls.
    const first = this.handed;
    this.handed += list.length;
    // Every entry resolves at once (extension entries load now), so slow entries share one
    // wait instead of adding up; they are then applied in list order.
    const resolved = list.map((item) => {
      const { package: name, kind } = item as { package?: unknown; kind?: unknown };
      if (kind !== 'plugin' || typeof name !== 'string' || name === '') return undefined;
      const p = this.resolveDiscovered((item as { plugin: MermaidPlugin }).plugin);
      p.catch(() => undefined);
      return p;
    });
    for (const [i, item] of list.entries()) {
      const { package: name, kind } = item as { package?: unknown; kind?: unknown };
      const pkg = typeof name === 'string' ? name : '';
      const from = { package: pkg, seq: first + i };
      try {
        if (pkg === '') throw new TypeError('it has no package name');
        if (kind !== 'layout' && kind !== 'plugin')
          throw new TypeError(`unknown kind ${JSON.stringify(kind)}`);
        if (item.kind === 'layout') {
          if (typeof item.loader !== 'function')
            throw new TypeError('its layout loader is missing');
          if (!Array.isArray(item.names as unknown) || item.names.length === 0)
            throw new TypeError('it names no layouts');
          const loaders = item.names.map((n) => ({ ...item, name: n }));
          this.discoverLayouts(from, loaders, known, skip);
        } else this.discoverPlugin(from, (await resolved[i])!, claim, skip, known);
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
  private async resolveDiscovered(def: MermaidPlugin): Promise<Resolved | { explicit: string }> {
    const id = extensionIdOf(def);
    if (id !== undefined && this.explicitExtensions.some((e) => e.id === id))
      return { explicit: id };
    return this.resolve(def);
  }

  private placeDiscovered<T extends { readonly id?: string }>(
    list: Found<T>[],
    from: Omit<Found<unknown>, 'value'>,
    kind: 'extension' | 'diagram',
    value: T,
    skip: (pkg: string, reason: string) => void,
    beforePlace?: () => void
  ): Found<T>[] {
    const id = value.id!;
    const owner = list.find((d) => d.value.id === id);
    if (owner && owner.seq < from.seq)
      throw new TypeError(`${kind} "${id}" belongs to "${owner.package}"`);
    beforePlace?.();
    if (owner) skip(owner.package, `${kind} "${id}" belongs to "${from.package}"`);
    return [...list.filter((d) => d !== owner), { ...from, value }].sort(bySeq);
  }

  private discoverPlugin(
    from: Omit<Found<unknown>, 'value'>,
    r: Resolved | { explicit: string },
    claim: (key: string) => void,
    skip: (pkg: string, reason: string) => void,
    known: Set<string>
  ): void {
    const pkg = from.package;
    if ('explicit' in r) return void claim(`${pkg}\0extension\0${r.explicit}`);
    if ('layouts' in r) {
      this.discoverLayouts(from, r.layouts, known, skip);
      return;
    }
    if ('extension' in r) {
      const id = r.extension.id;
      claim(`${pkg}\0extension\0${id}`);
      // Registered explicitly while its entry loaded: explicit wins, silently.
      if (this.explicitExtensions.some((e) => e.id === id)) return;
      this.discoveredExtensions = this.placeDiscovered(
        this.discoveredExtensions,
        from,
        'extension',
        r.extension,
        skip,
        () => r.extension.config !== undefined && this.addFragment(r.extension.config)
      );
      return;
    }
    const entry = r.diagram;
    const id = entry.id!;
    claim(`${pkg}\0diagram\0${id}`);
    if (this.firstPartyNames.has(id))
      throw new TypeError(`"${id}" is a first-party diagram id or type`);
    this.discovered = this.placeDiscovered(this.discovered, from, 'diagram', entry, skip);
    this.reset(id);
  }

  /**
   * One package's layouts (a seam `layout` entry or a layout manifest): each name the package
   * may take is registered lazily; its config fragment joins when at least one name does.
   * Its extension runs on renders laid out by a name it holds, unless an explicit loader of
   * that name replaces it (with its own extension or none).
   */
  private discoverLayouts(
    from: Omit<Found<unknown>, 'value'>,
    loaders: readonly LayoutLoader[],
    known: Set<string>,
    skip: (pkg: string, reason: string) => void
  ): void {
    const pkg = from.package;
    const own = loaders.flatMap((l) => [l.config, l.extension?.config]);
    for (const f of new Set(own)) if (f !== undefined) checkFragment(f, THEME_NAMES);
    for (const l of loaders) if (l.extension !== undefined) checkLayoutExtension(l.extension);
    for (const { name, loader, config, extension, supports } of loaders) {
      const key = `${pkg}\0layout\0${String(name)}`;
      let reason: string | undefined;
      const owner = this.discoveredLayouts.find((d) => d.name === name);
      if (typeof (name as unknown) !== 'string' || name === '') reason = 'a layout name is empty';
      else if (known.has(key)) reason = `layout "${name}" was already discovered`;
      else if (FIRST_PARTY_LAYOUTS.has(name) || LAZY_LAYOUTS.has(name))
        reason = `"${name}" is a first-party layout`;
      else if (owner && owner.seq < from.seq)
        reason = `layout "${name}" belongs to "${owner.package}"`;
      if (reason !== undefined) {
        skip(pkg, reason);
        continue;
      }
      known.add(key);
      if (config !== undefined) this.addFragment(config);
      if (extension?.config !== undefined) this.addFragment(extension.config);
      if (owner) skip(owner.package, `layout "${name}" belongs to "${pkg}"`);
      this.discoveredLayouts = [
        ...this.discoveredLayouts.filter((d) => d !== owner),
        { ...from, name, value: loader, extension, supports },
      ];
      if (isElkName(name)) this.elkRegistered = true;
      if (!this.layoutLoaders.has(name)) this.forgetLayout(name);
    }
  }

  private forgetLayout(name: string): void {
    this.layouts.delete(name);
    this.layoutLoading.delete(name);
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
    for (const l of loaders) {
      if (l.config !== undefined) this.addFragment(l.config);
      if (l.extension?.config !== undefined) this.addFragment(l.extension.config);
    }
    for (const l of loaders) {
      // Core's line-hop chunk (D537) and the drawing parts load under these names: no loader
      // replaces them.
      if (NOT_ENGINES.has(l.name)) continue;
      this.layoutLoaders.set(l.name, l);
      if (isElkName(l.name)) this.elkRegistered = true;
      this.forgetLayout(l.name);
    }
    return hooked;
  }

  /**
   * The registered or discovered layout `name`, an explicit loader first: its extension (D174)
   * and what it supports (D784). First-party engines have none.
   */
  layoutEntry(name: string): Pick<LayoutLoader, 'extension' | 'supports'> | undefined {
    return this.layoutLoaders.get(name) ?? this.discoveredLayouts.find((d) => d.name === name);
  }

  private layoutLoader(name: string): LayoutLoader['loader'] | undefined {
    return (
      this.layoutLoaders.get(name)?.loader ??
      this.discoveredLayouts.find((d) => d.name === name)?.value ??
      LAZY_LAYOUTS.get(name) ??
      this.lazyParts?.[name]
    );
  }

  /**
   * The engine for a `layout` name: `ready` when loaded, `missing` when registered but not
   * loaded, `unknown` when nobody registered it, `elk` for an ELK name while no ELK engine
   * is registered at all, and `tidy-tree` for `tidy-tree` when no loader is registered (D888).
   * For the last three the diagram's own default stands in (D282, D888), else the built-in
   * engine. `need` is the engine to load first. A lazy first-party engine is `unknown` to a
   * diagram whose default it is not (D285), except those in `PEER_LAYOUTS` (D502).
   */
  layout(name: string, own?: DiagramPlugin['layoutEngine']): LayoutFound {
    const found = this.find(name, name === own?.default);
    if (found.state === 'ready' || found.state === 'missing' || !own || own.default === name)
      return found;
    const standIn = this.find(own.default, true);
    return { ...standIn, state: found.state, standIn: own.default };
  }

  private find(name: string, declares: boolean): LayoutFound {
    const loader = this.layoutLoader(name);
    // A lazy first-party engine that nobody replaced: only for a diagram that names it (D285),
    // unless it is a peer of `layered` (D502, D535). A chunk that is no engine: never.
    if (
      NOT_ENGINES.has(name) ||
      (!declares &&
        !PEER_LAYOUTS.has(name) &&
        loader !== undefined &&
        loader === LAZY_LAYOUTS.get(name))
    )
      return { engine: layered, state: 'unknown' };
    const engine = this.layouts.get(name);
    if (engine) return { engine, state: 'ready' };
    if (loader) return { engine: layered, state: 'missing', need: name };
    if (builtIn(name)) return { engine: layered, state: 'ready' };
    if (isElkName(name) && !this.elkRegistered) return { engine: layered, state: 'elk' };
    if (name === 'tidy-tree') return { engine: layered, state: 'tidy-tree' };
    if (name === 'grid') return { engine: layered, state: 'grid' };
    return { engine: layered, state: 'unknown' };
  }

  /**
   * The part of `plugin`'s drawing that layout `name` brings (`layoutParts`, flowchart's
   * swimlane lanes, #601): its name, and the part once loaded. A render hands the part on only
   * when `name` itself laid it out (ready, no stand-in). First-party only (#651): the part is
   * mermaid's own `flowchartLanes` (never an engine, nor any other name), and only with
   * mermaid's own engine `name`, not a loader registered under it.
   */
  layoutPart(plugin: AnyPlugin, name: string): [name?: string, part?: unknown] {
    const part = this.layoutLoaders.has(name) || plugin.layoutParts?.get(name);
    return part === 'flowchartLanes' && this.lazyParts?.[part]
      ? [part, this.layouts.get(part)]
      : [];
  }

  /** Core's line-hop step (D537), part of core since D672. */
  readonly hops = lineHops;

  /** Loads `name` once; an engine whose loader was replaced while it loaded is dropped. */
  loadLayout(name: string): Promise<void> {
    const loader = this.layoutLoader(name);
    if (!loader || this.layouts.has(name)) return Promise.resolve();
    const inflight = this.layoutLoading.get(name);
    if (inflight?.loader === loader) return inflight.pending;
    const pending: Promise<void> = loader()
      .then((m) => {
        const engine = unwrap<LayoutEngine>(m);
        if (typeof engine !== 'function') throw new TypeError(`Layout "${name}" loaded no engine`);
        if (this.layoutLoader(name) === loader) this.layouts.set(name, engine);
      })
      .finally(() => {
        if (this.layoutLoading.get(name)?.pending === pending) this.layoutLoading.delete(name);
      });
    this.layoutLoading.set(name, { loader, pending });
    return pending;
  }
}

/** The registry row of a third-party diagram (checked; `isPlugin`: given eagerly). */
function diagramEntry(
  def: AnyPlugin | LazyDiagram,
  isPlugin: boolean,
  loadAscii?: () => Promise<AnyAsciiHook>
): Entry {
  checkDiagram(def, isPlugin);
  const load = isPlugin
    ? () => Promise.resolve(def as AnyPlugin)
    : async (): Promise<AnyPlugin> => unwrap<AnyPlugin>(await (def as LazyDiagram).loader());
  return {
    type: def.id,
    id: def.id,
    formats: def.formats ?? ['svg'],
    detect: (_firstParty, clean, config) => def.detector(clean(), config),
    load,
    ...(isPlugin ? { eager: def as AnyPlugin } : {}),
    ...(loadAscii ? { loadAscii } : {}),
  };
}
