/**
 * The browser DOM adapter (DESIGN §3, §11, §12.2; R-API-6, R-API-7, R-ERR-3, D33, D49):
 * `run()` replaces `.mermaid` elements as v12 did, `mount()` keeps one element rendered.
 * Everything DOM lives here (with the heavy runtime split into `dom-runtime.ts`, loaded on first
 * `run()` or `mount()` call); core and the pure API never touch the document (R-ARCH-1).
 */
import type { RenderResult } from './api-types.ts';
import { isPlain, type InitializeConfig } from './config-snapshot.ts';
import type {
  DomAdapter,
  DomHost,
  Mounted,
  MountOptions,
  RunOptions,
  StartOnLoadController,
} from './dom-types.ts';

export type { DomAdapter, DomHost, Mounted, MountOptions, RunOptions } from './dom-types.ts';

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
  const counter = { value: 0 };

  /** v12's `run()`: renders every unprocessed `.mermaid` element, carrying on after failures. */
  async function run(options: RunOptions = { querySelector: '.mermaid' }): Promise<void> {
    try {
      // Snapshot `nodes` synchronously so mutations to a live NodeList/HTMLCollection cannot skip hosts
      // and callers observe the DOM query immediately before the lazy runtime loads.
      const nodes = Array.prototype.slice.call(
        options.nodes ?? document.querySelectorAll<HTMLElement>(options.querySelector ?? '.mermaid')
      ) as HTMLElement[];
      if (nodes.length === 0) return;
      const { runNodes } = await import('./dom-runtime.ts');
      await runNodes(host, counter, nodes, options);
    } catch (e) {
      if (!options.suppressErrors) throw e;
    }
  }

  /** Renders `text` into `el` and keeps it rendered (R-API-7). */
  function mount(el: HTMLElement, text: string, options: MountOptions = {}): Mounted {
    const id = options.id ?? `mermaid-${counter.value++}`;
    let destroyed = false;
    let active: Mounted | undefined;
    let source = text;
    const loaded = import('./dom-runtime.ts').then((m) =>
      destroyed ? undefined : (active = m.mountElement(host, el, source, id, options))
    );
    const ready = loaded.then((m) => (m ? m.ready : (undefined as unknown as RenderResult)));
    ready.catch(() => undefined);
    return {
      element: el,
      get result() {
        return active?.result;
      },
      get error() {
        return active?.error;
      },
      ready,
      update(next: string): Promise<RenderResult> {
        source = next;
        if (active) return active.update(next);
        return loaded.then((m) => (m ? m.update(source) : (undefined as unknown as RenderResult)));
      },
      destroy() {
        destroyed = true;
        active?.destroy();
      },
    };
  }

  return { run, mount, ...createStartOnLoad(host, run) };
}
