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
import {
  renderErrorSvg,
  type MermaidError,
  type MountContext,
  type Warning,
} from '@mermaid-js/core';
import type { MermaidConfig } from '@mermaid-js/core/config';
import { resolveFontFamily } from '@mermaid-js/core/text/runtime';
import type { Prepared, RenderResult, SvgRenderOptions } from './api-types.ts';
import { isPlain, type InitializeConfig } from './config-snapshot.ts';
import type { StartOnLoadControl } from './seam.ts';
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
  prepare(text: string, options?: SvgRenderOptions, skipFonts?: boolean): Promise<Prepared>;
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

/** v12's `utils.entityDecode`: decodes entities in the element's markup, keeps tags as text. */
export function entityDecode(html: string): string {
  const decoder = document.createElement('div');
  decoder.innerHTML = escape(html).replace(/%26/g, '&').replace(/%23/g, '#').replace(/%3B/g, ';');
  return unescape(decoder.textContent);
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

/** The diagram text of a `.mermaid` element, cleaned as v12's `run()` did. */
export function elementText(el: Element): string {
  return dedent(entityDecode(el.innerHTML))
    .trim()
    .replace(/<br\s*\/?>/gi, '<br/>');
}

/** The host's `--mermaid-fontFamily` on `el`, as per-call config so it is measured. */
function fontConfig(el: Element, base: InitializeConfig | undefined): InitializeConfig | undefined {
  let css = '';
  try {
    css = getComputedStyle(el).getPropertyValue('--mermaid-fontFamily').trim();
  } catch {
    return base;
  }
  if (!css) return base;
  const fontFamily = resolveFontFamily(undefined, css);
  const vars = (base?.themeVariables ?? {}) as Record<string, unknown>;
  return { ...base, themeVariables: { ...vars, fontFamily } };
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

/**
 * What `run()` gives `afterMount` (D833): the element's text, and a `rerender` that draws other
 * text into the element and binds it again with the new text.
 */
function runMount(
  draw: (text: string, options: SvgRenderOptions) => Promise<RenderResult>,
  el: Element,
  id: string,
  text: string
): MountContext {
  return {
    source: text,
    async rerender(next) {
      const result = await draw(next, { id, config: fontConfig(el, undefined) });
      el.innerHTML = result.svg;
      result.bindFunctions?.(el, runMount(draw, el, id, next));
    },
  };
}

/** Surfaces v12-upgrade feature warnings to the console in `run()`, which returns no result (#1719). */
function logUpgradeWarnings(warnings: readonly Warning[]): void {
  for (const w of warnings) {
    if (w.code.endsWith('_NOT_RENDERED')) console.warn(`mermaid: ${w.message}`);
  }
}

function showError(el: Element, error: MermaidError, suppress: unknown, version = ''): void {
  if (!suppress) el.innerHTML = renderErrorSvg(error, { version });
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

/** Content-box width: a fixed number from the host, or the current width when tracked. */
function mountWidth(el: HTMLElement, width: MountOptions['availableWidth']): number | undefined {
  if (typeof width === 'number') return width;
  if (width !== true) return undefined;
  const cs = getComputedStyle(el);
  return el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
}

export function createDomAdapter(host: DomHost): DomAdapter {
  let counter = 0;

  async function draw(
    text: string,
    options: SvgRenderOptions,
    skipFonts?: boolean
  ): Promise<RenderResult> {
    await host.prepare(text, options, skipFonts);
    return host.renderSync(text, options);
  }

  async function runThrows(options: RunOptions): Promise<void> {
    const conf = host.siteConfig();
    // Snapshot `nodes` so mutations to a live HTMLCollection/NodeList cannot skip hosts.
    const nodes = Array.prototype.slice.call(
      options.nodes ?? document.querySelectorAll<HTMLElement>(options.querySelector ?? '.mermaid')
    ) as HTMLElement[];
    // v12's InitIDGenerator counts from the seed's length when ids are deterministic; v13
    // always counts (v12's Date.now() ids could collide on one page).
    if (conf.deterministicIds) counter = conf.deterministicIDSeed?.length ?? 0;
    const errors: MermaidError[] = [];
    for (const el of nodes) {
      // v13's svg root has class `mermaid` too: a drawn diagram is never a source.
      if (el.getAttribute('data-processed') || el.closest('svg')) continue;
      el.setAttribute('data-processed', 'true');
      const id = `mermaid-${counter++}`;
      const text = elementText(el);
      let result: RenderResult;
      try {
        result = await draw(text, { id, config: fontConfig(el, undefined) });
      } catch (e) {
        const error = toMermaidError(e);
        showError(el, error, conf.suppressErrorRendering, host.version);
        errors.push(error);
        host.onParseError(error);
        continue;
      }
      logUpgradeWarnings(result.warnings);
      try {
        el.innerHTML = result.svg;
        if (options.postRenderCallback) await options.postRenderCallback(id);
        result.bindFunctions?.(el, runMount(draw, el, id, text));
      } catch (e) {
        errors.push(toMermaidError(e));
      }
    }
    if (errors[0] !== undefined) throw errors[0];
  }

  /** v12's `run()`: renders every unprocessed `.mermaid` element, carrying on after failures. */
  async function run(options: RunOptions = { querySelector: '.mermaid' }): Promise<void> {
    try {
      await runThrows(options);
    } catch (e) {
      if (!options.suppressErrors) throw e;
    }
  }

  /** Renders `text` into `el` and keeps it rendered (R-API-7). */
  function mount(el: HTMLElement, text: string, options: MountOptions = {}): Mounted {
    const id = options.id ?? `mermaid-${counter++}`;
    const tracksWidth = options.availableWidth === true;
    let source = text;
    let shown: string | undefined;
    let shownConfig: Readonly<MermaidConfig> | undefined;
    let result: RenderResult | undefined;
    let error: MermaidError | undefined;
    let destroyed = false;
    let lastWidth = -1;
    let queued: Promise<RenderResult> | undefined;
    let running: Promise<unknown> = Promise.resolve();

    async function once(): Promise<RenderResult> {
      const availableWidth = mountWidth(el, options.availableWidth);
      if (availableWidth !== undefined) lastWidth = Math.round(availableWidth);
      const renderOptions: SvgRenderOptions = {
        id,
        config: fontConfig(el, options.config),
        ...(options.placeholders ? { placeholders: true } : {}),
        ...(availableWidth !== undefined ? { availableWidth } : {}),
      };
      try {
        const drawing = source;
        // `mount()` listens to `document.fonts` and re-renders once late fonts finish loading
        // (R-TEXT-5, D33), so its first paint does not block on pending font downloads.
        const next = await draw(drawing, renderOptions, true);
        if (destroyed) return next;
        const config = host.siteConfig();
        const resetBindings =
          !!result?.bindFunctions && (!next.bindFunctions || config !== shownConfig);
        result = next;
        error = undefined;
        // Reuse identical drawings on font/width refresh. An explicit initialize() can turn off
        // one lazy binder while another stays active; replace the tree to drop its DOM-only edits.
        if (next.svg !== shown || resetBindings) {
          el.innerHTML = next.svg;
          shown = next.svg;
        }
        shownConfig = config;
        // Bound even when the svg is the same: what extensions bind (menus, callbacks) is not
        // in the svg, so it can change on its own. The interactions plugin binds by content,
        // so the same interactions are not bound twice.
        next.bindFunctions?.(el, { source: drawing, rerender: refreshWith });
        return next;
      } catch (e) {
        error = toMermaidError(e);
        if (!destroyed) {
          const suppress =
            options.config?.suppressErrorRendering ?? host.siteConfig().suppressErrorRendering;
          showError(el, error, suppress, host.version);
          if (!suppress) shown = undefined;
        }
        throw error;
      }
    }

    // One render at a time; requests made while one runs collapse into the next.
    function refresh(): Promise<RenderResult> {
      if (queued) return queued;
      const p = running.then(() => {
        queued = undefined;
        return once();
      });
      queued = p;
      running = p.catch(() => undefined);
      return p;
    }
    const refreshWith = (next: string): Promise<RenderResult> => ((source = next), refresh());
    const background = (): void => {
      if (!destroyed) refresh().catch(() => undefined);
    };

    let observer: ResizeObserver | undefined;
    if (tracksWidth && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        const w = mountWidth(el, options.availableWidth);
        if (w !== undefined && Math.round(w) !== lastWidth) background();
      });
      observer.observe(el);
    }
    // A web font that finishes loading changes canvas widths (R-TEXT-5): measure again once
    // `fonts.ready` settles. WebKit fires `loading` but never `loadingdone`, so a load is
    // seen when it starts, and one already running at mount is waited for too.
    const fonts: Partial<FontFaceSet> | undefined =
      typeof document === 'undefined' ? undefined : document.fonts;
    const afterLoad = (): void => {
      fonts?.ready?.then(background, background);
    };
    fonts?.addEventListener?.('loading', afterLoad);
    if (fonts?.status === 'loading') afterLoad();

    const ready = refresh();
    ready.catch(() => undefined);

    return {
      element: el,
      get result() {
        return result;
      },
      get error() {
        return error;
      },
      ready,
      update: refreshWith,
      destroy() {
        destroyed = true;
        observer?.disconnect();
        fonts?.removeEventListener?.('loading', afterLoad);
      },
    };
  }

  return { run, mount, ...createStartOnLoad(host, run) };
}
