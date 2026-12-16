/**
 * The public API (DESIGN §3): `render` = `prepare` + `renderSync`, plus `parse`, `initialize`,
 * `detectType`, `preload`, `supportsFormat` and the register functions. Each API object owns
 * one Registry and one frozen defaults snapshot; `initialize` swaps the snapshot, so a render
 * in flight keeps the one it started with (R-ARCH-4, D72).
 *
 * This file is the wiring: the session state (`session.ts`), the analyser (`analyser.ts`), the
 * draw context (`draw-context.ts`), the draw (`draw.ts`) and the loads (`prepare.ts`).
 */
import { HookRunner, type PluginFormat } from '@mermaid-js/core';
import type { MermaidConfig } from '@mermaid-js/core/config';
import type {
  ParseErrorHandler,
  ParseOptions,
  ParseResult12,
  PreloadRequest,
  Prepared,
  RenderOptions,
  RenderResult,
  SvgRenderOptions,
  TextRenderOptions,
  TextRenderResult,
  StyledTextRenderResult,
} from './api-types.ts';
import { Analyser } from './analyser.ts';
import {
  isPlain,
  Overlays,
  SiteConfigs,
  snapshot,
  type InitializeConfig,
  type Snapshot,
} from './config-snapshot.ts';
import {
  createDomAdapter,
  v12Init,
  type Mounted,
  type MountOptions,
  type RunOptions,
} from './dom.ts';
import { blockLoader, type BlockLoader } from './embeds.ts';
import { loadFor } from './draw-context.ts';
import { draw, drawAscii, drawSvg } from './draw.ts';
import { toMermaidError } from './errors.ts';
import { iconPackRegistry, type IconLoader } from './icon-packs.ts';
import { preload } from './preload.ts';
import { loadLazy, loadText, parseText, prepareWith } from './prepare.ts';
import {
  Registry,
  type ExternalDiagram,
  type FirstPartyEntry,
  type LayoutLoader,
  type MermaidPlugin,
} from './registry.ts';
import { DiscoveryQueue, registerSeam } from './seam.ts';
import { hooksFor, type Session } from './session.ts';

export type { InitializeConfig, IntegratorOptions } from './config-snapshot.ts';

/** Shape of the public Mermaid API object returned by `createMermaid()`. */
export interface Mermaid {
  /**
   * @deprecated Use `initialize({ startOnLoad: false })`. v12's property: `false` stops the
   * page-load `run()` as the config key does.
   */
  startOnLoad: boolean;
  render: {
    (
      id: string,
      text: string,
      options: TextRenderOptions & { styled: true }
    ): Promise<StyledTextRenderResult>;
    (
      id: string,
      text: string,
      options: TextRenderOptions & { styled?: false }
    ): Promise<TextRenderResult>;
    (
      id: string,
      text: string,
      options: TextRenderOptions
    ): Promise<TextRenderResult | StyledTextRenderResult>;
    (
      id: string,
      text: string,
      containerOrOptions?: Element | SvgRenderOptions
    ): Promise<RenderResult>;
  };
  prepare: (text: string, options?: RenderOptions) => Promise<Prepared>;
  renderSync: {
    (text: string, options: TextRenderOptions & { styled: true }): StyledTextRenderResult;
    (text: string, options: TextRenderOptions & { styled?: false }): TextRenderResult;
    (text: string, options: TextRenderOptions): TextRenderResult | StyledTextRenderResult;
    (text: string, options?: SvgRenderOptions): RenderResult;
  };
  preload: (req: PreloadRequest) => Promise<void>;
  parse: {
    (
      text: string,
      parseOptions: ParseOptions & { suppressErrors: true }
    ): Promise<ParseResult12 | false>;
    (text: string, parseOptions?: ParseOptions): Promise<ParseResult12>;
  };
  initialize: {
    (config?: InitializeConfig): void;
    (config: InitializeConfig): void;
  };
  run: (options?: RunOptions) => Promise<void>;
  mount: (el: HTMLElement, text: string, options?: MountOptions) => Mounted;
  contentLoaded: () => void;
  detectType: (text: string, config?: MermaidConfig) => string;
  supportsFormat: (type: string, format: PluginFormat) => boolean;
  registerPlugins: (
    plugins: readonly (MermaidPlugin | readonly LayoutLoader[])[],
    options?: RegisterOptions
  ) => Promise<void>;
  registerExternalDiagrams: (
    diagrams: readonly ExternalDiagram[],
    options?: RegisterOptions
  ) => Promise<void>;
  registerLayoutLoaders: (loaders: readonly LayoutLoader[]) => void;
  registerIconPacks: (packs: readonly IconLoader[]) => void;
  /**
   * @deprecated Catch the `MermaidError` that `parse()` or `render()` rejects with instead.
   * The same hook as `mermaid.parseError = handler`, as in v12.
   */
  setParseErrorHandler: (handler: ParseErrorHandler) => void;
  /** @deprecated Use `initialize(config)`, then `run({ querySelector, nodes })` (D643). */
  init: (
    config?: InitializeConfig,
    nodes?: string | HTMLElement | ArrayLike<HTMLElement>,
    callback?: (id: string) => unknown
  ) => Promise<void>;
  /** @deprecated Use `detectType(text)` and `supportsFormat(type, format)` (D643). */
  getRegisteredDiagramsMetadata: () => { id: string }[];
  /**
   * @deprecated v12's hook, the one `setParseErrorHandler` sets: called with the
   * `MermaidError` of a failed `parse()`, `render()` or `run()` element (R-API-4, #757).
   */
  parseError: ParseErrorHandler | undefined;
}

