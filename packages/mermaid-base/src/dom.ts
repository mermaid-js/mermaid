// cspell:words loadingdone
/**
 * The browser DOM adapter (DESIGN §3, §11, §12.2; R-API-6, R-API-7, R-ERR-3, D33, D49):
 * `run()` replaces `.mermaid` elements as v12 did, `mount()` keeps one element rendered.
 * Everything DOM lives here; core and the pure API never touch the document (R-ARCH-1).
 *
 * - A failing diagram is replaced by core's error image unless `suppressErrorRendering`.
 * - After the svg is inserted, `result.bindFunctions(el)` runs once: it is the extension
 *   `afterMount` entry point (#22).
 * - The browser measurer is `canvasMeasurer` (selected in `selectMeasurer`); a host's
 *   `--mermaid-fontFamily` on the element is what the svg draws with, so it is measured too.
 */
import type { MermaidError } from '@mermaid-js/core';
import type { RenderResult, SvgRenderOptions } from './api-types.ts';
import { isPlain, type InitializeConfig } from './config-snapshot.ts';
import type { StartOnLoadControl } from './seam.ts';
import type { DomHost, Mounted, MountOptions, RunOptions } from './dom-shared.ts';
export type { Mounted, MountOptions, RunOptions } from './dom-shared.ts';
import type * as DomRuntime from './dom-runtime.ts';
import { toMermaidError } from './errors.ts';

/** Per-instance `startOnLoad` state and `window` `load` listener wiring (D913, D643). */
export interface StartOnLoadController extends StartOnLoadControl {
  enabled(): boolean;
  setProp(value: boolean): void;
  onInitialize(config?: InitializeConfig): void;
}

/** Methods returned by {@link createDomAdapter}. */
export interface DomAdapter {
  run: (options?: RunOptions) => Promise<void>;
  mount: (el: HTMLElement, text: string, options?: MountOptions) => Mounted;
  contentLoaded: () => void;
  startOnLoad: StartOnLoadController;
}

/** v12's `init(config?, nodes?, callback?)`, over an API object's `initialize` and `run` (D643). */
export function v12Init(
  initialize: (config: InitializeConfig) => void,
  run: (options: RunOptions) => Promise<void>
): (
  config?: InitializeConfig,
  nodes?: string | HTMLElement | ArrayLike<HTMLElement>,
  callback?: (id: string) => unknown
) => Promise<void> {
  /**
   * @deprecated Use `initialize(config)` and `run({ querySelector, nodes, postRenderCallback })`.
   * `nodes` is a selector, an element or a list of elements (default `.mermaid`), and
   * `callback` is called with each rendered diagram's id.
   */
  return async function init(
    config?: InitializeConfig,
    nodes?: string | HTMLElement | ArrayLike<HTMLElement>,
    callback?: (id: string) => unknown
  ): Promise<void> {
    if (config) initialize(config);
    const options: RunOptions = { querySelector: '.mermaid' };
    if (callback) options.postRenderCallback = callback;
    if (typeof nodes === 'string') options.querySelector = nodes;
    else if (nodes) options.nodes = 'nodeType' in nodes ? [nodes] : nodes;
    await run(options);
  };
}

/** Per-instance `startOnLoad` state and `window` `load` listener wiring (D913, D643). */
function createStartOnLoad(
  host: DomHost,
  run: (options?: RunOptions) => Promise<void>
): { contentLoaded: () => void; startOnLoad: StartOnLoadController } {
  let defaultOn = false;
  let disabled = false;
  let propOn: boolean | undefined;
  let registered = false;
  let listening = false;
  let scheduled = false;

  const enabled = (): boolean =>
    !disabled && (propOn ?? host.siteConfig().startOnLoad ?? defaultOn);

  function contentLoaded(): void {
    if (enabled()) void run({ suppressErrors: true });
  }

  function sync(): void {
    const g = globalThis as { window?: Partial<Window>; document?: Partial<Document> };
    const w = g.window;
    if (typeof w?.addEventListener !== 'function') return;
    if (enabled()) {
      if (registered) return;
      registered = true;
      if (g.document?.readyState === 'complete') {
        if (!scheduled) {
          scheduled = true;
          queueMicrotask(() => ((scheduled = false), contentLoaded()));
        }
      } else {
        listening = true;
        w.addEventListener('load', contentLoaded, false);
      }
      return;
    }
    registered = false;
    if (listening) {
      listening = false;
      w.removeEventListener?.('load', contentLoaded, false);
    }
  }

  return {
    contentLoaded,
    startOnLoad: {
      enabled,
      setProp(v) {
        propOn = Boolean(v);
        sync();
      },
      onInitialize(config) {
        if (isPlain(config) && 'startOnLoad' in config) propOn = undefined;
        sync();
      },
      setCdn(on) {
        if (on) defaultOn = true;
        else disabled = true;
        sync();
      },
    },
  };
}

export function createDomAdapter(host: DomHost): DomAdapter {
  let counter = 0;

  async function draw(text: string, options: SvgRenderOptions): Promise<RenderResult> {
    await host.prepare(text, options);
    return host.renderSync(text, options);
  }

  let loading: Promise<typeof DomRuntime> | undefined;
  const runtime = () => (loading ??= import('./dom-runtime.ts'));
  const ids = {
    next: () => `mermaid-${counter++}`,
    reset: (seed: number) => {
      counter = seed;
    },
  };
  async function run(options: RunOptions = { querySelector: '.mermaid' }): Promise<void> {
    try {
      // Snapshot live collections before loading the renderer, so mutations cannot change the hosts.
      const nodes = Array.prototype.slice.call(
        options.nodes ?? document.querySelectorAll<HTMLElement>(options.querySelector ?? '.mermaid')
      ) as HTMLElement[];
      const { runElements } = await runtime();
      await runElements(host, draw, ids, options, nodes);
    } catch (e) {
      if (!options.suppressErrors) throw e;
    }
  }

  /** Renders into the element and returns its synchronous lifecycle handle. */
  function mount(element: HTMLElement, text: string, options: MountOptions = {}): Mounted {
    const config = { ...options, id: options.id ?? ids.next() };
    let source = text;
    let mounted: Mounted | undefined;
    let destroyed = false;
    let loadError: MermaidError | undefined;
    const ready = runtime().then(
      ({ mountElement }) => {
        mounted = mountElement(host, draw, element, source, config);
        if (destroyed) mounted.destroy();
        return mounted.ready;
      },
      (error: unknown) => {
        loadError = toMermaidError(error);
        throw loadError;
      }
    );
    void ready.catch(() => undefined);
    return {
      element,
      ready,
      get result() {
        return mounted?.result;
      },
      get error() {
        return mounted?.error ?? loadError;
      },
      update(next) {
        source = next;
        return mounted?.update(next) ?? ready;
      },
      destroy() {
        destroyed = true;
        mounted?.destroy();
      },
    };
  }

  return { run, mount, ...createStartOnLoad(host, run) };
}
