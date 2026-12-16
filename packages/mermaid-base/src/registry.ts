/**
 * The diagram and layout registry (DESIGN §12, R-PLUG-6, R-LAYOUT-2). One instance per
 * `mermaid` API object; nothing here is module-level state.
 */
import { MermaidError, type DiagramPlugin } from '@mermaid-js/core';
import { checkFragment, type ConfigFragment, type ResolvedConfig } from '@mermaid-js/core/config';
import { cellLayout } from '@mermaid-js/core/internal/cell-layout';
import { layeredPx as layered, type LayoutEngine } from '@mermaid-js/core/layout/runtime';
import { lineHops } from '@mermaid-js/core/layout/hops';
import {
  detectText,
  diagramStart,
  firstPartyDetects,
  type PreprocessResult,
} from '@mermaid-js/core/preprocess';
import { THEME_VARIABLE_TABLE, type ThemeRuleTable } from '@mermaid-js/core/theme';
import { unregisteredPluginHint } from './errors.ts';
import {
  builtIn,
  checkExtension,
  checkLayoutExtension,
  FIRST_PARTY_LAYOUTS,
  isElkName,
  unwrap,
  type AnyAsciiHook,
  type AnyPlugin,
  type Detected,
  type DiscoveredEntry,
  type DiscoveredLayout,
  type DiscoveredPlugin,
  type Entry,
  type FirstPartyEntry,
  type LayoutFound,
  type LayoutLoader,
  type MermaidPlugin,
  type RegisteredExtension,
  type RegistrationHost,
  type SkippedPlugin,
} from './registry-types.ts';

export { builtIn, isElkName } from './registry-types.ts';
export type {
  AnyAsciiHook,
  AnyPlugin,
  Detected,
  DiscoveredPlugin,
  Entry,
  ExternalDiagram,
  FirstPartyDiagramLoader,
  FirstPartyEntry,
  LayoutFound,
  LayoutLoader,
  LazyDiagram,
  ManifestPlugin,
  MermaidPlugin,
  RegisteredExtension,
  SkippedPlugin,
} from './registry-types.ts';

/** First-party engines loaded on first use (D280, D284), each its own chunk outside core's closure. */
const LAZY_LAYOUTS = new Map<string, LayoutLoader['loader']>([
  ['tree', () => import('@mermaid-js/core/layout/tree').then((m) => m.tree)],
  ['compass', () => import('@mermaid-js/core/layout/compass').then((m) => m.compass)],
  ['swimlane', () => import('@mermaid-js/core/layout/swimlane')],
]);

/**
 * Lazy chunks loaded under a layout name that are no engine: flowchart's lane part, the one
 * part `layoutParts` may name (`layoutPart`, first-party only, #651). Never a `layout` (`find`),
 * and no loader replaces them (`registerLayouts`; discovery refuses every `LAZY_LAYOUTS` name).
 */
const NOT_ENGINES: ReadonlySet<string> = new Set(['flowchartLanes']);

/**
 * Lazy first-party engines that are peers of `layered` (D327, D502, D535): any graph
 * diagram may select one with `layout`, mindmap included, so D285's gate does not apply to them.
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

/** Theme variables core defines: a fragment's own must not reuse them. */
const THEME_NAMES: ReadonlySet<string> = new Set(Object.keys(THEME_VARIABLE_TABLE));

export class Registry {
  /** @internal First-party rows, in v12 order (ADR-6); `slim.ts` fills unloaded slots (D925). */
  readonly entries: Entry[] = [];
  /** Every first-party id and v12 type, for the collision rules (D166). */
  readonly #firstPartyNames = new Set<string>();
  /** @internal Explicit `{ replace: true }` registrations, by the first-party id they take over; `slim.ts` checks it (D925). */
  readonly replaced = new Map<string, Entry>();
  /** Discovered diagrams, in the order handed over; the first one with an id wins it. */
  readonly #discovered: DiscoveredEntry<Entry>[] = [];
  /** Explicit diagrams, in call order. */
  readonly #external: Entry[] = [];
  /** @internal Detection order, rebuilt after each registration; `slim.ts` clears it after linking replaced slots (D925). */
  order: Entry[] | undefined;
  /** Discovered extensions, in the order handed over. */
  readonly #discoveredExtensions: DiscoveredEntry<RegisteredExtension>[] = [];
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
  readonly #discoveredLayouts: DiscoveredLayout[] = [];
  #regHost: RegistrationHost | undefined;
  readonly #layouts = new Map<string, LayoutEngine>([['layered', layered]]);
  readonly #layoutLoading = new Map<
    string,
    { readonly loader: LayoutLoader['loader']; readonly pending: Promise<void> }
  >();
  /** First-party drawing parts injected by `mermaid` (e.g. `flowchartLanes`, #651). */
  readonly #lazyParts: Readonly<Record<string, LayoutLoader['loader']>> | undefined;
  readonly #fragmentsById = new Map<string, ConfigFragment>();
  #fragmentList: readonly ConfigFragment[] = [];
  #rules: ThemeRuleTable | undefined;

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
    for (const e of firstParty) {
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
    return this.#fragmentList;
  }