/** How `registerPlugins` and `registerExternalDiagrams` treat the diagrams they are given. */
export interface RegisterOptions {
  /** `false` loads each lazy diagram now instead of on first use. */
  readonly lazyLoad?: boolean;
  /** `true` lets a diagram take over a first-party id or v12 type. */
  readonly replace?: boolean;
}

async function register(
  k: Session,
  plugins: readonly (MermaidPlugin | readonly LayoutLoader[])[],
  { lazyLoad = true, replace = false }: RegisterOptions,
  diagramsOnly: boolean
): Promise<void> {
  k.analyser.invalidate();
  try {
    await k.registry.registerExternal(plugins, lazyLoad, replace, diagramsOnly);
  } finally {
    await loadLazy(k);
    // Again after the await, as `DiscoveryQueue.add` does: a render while it was pending
    // resolved its config without the new fragments and hooks.
    k.analyser.invalidate();
  }
}

const snapshotFor = (k: Session, options?: RenderOptions): Snapshot => {
  const extra = options?.config;
  return isPlain(extra) ? k.overlays.get(k.site, extra) : k.site;
};

/**
 * One `mermaid` API object with its own registry and defaults, detecting the types of
 * `firstParty` in its order. `mermaid` passes the generated table with loaders, `mermaid/slim`
 * the detectors with only the integrator's diagrams loadable.
 */
