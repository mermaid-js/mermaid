/**
 * The HTML labels extension over an environment: where it measures, how it sanitizes and how it
 * mounts. `index.ts` gives it the browser's; the specs give it stand-ins, since Node has no DOM.
 */
import {
  someString,
  type ExtensionPlugin,
  type HookContext,
  type Resource,
  type ResourceRequest,
} from '@mermaid-js/core';
import type { ParseOutput } from '@mermaid-js/core/parser-kit';
import { resolveSecurityLevel } from '@mermaid-js/core/svg';
import type { InlineBox, LabelRequest } from '@mermaid-js/core/text';
import {
  createMeasureHost,
  LABEL_CLASS,
  PLACEHOLDER_CLASS,
  type LabelSource,
  type LoadedImage,
  type loadImage,
  type measure,
  type Measured,
  type mountLabels,
} from './dom.ts';
import { configFragment } from './generated/config-fragment.ts';
import { imageUrls, labelHtml } from './html.ts';
import type { LinkRules, Sanitize } from './sanitize.ts';

/** What the extension needs from where it runs. */
export interface Env {
  /** The document to measure in, or `undefined` when there is none that lays out. */
  document(): Document | undefined;
  /** A sanitizer for that document with the render's link rules. */
  sanitizer(document: Document, links: LinkRules): Sanitize;
  measure: typeof measure;
  mount: typeof mountLabels;
  /** Preloads an allowed image URL in `document` before synchronous measurement (D858). */
  loadImage?: typeof loadImage;
}

// A math span or an icon, as core finds them (`core/src/text/inline.ts`, D296): such a label
// stays SVG, so the math and icons extensions still draw it.
// cspell:disable-next-line
const RE_INLINE = /\$\$[^]*?\$\$|fa[bdklrs]?:fa-[\w-]+/;

/** Dynamic resource declaration for preloaded label images (D858). */
const IMAGE_WILDCARD: Resource = { kind: 'image', name: '*' };
const FAILED_IMAGE: LoadedImage = { loaded: false, naturalWidth: 0, naturalHeight: 0 };

/** What one render keeps between its labels, and for `afterMount`. */
interface State {
  sanitize?: Sanitize;
  measureSanitize?: Sanitize;
  collecting?: boolean;
  measured?: Map<string, Measured>;
  /** `HTML_LABELS_STRICTER` was given in this render. */
  warnedStricter?: boolean;
  htmlByRaw?: Map<string, string>;
  emptiedWarned?: Set<string>;
  host?: HTMLElement;
  postLayoutDone?: boolean;
}

/** Per-document image preload cache, kept inside `extensionWith`. */
interface DocumentImages {
  readonly settled: Map<string, LoadedImage>;
  readonly loading: Map<string, Promise<void>>;
}

/** Whether a label is declined by this extension (empty, math, or icon — D697). */
const declines = (raw: string): boolean => raw.trim() === '' || RE_INLINE.test(raw);

/** Whether HTML labels are active for a render or resource request (D696, D697). */
function active(config: unknown, deterministic: boolean | undefined): boolean {
  const html = (config as { html?: { labels?: unknown } }).html;
  return html?.labels !== false && deterministic !== true;
}

/** The wrapper's classes: v12 gave a node's and a group's label `nodeLabel`, an edge's `edgeLabel`. */
const classOf = (role: LabelRequest['role']): string =>
  role ? `${LABEL_CLASS} ${role === 'edge' ? 'edgeLabel' : 'nodeLabel'}` : LABEL_CLASS;

/** HTML labels do not support `stricter`. */
const STRICTER_WARNING = {
  code: 'HTML_LABELS_STRICTER',
  message: 'HTML labels do not support securityLevel "stricter". Labels are drawn as SVG text.',
};

/** Collects every allowed `<img src>` URL in `parse`'s labels under `request`'s config (D858). */
function collectImageUrls(parse: ParseOutput<unknown>, request: ResourceRequest): string[] {
  if (request.format !== 'svg' || !active(request.config, request.deterministic)) return [];
  const securityLevel = resolveSecurityLevel(request.config.securityLevel);
  // Not supported under `stricter`.
  if (securityLevel === 'stricter') return [];
  const urls = new Set<string>();
  const scan = (raw: string): void => {
    if (declines(raw)) return;
    for (const url of imageUrls(raw, securityLevel)) urls.add(url);
  };
  if (request.labels) {
    for (const raw of request.labels()) scan(raw);
  } else {
    someString(parse.model, (s) => (scan(s), false));
  }
  return [...urls];
}

