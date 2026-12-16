/**
 * Shared types and pure validation/unwrap helpers for `Registry` and its lazily loaded
 * registration module (`registry-register.ts`), avoiding any circular dependency between them.
 */
import type {
  AsciiHook,
  DiagramPlugin,
  ExtensionPlugin,
  LayoutSupport,
  LazyExtension,
} from '@mermaid-js/core';
import type { ConfigFragment } from '@mermaid-js/core/config';
import type { CellLayoutSource } from '@mermaid-js/core/internal/cell-layout';
import type { LayoutEngine } from '@mermaid-js/core/layout/runtime';
import type { FirstPartyDiagramId } from './generated/detectors.gen.ts';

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
 * `@mermaid-js/mermaid-base` and `mermaid/slim` (D925).
 */
export interface FirstPartyDiagramLoader {
  /** Its plugin kind (D920). */
  readonly kind?: 'diagram';
  readonly id: FirstPartyDiagramId;
  /** Loads the diagram module (e.g. a dynamic import of `@mermaid-js/diagram-flowchart`). */
  loader(): Promise<unknown>;
  /** Optional lazy text-output hook loader, loaded only when `format: 'ascii'` is requested. */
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
  readonly config?: ConfigFragment;
  readonly extension?: ExtensionPlugin;
  readonly supports?: readonly LayoutSupport[];
}

/** One entry of the discovered list (D166): one package the CDN queue was given. */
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
      readonly extension?: ExtensionPlugin;
      readonly supports?: readonly LayoutSupport[];
    };

/** The `PLUGIN_SKIPPED` warning: a package (or one of its names) not registered, and why. */
export interface SkippedPlugin {
  readonly code: 'PLUGIN_SKIPPED';
  readonly message: string;
  readonly package: string;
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

export interface Entry extends Detected {
  readonly formats: readonly string[];
  readonly rowFormats?: readonly string[];
  readonly detect: (
    firstParty: (test: (text: string) => boolean) => boolean,
    clean: () => string,
    config: Readonly<Record<string, unknown>> | undefined
  ) => boolean;
  readonly load?: () => Promise<AnyPlugin>;
  readonly loadAscii?: () => Promise<AnyAsciiHook>;
  readonly eager?: AnyPlugin;
}

/** A diagram, extension or layout package checked and ready to enter a source. */
export type Resolved =
  | { readonly extension: RegisteredExtension }
  | { readonly diagram: Entry }
  | { readonly layouts: readonly LayoutLoader[] };

export interface DiscoveredEntry<T> {
  readonly package: string;
  /** Its place in the order entries were handed to `registerDiscovered`. */
  readonly seq: number;
  readonly value: T;
}

export type DiscoveredLayout = DiscoveredEntry<LayoutLoader['loader']> &
  Pick<LayoutLoader, 'name' | 'extension' | 'supports'>;

/** A `layout` name's engine (`Registry.layout`). */
export interface LayoutFound {
  readonly engine: LayoutEngine;
  readonly state: 'ready' | 'missing' | 'unknown' | 'elk' | 'tidy-tree' | 'grid';
  readonly need?: string;
  readonly standIn?: string;
}

/** An in-flight discovered-plugin batch tracked by `DiscoveryQueue`. */
export interface DiscoveryBatch {
  readonly list: readonly DiscoveredPlugin[];
  readonly deadline: number;
  readonly limit: number;
}

/** Registry internals exposed only to the lazily loaded registration helpers. */
export interface RegistrationHost {
  readonly firstPartyNames: ReadonlySet<string>;
  readonly replaced: Map<string, Entry>;
  readonly discovered: DiscoveredEntry<Entry>[];
  readonly external: Entry[];
  readonly discoveredExtensions: DiscoveredEntry<RegisteredExtension>[];
  readonly explicitExtensions: RegisteredExtension[];
  readonly claimed: Set<string>;
  readonly layoutLoaders: ReadonlyMap<string, LayoutLoader>;
  readonly discoveredLayouts: DiscoveredLayout[];
  markElkRegistered(): void;
  checkFragment(fragment: unknown): void;
  addFragment(fragment: unknown): void;
  forgetLayout(name: string): void;
  reset(id: string): Promise<unknown> | undefined;
  load(id: string): Promise<AnyPlugin | undefined>;
  registerLayouts(loaders: readonly LayoutLoader[]): boolean;
  registerExtension(ext: RegisteredExtension): void;
}

/** Names the built-in engine answers to silently (DESIGN §6.1): `layered` and v12's `dagre`. */
export const FIRST_PARTY_LAYOUTS: ReadonlySet<string> = new Set(['layered', 'dagre']);

export const builtIn = (name: string): boolean => FIRST_PARTY_LAYOUTS.has(name);

/** First-party engines loaded on first use (D280, D284), each its own chunk outside core's closure. */
export const LAZY_LAYOUTS = new Map<string, LayoutLoader['loader']>([
  ['tree', () => import('@mermaid-js/core/layout/tree').then((m) => m.tree)],
  ['compass', () => import('@mermaid-js/core/layout/compass').then((m) => m.compass)],
  ['swimlane', () => import('@mermaid-js/core/layout/swimlane')],
]);

/** Whether `name` is a built-in or lazy first-party layout engine name. */
export const isFirstPartyLayout = (name: string): boolean =>
  FIRST_PARTY_LAYOUTS.has(name) || LAZY_LAYOUTS.has(name);

/** `elk` or `elk.<anything>`: a name only an ELK layout plugin lays out (D171, D173). */
export const isElkName = (name: string): boolean => name === 'elk' || name.startsWith('elk.');

const isDiagramPlugin = (m: object): boolean =>
  typeof (m as { parse?: unknown }).parse === 'function' &&
  typeof (m as { render?: unknown }).render === 'function';

/** What a loader resolved to: the plugin or engine itself, or the module that exports it. */
export const unwrap = <T>(m: T | { diagram: T } | { layout: T } | { default: T }): T =>
  typeof m === 'object' &&
  m !== null &&
  !isDiagramPlugin(m) &&
  ('diagram' in m || 'layout' in m || 'default' in m)
    ? ((m as { diagram?: T }).diagram ??
      (m as { layout?: T }).layout ??
      (m as { default: T }).default)
    : (m as T);

const HOOKS = ['postParse', 'postLayout', 'postRender', 'afterMount'] as const;

export function checkExtension(value: unknown): RegisteredExtension {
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

/** Checks a layout loader's extension (D174): hooks and config fragment only. */
export function checkLayoutExtension(value: unknown): ExtensionPlugin {
  const p = checkExtension(value);
  if ('load' in p)
    throw new TypeError(
      `A layout extension "${p.id}" must not be lazy: register it with registerPlugins`
    );
  for (const key of ['claims', 'inline', 'glyphs', 'resources'] as const)
    if (p[key] !== undefined)
      throw new TypeError(
        `A layout extension "${p.id}" must not have "${key}": register it with registerPlugins`
      );
  return p;
}
