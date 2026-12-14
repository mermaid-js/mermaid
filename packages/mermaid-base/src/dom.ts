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
import type { MermaidConfig } from '@mermaid-js/core/config';
import type { Prepared, RenderResult, SvgRenderOptions } from './api-types.ts';
import { isPlain, type InitializeConfig } from './config-snapshot.ts';
import type { StartOnLoadControl } from './seam.ts';
import type * as DomRuntime from './dom-runtime.ts';
import { toMermaidError } from './errors.ts';

/** v12's `RunOptions`, unchanged (R-COMPAT-5). */
export interface RunOptions {
  /** Elements to render. Default `".mermaid"` (which matches v12's `pre.mermaid`). */
  querySelector?: string;
  /** The elements to render; `querySelector` is ignored when set. */
  nodes?: ArrayLike<HTMLElement>;
  /** Called after each diagram is rendered, with its id. */
  postRenderCallback?: (id: string) => unknown;
  /** Resolve instead of rejecting when a diagram fails. Default `false`. */
  suppressErrors?: boolean;
}

export interface MountOptions {
  /** Prefix of the ids in the output. Default `mermaid-<n>`. */
  id?: string;
  /** Per-mount integrator config, merged over `initialize()`'s. */
  config?: InitializeConfig;
  /** Draw placeholders for missing resources instead of failing. */
  placeholders?: boolean;
  /**
   * Fit the drawing to a width (R-LAYOUT-5). `true` uses the element's content width and
   * re-renders when it changes; a number is a fixed width. Off by default, and without it a
   * resize never re-renders.
   */
  availableWidth?: boolean | number;
}

/** A mounted diagram: re-rendered on resize (with `availableWidth`) and after fonts load. */
export interface Mounted {
  readonly element: HTMLElement;
  /** The last successful render. */
  readonly result: RenderResult | undefined;
  /** The error of the last render, when it failed. */
  readonly error: MermaidError | undefined;
  /** Settles with the first render. */
  readonly ready: Promise<RenderResult>;
  /** Renders new text into the element. */
  update(text: string): Promise<RenderResult>;
  /** Stops listening for resizes and font loads. The element keeps its content. */
  destroy(): void;
}

/** What the adapter needs from its API object. SVG only (D86): it never asks for text. */
export interface DomHost {
  prepare(text: string, options?: SvgRenderOptions): Promise<Prepared>;
  renderSync(text: string, options?: SvgRenderOptions): RenderResult;
  /** The `initialize()` config, read at the start of each call. */
  siteConfig(): Readonly<MermaidConfig>;
  onParseError(error: MermaidError): void;
  /** Package version for the error image. */
  readonly version?: string;
}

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

/** ts-dedent as v12 used it: drops the indentation common to every line after the first. */
export function dedent(text: string): string {
  let out = text.replace(/\r?\n[\t ]*$/, '');
  const indents = out.match(/\n(?:[\t ]+|(?!\s).)/g);
  if (indents) {
    // Only blanks count: a line that starts with text has no indent (as ts-dedent, v12).
    const min = Math.min(
      ...indents.map((m) => m.length - 1 - m.slice(1).replace(/[\t ]/g, '').length)
    );
    out = out.replace(new RegExp(`\\n[\\t ]{${min}}`, 'g'), '\n');
  }
  return out.replace(/^\r?\n/, '');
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
      const { runElements } = await runtime();
      await runElements(host, draw, ids, options);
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