/**
 * `HTML_LABEL_EMPTIED` (#8989): the label's text became elements that draw nothing, so words the
 * author wrote are not shown. Text shaped like an allowed tag (`<table data>`) is read as one.
 */
function emptiedWarning(raw: string, tags: readonly string[]): { code: string; message: string } {
  const names = [...new Set(tags)].map((t) => `<${t}>`).join(', ');
  return {
    code: 'HTML_LABEL_EMPTIED',
    message:
      `The HTML label "${raw.trim()}" was read as ${names} with no content, so part of its ` +
      'text is not drawn. Escape the angle brackets (#lt; and #gt;) to show them as text.',
  };
}

/** Returns a clone when `fragment` is a real DOM node, so the cached fragment stays intact. */
function cloneFragment(fragment: DocumentFragment): DocumentFragment {
  return typeof (fragment as { cloneNode?: unknown } | undefined)?.cloneNode === 'function'
    ? (fragment.cloneNode(true) as DocumentFragment)
    : fragment;
}

/**
 * Per-render memoizing sanitizer for `measure()`: runs DOMPurify once per unique label HTML while
 * `state.sanitize` stays uncached so `afterMount` always re-sanitizes stored placeholders (D694).
 */
function measureSanitizer(state: State, env: Env, document: Document, ctx: HookContext): Sanitize {
  if (!state.measureSanitize) {
    const raw = (state.sanitize ??= env.sanitizer(document, {
      securityLevel: ctx.securityLevel,
      linkSchemes: ctx.linkSchemes,
      warn: (w) => {
        if (state.collecting) ctx.warn(w);
      },
    }));
    const cache = new Map<string, DocumentFragment>();
    state.measureSanitize = (html) => {
      if (cache.has(html)) return cloneFragment(cache.get(html)!);
      const fragment = raw(html);
      cache.set(html, fragment);
      return cloneFragment(fragment);
    };
  }
  return state.measureSanitize;
}

/** Detaches and clears the render's shared measurement host, if one is attached. */
function releaseHost(state: State): void {
  if (!state.host) return;
  state.host.remove();
  state.host = undefined;
}

/**
 * Shared off-screen host reused across labels during `layout()`. Normal completion detaches it
 * synchronously in `postLayout`, while a mid-layout throw (including inside `renderSync()`)
 * detaches it in a queued microtask so no DOM node leaks. Labels measured after `postLayout` fall
 * back to `measure()`'s local host so normal `renderSync()` calls leave `document.body` clean.
 */
function hostFor(state: State, document: Document): HTMLElement | undefined {
  const body = document.body as HTMLElement | null | undefined;
  if (
    state.postLayoutDone ||
    typeof document.createElement !== 'function' ||
    typeof body?.append !== 'function'
  ) {
    return undefined;
  }
  if (!state.host) {
    const host = createMeasureHost(document);
    state.host = host;
    queueMicrotask(() => {
      if (state.host === host) releaseHost(state);
    });
  }
  return state.host;
}

/** What to measure for `html`: how the request lays the label out, without the fields it leaves out. */
const sourceOf = (
  html: string,
  { font, maxWidth, minWidth, role, style, align, breakWords }: LabelRequest
): LabelSource => ({
  html,
  font,
  maxWidth,
  ...(minWidth !== undefined && { minWidth }),
  ...(style ? { style } : {}),
  ...(align && { align }),
  ...(breakWords && { breakWords }),
  className: classOf(role),
});

/** The label `raw` measured in `document`, once per render for each font, role and way to lay it out. */
function measured(
  env: Env,
  document: Document,
  raw: string,
  request: LabelRequest,
  ctx: HookContext,
  loadedImages: ReadonlyMap<string, LoadedImage>
): Measured {
  const state = ctx.state as State;
  const { font, maxWidth, minWidth, markup, role, style = 0, align, breakWords } = request;
  // Layout and drawing may both ask for a label.
  const key = [
    markup,
    maxWidth,
    minWidth,
    role,
    font.family,
    font.size,
    font.weight,
    style,
    align,
    breakWords,
    raw,
  ].join('\n');
  const known = (state.measured ??= new Map<string, Measured>());
  let label = known.get(key);
  if (!label) {
    state.collecting = true;
    const rawKey = `${markup}\n${raw}`;
    const htmlByRaw = (state.htmlByRaw ??= new Map<string, string>());
    let html = htmlByRaw.get(rawKey);
    if (html === undefined) htmlByRaw.set(rawKey, (html = labelHtml(raw, markup)));
    const sanitize = measureSanitizer(state, env, document, ctx);
    const source = sourceOf(html, request);
    label = env.measure(document, sanitize, source, loadedImages, hostFor(state, document));
    known.set(key, label);
    if (label.emptied) {
      const warned = (state.emptiedWarned ??= new Set<string>());
      if (!warned.has(rawKey)) {
        warned.add(rawKey);
        ctx.warn(emptiedWarning(raw, label.emptied));
      }
    }
  }
  return label;
}

