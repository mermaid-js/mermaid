/** DOM scans and mounted rendering, loaded on the first run or mount. */
import {
  renderErrorSvg,
  type MermaidError,
  type MountContext,
  type Warning,
} from '@mermaid-js/core';
import { resolveFontFamily } from '@mermaid-js/core/text';
import type { InitializeConfig } from './config-snapshot.ts';
import type { RenderResult, SvgRenderOptions } from './api-types.ts';
import {
  dedent,
  type DomHost,
  type Mounted,
  type MountOptions,
  type RunOptions,
} from './dom-shared.ts';
import { toMermaidError } from './errors.ts';

/** v12's `utils.entityDecode`: decodes entities in the element's markup, keeps tags as text. */
function entityDecode(html: string): string {
  const decoder = document.createElement('div');
  decoder.innerHTML = escape(html).replace(/%26/g, '&').replace(/%23/g, '#').replace(/%3B/g, ';');
  return unescape(decoder.textContent);
}

/** The diagram text of a `.mermaid` element, cleaned as v12's `run()` did. */
function elementText(el: Element): string {
  return dedent(entityDecode(el.innerHTML))
    .trim()
    .replace(/<br\s*\/?>/gi, '<br/>');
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

export async function runElements(
  host: DomHost,
  draw: (text: string, options: SvgRenderOptions) => Promise<RenderResult>,
  ids: { next(): string; reset(seed: number): void },
  options: RunOptions
): Promise<void> {
  const conf = host.siteConfig();
  // Snapshot `nodes` so mutations to a live HTMLCollection/NodeList cannot skip hosts.
  const nodes = Array.prototype.slice.call(
    options.nodes ?? document.querySelectorAll<HTMLElement>(options.querySelector ?? '.mermaid')
  ) as HTMLElement[];
  // v12's InitIDGenerator counts from the seed's length when ids are deterministic; v13
  // always counts (v12's Date.now() ids could collide on one page).
  if (conf.deterministicIds) ids.reset(conf.deterministicIDSeed?.length ?? 0);
  const errors: MermaidError[] = [];
  for (const el of nodes) {
    // v13's svg root has class `mermaid` too: a drawn diagram is never a source.
    if (el.getAttribute('data-processed') || el.closest('svg')) continue;
    el.setAttribute('data-processed', 'true');
    const id = ids.next();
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

function showError(el: Element, error: MermaidError, suppress: unknown, version = ''): void {
  if (!suppress) el.innerHTML = renderErrorSvg(error, { version });
}

/** Renders `text` into `el` and keeps it rendered (R-API-7). */
export function mountElement(
  host: DomHost,
  draw: (text: string, options: SvgRenderOptions) => Promise<RenderResult>,
  el: HTMLElement,
  text: string,
  options: MountOptions & { id: string }
): Mounted {
  const { id } = options;
  const tracksWidth = options.availableWidth === true;
  let source = text;
  let shown: string | undefined;
  let result: RenderResult | undefined;
  let error: MermaidError | undefined;
  let destroyed = false;
  let lastWidth = -1;
  let queued: Promise<RenderResult> | undefined;
  let running: Promise<unknown> = Promise.resolve();

  const width = (): number | undefined => {
    if (typeof options.availableWidth === 'number') return options.availableWidth;
    if (!tracksWidth) return undefined;
    const cs = getComputedStyle(el);
    return el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  };

  async function once(): Promise<RenderResult> {
    const availableWidth = width();
    if (availableWidth !== undefined) lastWidth = Math.round(availableWidth);
    const renderOptions: SvgRenderOptions = {
      id,
      config: fontConfig(el, options.config),
      ...(options.placeholders ? { placeholders: true } : {}),
      ...(availableWidth !== undefined ? { availableWidth } : {}),
    };
    try {
      const drawing = source;
      const next = await draw(drawing, renderOptions);
      if (destroyed) return next;
      result = next;
      error = undefined;
      // Font loads and resizes often give the same drawing: leave the DOM alone then.
      if (next.svg !== shown) {
        el.innerHTML = next.svg;
        shown = next.svg;
      }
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
      const w = width();
      if (w !== undefined && Math.round(w) !== lastWidth) background();
    });
    observer.observe(el);
  }
  // A web font that finishes loading changes canvas widths (R-TEXT-5): measure again once
  // `fonts.ready` settles. WebKit reports the start but not the completion, so a load is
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