  /** Checks and adds a plugin's fragment; one per id, a later one replaces it. */
  #addFragment(fragment: unknown): void {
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

  /** The discovered entry `match` finds, unless an explicit one has its id. */
  #discoveredFor(match: (e: Entry) => boolean): Entry | undefined {
    const hit = this.#discovered.find((d) => match(d.value))?.value;
    return hit && !this.#external.some((e) => e.id === hit.id) ? hit : undefined;
  }

  /** First-party (replacements in their slot), then discovered as handed over, then explicit. */
  #detectionOrder(): Entry[] {
    if (this.order) return this.order;
    const out: Entry[] = [];
    const seen = new Set<Entry>();
    for (const e of this.entries) {
      const r = this.#replacementOf(e);
      if (!r) out.push(e);
      else if (!seen.has(r)) out.push(r);
      if (r) seen.add(r);
    }
    const explicit = new Set(this.#external.map((e) => e.id));
    for (const { value } of this.#discovered) if (!explicit.has(value.id)) out.push(value);
    out.push(...this.#external);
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
    if (/^\s*error\s*$/i.test(body)) return { type: 'error', id: undefined };
    let clean: string | undefined;
    const cleaned = () => (clean ??= detectText(src, start, pre));
    const detects = firstPartyDetects(src, start, pre);
    for (const e of this.#detectionOrder()) {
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
    return this.replaced.get(typeOrId) ?? this.#discoveredFor(match);
  }

  /** Loads the plugin `id` (a plugin id or v12 type); undefined if it has no package. */
  async load(typeOrId: string): Promise<AnyPlugin | undefined> {
    const entry = this.#entryFor(typeOrId);
    const id = entry?.id;
    if (!entry || id === undefined || !entry.load) return undefined;
    const have = this.#plugins.get(id);
    if (have) return have;
    let pending = this.#loading.get(id);
    if (!pending) {
      const owner = this.#entryFor(id);
      pending = entry.load().then((p) => {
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
    if (!entry?.id || entry.rowFormats?.includes('ascii') === false) return undefined;
    const slot = this.#asciiHooks.get(entry.id) ?? {};
    this.#asciiHooks.set(entry.id, slot);
    const [plugin, { loadAscii }] = await Promise.all([
      this.load(entry.id),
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
    if (!entry?.id) return [];
    const plugin = this.#plugins.get(entry.id);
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
    const now = this.#entryFor(id);
    if (!now?.eager) return undefined;
    this.#plugins.set(id, now.eager);
    return now.eager.ascii && now.eager[cellLayout] ? this.loadAscii(id) : undefined;
  }

  #registrationHost(): RegistrationHost {
    return (this.#regHost ??= {
      firstPartyNames: this.#firstPartyNames,
      replaced: this.replaced,
      discovered: this.#discovered,
      external: this.#external,
      discoveredExtensions: this.#discoveredExtensions,
      explicitExtensions: this.#explicitExtensions,
      claimed: this.#claimed,
      layoutLoaders: this.#layoutLoaders,
      discoveredLayouts: this.#discoveredLayouts,
      markElkRegistered: () => {
        this.#elkRegistered = true;
      },
      checkFragment: (f) => void checkFragment(f, THEME_NAMES),
      addFragment: (f) => this.#addFragment(f),
      forgetLayout: (name) => this.#forgetLayout(name),
      reset: (id) => this.reset(id),
      load: (id) => this.load(id),
      registerLayouts: (loaders) => this.registerLayouts(loaders),
      registerExtension: (ext) => this.registerExtension(ext),
      isFirstPartyLayout: (name) => FIRST_PARTY_LAYOUTS.has(name) || LAZY_LAYOUTS.has(name),
    });
  }

  /** Synchronously registers one eager or lazy extension (and its config fragment) in explicit order. */
  registerExtension(ext: RegisteredExtension): void {
    const checked = checkExtension(ext);
    if (checked.config !== undefined) this.#addFragment(checked.config);
    const at = this.#explicitExtensions.findIndex((e) => e.id === checked.id);
    if (at >= 0) this.#explicitExtensions[at] = checked;
    else this.#explicitExtensions.push(checked);
  }

  /** Explicit third-party diagrams, extensions and layouts (ADR-6, D166, D920). */
  async registerExternal(
    defs: readonly (MermaidPlugin | readonly LayoutLoader[])[],
    lazyLoad: boolean,
    replace = false,
    diagramsOnly = false
  ): Promise<void> {
    const { registerExternal } = await import('./registry-register.ts');
    await registerExternal(this.#registrationHost(), defs, lazyLoad, replace, diagramsOnly);
  }

  /** Extension hook order: discovered as handed over, then explicit in call order. */
  extensions(): RegisteredExtension[] {
    const explicit = new Set(this.#explicitExtensions.map((e) => e.id));
    return [
      ...this.#discoveredExtensions.filter((d) => !explicit.has(d.value.id)).map((d) => d.value),
      ...this.#explicitExtensions,
    ];
  }

  /** The discovered list: diagrams, extensions and layouts handed over by the CDN queue. */
  async registerDiscovered(list: readonly DiscoveredPlugin[]): Promise<SkippedPlugin[]> {
    // Taken before the first await, so the order is the one of the calls.
    const first = this.#handed;
    this.#handed += list.length;
    const { registerDiscovered } = await import('./registry-register.ts');
    return registerDiscovered(this.#registrationHost(), list, first);
  }

  #forgetLayout(name: string): void {
    this.#layouts.delete(name);
    this.#layoutLoading.delete(name);
  }

  /** Explicit layout loaders (R-LAYOUT-2); they win over discovered ones of the same name. */
  registerLayouts(loaders: readonly LayoutLoader[]): boolean {
    let hooked = false;
    for (const l of loaders) {
      if (l.extension !== undefined) {
        checkLayoutExtension(l.extension);
        hooked = true;
      }
    }
    for (const l of loaders) {
      if (l.config !== undefined) this.#addFragment(l.config);
      if (l.extension?.config !== undefined) this.#addFragment(l.extension.config);
    }
    for (const l of loaders) {
      if (NOT_ENGINES.has(l.name)) continue;
      this.#layoutLoaders.set(l.name, l);
      if (isElkName(l.name)) this.#elkRegistered = true;
      this.#forgetLayout(l.name);
    }
    return hooked;
  }

  /** The registered or discovered layout `name`, an explicit loader first. */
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

  /** The engine for a `layout` name. */
  layout(name: string, own?: DiagramPlugin['layoutEngine']): LayoutFound {
    const found = this.#find(name, name === own?.default);
    if (found.state === 'ready' || found.state === 'missing' || !own || own.default === name)
      return found;
    const standIn = this.#find(own.default, true);
    return { ...standIn, state: found.state, standIn: own.default };
  }

  #find(name: string, declares: boolean): LayoutFound {
    const loader = this.#layoutLoader(name);
    if (
      NOT_ENGINES.has(name) ||
      (!declares &&
        !PEER_LAYOUTS.has(name) &&
        loader !== undefined &&
        loader === LAZY_LAYOUTS.get(name))
    )
      return { engine: layered, state: 'unknown' };
    const engine = this.#layouts.get(name);
    if (engine) return { engine, state: 'ready' };
    if (loader) return { engine: layered, state: 'missing', need: name };
    if (builtIn(name)) return { engine: layered, state: 'ready' };
    if (isElkName(name) && !this.#elkRegistered) return { engine: layered, state: 'elk' };
    if (name === 'tidy-tree') return { engine: layered, state: 'tidy-tree' };
    if (name === 'grid') return { engine: layered, state: 'grid' };
    return { engine: layered, state: 'unknown' };
  }

  /** The part of `plugin`'s drawing that layout `name` brings (`layoutParts`, #601, #651). */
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
    if (inflight?.loader === loader) return inflight.pending;
    const pending: Promise<void> = loader()
      .then((m) => {
        const engine = unwrap<LayoutEngine>(m);
        if (typeof engine !== 'function') throw new TypeError(`Layout "${name}" loaded no engine`);
        if (this.#layoutLoader(name) === loader) this.#layouts.set(name, engine);
      })
      .finally(() => {
        if (this.#layoutLoading.get(name)?.pending === pending) this.#layoutLoading.delete(name);
      });
    this.#layoutLoading.set(name, { loader, pending });
    return pending;
  }
}