/** The extension that measures, sanitizes and mounts through `env`. */
export function extensionWith(env: Env): ExtensionPlugin<Element, unknown> {
  // Pure per-document cache of preloaded image dimensions (D858): mirrors the browser's own
  // image cache for `document` so synchronous `measure()` sees the intrinsic size that `load()`
  // fetched, and records settled failures so `draw()` does not throw `NotLoadedError` on broken
  // `<img>` URLs after `prepare()` has already run. Keyed by `Document` so nothing leaks.
  const byDoc = new WeakMap<Document, DocumentImages>();
  const imagesOf = (document: Document): DocumentImages => {
    let entry = byDoc.get(document);
    if (!entry) {
      entry = { settled: new Map(), loading: new Map() };
      byDoc.set(document, entry);
    }
    return entry;
  };
  return {
    kind: 'extension',
    id: 'html-labels',
    claims: ['html-labels'],
    config: configFragment,
    resources: {
      provides: [IMAGE_WILDCARD],
      missing(parse, request) {
        if (!env.loadImage) return [];
        const document = env.document();
        if (!document) return [];
        const { settled } = imagesOf(document);
        return collectImageUrls(parse, request)
          .filter((url) => !settled.has(url))
          .map((url) => ({ kind: 'image', name: url }));
      },
      load(resource) {
        const loader = env.loadImage;
        const document = env.document();
        if (!loader || !document || resource.kind !== 'image') return Promise.resolve();
        const cache = imagesOf(document);
        if (cache.settled.has(resource.name)) return Promise.resolve();
        let pending = cache.loading.get(resource.name);
        if (!pending) {
          pending = loader(document, resource.name).then(
            (info) => {
              cache.settled.set(resource.name, info);
              cache.loading.delete(resource.name);
            },
            () => {
              cache.settled.set(resource.name, FAILED_IMAGE);
              cache.loading.delete(resource.name);
            }
          );
          cache.loading.set(resource.name, pending);
        }
        return pending;
      },
    },
    label: {
      box(raw, request, ctx): InlineBox | undefined {
        if (!active(ctx.config, ctx.deterministic) || declines(raw)) return undefined;
        const document = env.document();
        if (!document) return undefined;
        if (ctx.securityLevel === 'stricter') {
          const state = ctx.state as State;
          if (!state.warnedStricter) ctx.warn(STRICTER_WARNING);
          state.warnedStricter = true;
          return undefined;
        }
        const { width, height, html, hasStyle } = measured(
          env,
          document,
          raw,
          request,
          ctx,
          imagesOf(document).settled
        );
        const { ascent, lineHeight } = request.metrics;
        return {
          width,
          height,
          // Centred on the line: a label taller than a line of text grows it evenly.
          baseline: ascent + Math.max(0, height - lineHeight) / 2,
          // Unwrapped labels without inline styles shrink monotonically with `font.size`; an
          // inline `style` can hold expressions like `width: calc(600px - 20em)` that grow as the
          // font shrinks, so those keep 1 px stepping.
          ...(!Number.isFinite(request.maxWidth) && !hasStyle && { monotone: true }),
          node: {
            tag: 'g',
            attrs: { class: PLACEHOLDER_CLASS },
            children: [
              { tag: 'rect', attrs: { width, height, fill: 'none' } },
              { tag: 'desc', children: [html] },
            ],
          },
        };
      },
    },
    postLayout(laidOut, ctx) {
      const s = ctx.state as State;
      s.postLayoutDone = true;
      releaseHost(s);
      return laidOut;
    },
    afterMount(el, _result, state) {
      const s = state as State;
      // Mount re-sanitizes placeholders after `render()` returned; do not append late warnings.
      s.collecting = false;
      // Without a sanitizer, this render boxed no label: there is nothing to swap.
      if (s.sanitize) env.mount(el, s.sanitize);
    },
  };
}