export function createMermaid(
  firstParty: readonly FirstPartyEntry[],
  firstPartyNames?: readonly { readonly type: string; readonly id?: string }[],
  layoutParts?: Readonly<Record<string, LayoutLoader['loader']>>,
  version = ''
): Mermaid {
  const [iconPacks, registerPacks] = iconPackRegistry();
  const registry = new Registry(firstParty, firstPartyNames, layoutParts);
  const siteConfigs = new SiteConfigs();
  // The analyser reads the claims of the hooks as they are at each parse.
  const analyser = new Analyser(
    registry,
    siteConfigs,
    () => k.hooks.claims(),
    (plugin, config) => hooksFor(k, { plugin, prepared: { config } }).readsAst
  );
  // The discovered-list seam (D166, the CDN queue): its warnings wait for the next draw that
  // succeeds.
  const discovery = new DiscoveryQueue(
    async (list) => {
      const w = await registry.registerDiscovered(list);
      await loadLazy(k);
      return w;
    },
    () => analyser.invalidate()
  );
  const k: Session = {
    registry,
    analyser,
    discovery,
    skipped: discovery.skipped,
    siteConfigs,
    iconPacks,
    hasIconPacks: false,
    // What a draw reads: the packs without their loader, so a draw cannot start one (R-ARCH-6).
    packs: (({ load: _, ...rest }) => rest)(iconPacks),
    overlays: new Overlays(),
    layoutRunners: new Map(),
    hooks: new HookRunner<Element, RenderResult>(),
    extensionList: [],
    site: snapshot(),
    parseErrorHandler: undefined,
    textBackend: undefined,
    blocks: undefined as unknown as BlockLoader,
    fontTables: new WeakMap(),
    version,
  };
  // The block loader's callbacks read the session when a text with a block draws.
  k.blocks = blockLoader(k, { loadFor, loadText, drawSvg, drawAscii });

  async function prepare(text: string, options?: RenderOptions): Promise<Prepared> {
    try {
      const s = snapshotFor(k, options);
      const { analysis, full } = await prepareWith(k, text, s, options?.format, true);
      return { ...analysis.prepared, parse: full ?? analysis.full() };
    } catch (e) {
      throw toMermaidError(e);
    }
  }

  const renderSync = ((text: string, options?: RenderOptions): RenderResult | TextRenderResult => {
    try {
      return draw(k, text, snapshotFor(k, options), options);
    } catch (e) {
      throw toMermaidError(e);
    }
  }) as Mermaid['renderSync'];

  const initialize: Mermaid['initialize'] = (config?: InitializeConfig): void => {
    k.site = snapshot(config);
    startOnLoad.onInitialize(config);
  };

  // The DOM adapter (run, mount) reads the defaults at the start of each call, like render.
  const { run, mount, contentLoaded, startOnLoad } = createDomAdapter({
    prepare,
    renderSync,
    siteConfig: () => k.site.config,
    onParseError: (error) => k.parseErrorHandler?.(error),
    version,
  });

  const api: Mermaid = {
    get startOnLoad(): boolean {
      return startOnLoad.enabled();
    },
    set startOnLoad(value: boolean) {
      startOnLoad.setProp(value);
    },
    render: (async (
      id: string,
      text: string,
      containerOrOptions?: Element | RenderOptions
    ): Promise<RenderResult | TextRenderResult> => {
      const options =
        isPlain(containerOrOptions) && typeof containerOrOptions.nodeType !== 'number'
          ? (containerOrOptions as RenderOptions)
          : undefined;
      const s = snapshotFor(k, options);
      try {
        const parsed = await prepareWith(k, text, s, options?.format);
        return draw(k, text, s, { ...options, id }, parsed);
      } catch (e) {
        const error = toMermaidError(e);
        k.parseErrorHandler?.(error);
        throw error;
      }
    }) as Mermaid['render'],
    prepare,
    renderSync,
    preload: (req: PreloadRequest) => preload(k, req),
    parse: ((text: string, parseOptions?: ParseOptions) =>
      parseText(k, text, parseOptions)) as Mermaid['parse'],
    initialize,
    run,
    mount,
    contentLoaded,
    detectType(text: string, config?: MermaidConfig): string {
      void config;
      try {
        return analyser.detect(text, k.site).detected.type;
      } catch (e) {
        throw toMermaidError(e);
      }
    },
    supportsFormat: (type: string, format: PluginFormat): boolean =>
      registry.formats(type).includes(format),
    registerPlugins: (
      plugins: readonly (MermaidPlugin | readonly LayoutLoader[])[],
      options: RegisterOptions = {}
    ): Promise<void> => register(k, plugins, options, false),
    registerExternalDiagrams: (
      diagrams: readonly ExternalDiagram[],
      options: RegisterOptions = {}
    ): Promise<void> => register(k, diagrams, options, true),
    registerLayoutLoaders(loaders: readonly LayoutLoader[]): void {
      const before = registry.fragments();
      const hooked = registry.registerLayouts(loaders);
      k.layoutRunners.clear();
      if (registry.fragments() !== before || hooked) analyser.invalidate();
    },
    registerIconPacks(packs: readonly IconLoader[]): void {
      registerPacks(packs);
      k.hasIconPacks = true;
    },
    setParseErrorHandler: (handler: ParseErrorHandler) => void (k.parseErrorHandler = handler),
    init: v12Init(initialize, run),
    getRegisteredDiagramsMetadata: (): { id: string }[] =>
      ['error', '---', ...registry.types()].map((id) => ({ id })),
    get parseError(): ParseErrorHandler | undefined {
      return k.parseErrorHandler;
    },
    set parseError(handler: ParseErrorHandler | undefined) {
      k.parseErrorHandler = handler;
    },
  };
  k.startOnLoad = startOnLoad;
  registerSeam(api, k);
  return api;
}
