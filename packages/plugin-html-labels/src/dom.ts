/**
 * The DOM side of HTML labels: measuring a label while the diagram is laid out, and swapping
 * the placeholders of a mounted diagram for the HTML (D697). Only `index.ts` decides whether
 * there is a DOM to use.
 */
import { checkColor } from '@mermaid-js/core/svg';
import { Style, type FontKey, type StyleBits } from '@mermaid-js/core/text';
import type { Sanitize } from './sanitize.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
/** Default width of an image-only label in multiples of font size, matching v12 (`labelImageUtils`). */
const IMAGE_ONLY_EM_WIDTH = 5;

/** The class of a label's placeholder `<g>` in the svg, and of its HTML wrapper once mounted. */
export const PLACEHOLDER_CLASS = 'mermaid-html-label';
/** Added by a layout that clamped a placeholder's width so mount clips with a single-line ellipsis. */
export const CLIP_CLASS = 'mermaid-html-label-clip';
export const LABEL_CLASS = 'html-label';
/** A label to measure: its HTML and how it is set. */
export interface LabelSource {
  /** The label as HTML, not yet safe. */
  readonly html: string;
  readonly font: FontKey;
  /** The width the label wraps at, in px; `Infinity` for none. */
  readonly maxWidth: number;
  /**
   * The width the diagram widens the label's shape to, in px (D930). The label is laid out at
   * least this wide, up to `maxWidth`, as v12's were, so an image at `width: 100%` fills it.
   * Absent for none.
   */
  readonly minWidth?: number;
  /** The wrapper's classes: `html-label`, and v12's class for the label's role (D699). */
  readonly className: string;
  /** Base style bits for the label (`Style.Bold`, `Style.Italic`, etc.). */
  readonly style?: StyleBits;
}

/** A measured label: its size in px and the HTML to mount, wrapper included. */
export interface Measured {
  readonly width: number;
  readonly height: number;
  readonly html: string;
  /**
   * The elements the label's text became that draw nothing (#8989), outermost only: text shaped
   * like an allowed tag, such as `<table data>`, is read as that element and its words are lost.
   */
  readonly emptied?: readonly string[];
  /** True when the sanitized label holds an author-supplied inline `style` attribute. */
  readonly hasStyle?: boolean;
}

// Elements that draw without text or are meant to hold none (`wbr`), and table and ruby parts,
// whose empty cells and annotations are normal.
const DRAWS_EMPTY = new Set([
  'br',
  'hr',
  'img',
  'wbr',
  'col',
  'colgroup',
  'td',
  'th',
  'tr',
  'rp',
  'rt',
]);

const isEmpty = (el: Element): boolean =>
  el.textContent.trim() === '' && el.querySelector('img, br, hr') === null;

/** The outermost elements under `wrapper` that hold no text and no image (#8989). */
export function emptiedElements(wrapper: Element): string[] {
  const out: string[] = [];
  for (const el of wrapper.querySelectorAll('*')) {
    const name = el.tagName.toLowerCase();
    if (DRAWS_EMPTY.has(name) || !isEmpty(el)) continue;
    const parent = el.parentElement;
    if (parent === wrapper || (parent !== null && !isEmpty(parent))) out.push(name);
  }
  return out;
}

/** Outcome of preloading one image URL in a document (D858). */
export interface LoadedImage {
  readonly loaded: boolean;
  readonly naturalWidth: number;
  readonly naturalHeight: number;
}

/**
 * Preloads `url` in `document` and settles once the image has loaded (and decoded, when supported)
 * or failed, so a later synchronous `measure()` sees its dimensions instead of 0 × 0 (#1577).
 */
export function loadImage(document: Document, url: string): Promise<LoadedImage> {
  if (!url) return Promise.resolve({ loaded: false, naturalWidth: 0, naturalHeight: 0 });
  return new Promise((resolve) => {
    const img = document.createElement('img');
    let settled = false;
    const finish = (loaded: boolean): void => {
      if (settled) return;
      settled = true;
      resolve({
        loaded,
        naturalWidth: loaded ? img.naturalWidth : 0,
        naturalHeight: loaded ? img.naturalHeight : 0,
      });
    };
    const onLoad = (): void => {
      if (typeof img.decode === 'function') {
        img.decode().then(
          () => finish(true),
          () => finish(true)
        );
      } else {
        finish(true);
      }
    };
    img.addEventListener('load', onLoad, { once: true });
    img.addEventListener('error', () => finish(false), { once: true });
    img.src = url;
    if (img.complete && img.naturalWidth > 0) onLoad();
  });
}

/** Whether `node` holds any non-whitespace text outside `<img>` elements (as in v12). */
export function hasTextBesidesImages(node: Node): boolean {
  if (node.nodeType === TEXT_NODE) return (node.textContent ?? '').trim() !== '';
  if (node.nodeType !== ELEMENT_NODE) return false;
  if ((node as Element).tagName.toLowerCase() === 'img') return false;
  for (const child of node.childNodes) {
    if (hasTextBesidesImages(child)) return true;
  }
  return false;
}

/**
 * Centres `img` in its label, as the label's text is centred (D930): `display: flex` makes it a
 * block, which `text-align` does not move. An author's horizontal margin is kept, physical or
 * logical: a later `margin-left` would override `margin-inline-start` in left-to-right text.
 */
function centre(img: HTMLImageElement): void {
  const { style } = img;
  const { marginLeft, marginRight, marginInlineStart, marginInlineEnd } = style;
  if (marginLeft || marginRight || marginInlineStart || marginInlineEnd) return;
  style.marginLeft = 'auto';
  style.marginRight = 'auto';
}

/** Whether the author gave `img` an explicit width via attribute or inline style. */
function hasExplicitWidth(img: HTMLImageElement): boolean {
  return img.hasAttribute('width') || img.style.width !== '' || img.style.minWidth !== '';
}

/**
 * Applies v12's label image sizing to every `<img>` in `wrapper` (#1577): block flex layout,
 * `5 × fontSize` when the label is image-only (so an SVG without intrinsic width does not
 * collapse to 0), and `width: 100%` when there is text beside it — keeping any explicit width
 * the author set.
 */
export function styleLabelImages(wrapper: HTMLElement, fontSize: number): HTMLImageElement[] {
  const images = [...wrapper.querySelectorAll('img')];
  if (images.length === 0) return images;
  const imageOnly = !hasTextBesidesImages(wrapper);
  const defaultWidth = `${fontSize * IMAGE_ONLY_EM_WIDTH}px`;
  for (const img of images) {
    if (!img.style.display) img.style.display = 'flex';
    if (!img.style.flexDirection) img.style.flexDirection = 'column';
    centre(img);
    if (hasExplicitWidth(img)) continue;
    if (imageOnly) {
      if (img.style.maxWidth !== '') {
        // Respect an author's `max-width` while still giving a viewBox-only SVG a non-zero width.
        img.style.width = defaultWidth;
      } else {
        img.style.minWidth = defaultWidth;
        img.style.maxWidth = defaultWidth;
      }
    } else {
      img.style.width = '100%';
    }
  }
  return images;
}

/** Scales a missing `width` or `height` attribute proportionally from the authored one. */
function scaleMissingAttr(
  img: HTMLImageElement,
  given: 'width' | 'height',
  missing: 'width' | 'height',
  ratio: number
): void {
  const n = Number.parseFloat(String(img.getAttribute(given)));
  if (Number.isFinite(n) && n > 0) img.setAttribute(missing, String(Math.round(n * ratio)));
  if (!img.style[missing]) img.style[missing] = 'auto';
}

function stampIntrinsicSize(img: HTMLImageElement, nw: number, nh: number): void {
  img.setAttribute('width', String(nw));
  img.setAttribute('height', String(nh));
  if (!img.style.height) img.style.height = 'auto';
}

function stampMissingSide(img: HTMLImageElement, nw: number, nh: number): void {
  const hadWidth = img.hasAttribute('width');
  if (hadWidth === img.hasAttribute('height')) return;
  const [given, missing, ratio] = hadWidth
    ? (['width', 'height', nh / nw] as const)
    : (['height', 'width', nw / nh] as const);
  scaleMissingAttr(img, given, missing, ratio);
}

/** Applies the cached dimensions or failure fallback to an unloaded `<img>` while measuring. */
function applyIntrinsicSize(img: HTMLImageElement, info: LoadedImage): void {
  if (!info.loaded) {
    measureFailedImage(img);
    return;
  }
  const { naturalWidth: nw, naturalHeight: nh } = info;
  if (!(nw > 0 && nh > 0)) return;
  if (!img.style.aspectRatio) img.style.aspectRatio = `${nw} / ${nh}`;
  if (!img.hasAttribute('width') && !img.hasAttribute('height')) {
    stampIntrinsicSize(img, nw, nh);
    return;
  }
  stampMissingSide(img, nw, nh);
}

// A fresh element can still have zero height while the browser schedules its error
// event. Reserve the broken-image icon or a line of alt text during measurement
// only. An explicit empty alt hides the icon (#9223).
function measureFailedImage(img: HTMLImageElement): void {
  const { style } = img;
  const alt = img.getAttribute('alt');
  if (alt === '' || img.hasAttribute('height')) return;
  if (style.height && style.height !== 'auto') return;
  if (style.minHeight && style.minHeight !== 'auto') return;
  style.minHeight = alt ? 'max(16px, 1lh)' : '16px';
}

function applyImageFromCache(
  img: HTMLImageElement,
  loadedImages: ReadonlyMap<string, LoadedImage>
): void {
  if (img.complete && img.naturalWidth > 0) return;
  const src = img.getAttribute('src');
  if (src === null) return;
  const info = loadedImages.get(src);
  if (info) applyIntrinsicSize(img, info);
}

/**
 * Supplies cached intrinsic dimensions to an `<img>` whose fresh element has not decoded
 * synchronously (e.g. `Cache-Control: no-store`), only while measuring its bounding box.
 */
export function applyCachedIntrinsicSize(
  images: readonly HTMLImageElement[],
  loadedImages: ReadonlyMap<string, LoadedImage> | undefined
): void {
  if (!loadedImages?.size) return;
  for (const img of images) applyImageFromCache(img, loadedImages);
}

/** Creates an out-of-flow, invisible measurement host attached to `document.body`. */
export function createMeasureHost(document: Document): HTMLElement {
  // Out of flow and unseen, but laid out: `display: none` would measure nothing.
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;width:max-content';
  document.body.append(host);
  return host;
}

/**
 * The least width of a label's wrapper in px, `undefined` for none: its `minWidth`, but never
 * more than its `maxWidth`. CSS lets `min-width` win over `max-width`; v12 set `width` under its
 * `max-width`, so `wrappingWidth` still capped a label that `minNodeWidth` widened (D930).
 */
function leastWidth(minWidth: number | undefined, maxWidth: number): number | undefined {
  if (minWidth === undefined || !Number.isFinite(minWidth)) return undefined;
  const least = Math.min(minWidth, maxWidth);
  return least > 0 ? least : undefined;
}

/** Applies the font and base `StyleBits` to the label wrapper before measurement. */
function applyTextStyle(style: CSSStyleDeclaration, font: FontKey, bits: StyleBits): void {
  style.fontFamily = bits & Style.Mono ? 'monospace' : font.family;
  style.fontSize = `${font.size}px`;
  style.fontWeight = bits & Style.Bold ? 'bold' : String(font.weight);
  if (bits & Style.Italic) style.fontStyle = 'italic';
  const dec: string[] = [];
  if (bits & Style.Underline) dec.push('underline');
  if (bits & Style.Strike) dec.push('line-through');
  if (dec.length > 0) style.textDecoration = dec.join(' ');
}

/**
 * Lays `label` out in `document` as the mounted label will be: in a wrapper with the label's
 * font, centred, wrapped at its `maxWidth`, with a word wider than that kept whole as v12's HTML
 * labels kept it (#649). The wrapper's own HTML is what is mounted. When `sharedHost` is given,
 * it is reused across calls instead of appending and removing a fresh host on `document.body`.
 */
export function measure(
  document: Document,
  sanitize: Sanitize,
  label: LabelSource,
  loadedImages?: ReadonlyMap<string, LoadedImage>,
  sharedHost?: HTMLElement
): Measured {
  const { font, maxWidth, minWidth, style: bits = 0 } = label;
  const wrapper = document.createElement('div');
  wrapper.className = label.className;
  const { style } = wrapper;
  style.display = 'inline-block';
  style.boxSizing = 'border-box';
  style.textAlign = 'center';
  style.lineHeight = '1.5';
  style.whiteSpace = 'normal';
  applyTextStyle(style, font, bits);
  if (Number.isFinite(maxWidth)) style.maxWidth = `${maxWidth}px`;
  const least = leastWidth(minWidth, maxWidth);
  if (least !== undefined) style.minWidth = `${least}px`;
  wrapper.append(sanitize(label.html));
  // Check before `styleLabelImages`, which writes inline styles onto `<img>` elements.
  const hasStyle = wrapper.querySelectorAll('[style]').length > 0;
  const images = styleLabelImages(wrapper, font.size);
  const emptied = emptiedElements(wrapper);
  const html = wrapper.outerHTML;
  const host = sharedHost ?? createMeasureHost(document);
  host.append(wrapper);
  try {
    applyCachedIntrinsicSize(images, loadedImages);
    const box = wrapper.getBoundingClientRect();
    return {
      // A word wider than `maxWidth` overflows the wrapper: the label is as wide as the word.
      width: Math.ceil(Math.max(box.width, wrapper.scrollWidth)),
      height: Math.ceil(box.height),
      html,
      ...(emptied.length > 0 && { emptied }),
      ...(hasStyle && { hasStyle: true }),
    };
  } finally {
    if (sharedHost) wrapper.remove();
    else host.remove();
  }
}

interface LabelTarget {
  readonly g: Element;
  readonly wrapper: HTMLElement;
}

type ThemeFills = Map<Element, { paint: string; variable: string; labels: LabelTarget[] }>;

/** A page rule such as fill: inherit can make an outer attribute supply the label's colour. */
function collectThemeFills(root: Element, label: LabelTarget, sources: ThemeFills): void {
  let source = label.g.closest('[fill]');
  while (source && root.contains(source)) {
    const paint = source.getAttribute('fill');
    const variable = paint && /^var\(\s*(--[\w-]+)\s*[,)]/.exec(paint)?.[1];
    if (paint && variable && checkColor(paint)) {
      const group = sources.get(source);
      if (group) group.labels.push(label);
      else sources.set(source, { paint, variable, labels: [label] });
    }
    source = source.parentElement?.closest('[fill]') ?? null;
  }
}

function probeThemeFills(view: Window, sources: ThemeFills): Map<HTMLElement, string> {
  const themed = new Map<HTMLElement, string>();
  for (const [source, { paint, variable, labels }] of sources) {
    // A zero-duration effect changes only this variable, leaving selectors on [fill] and
    // [style] intact. Cancel it before painting or probing another (possibly nested) source.
    if (typeof source.animate !== 'function') continue;
    const probe = source.animate({ [variable]: ['none', 'none'] }, { fill: 'both' });
    try {
      for (const { g, wrapper } of labels) {
        if (view.getComputedStyle(g).fill === 'none') themed.set(wrapper, paint);
      }
    } finally {
      probe.cancel();
    }
  }
  return themed;
}

/** Keep a theme reference live only when its presentation attribute controls the fill (R-THEME-3). */
function applyThemeColors(view: Window, themed: Map<HTMLElement, string>): void {
  const fallback = new Map<HTMLElement, string>();
  try {
    for (const [wrapper, paint] of themed) {
      fallback.set(wrapper, wrapper.style.color);
      wrapper.style.color = paint;
    }
    // Keep all fallbacks until every style read succeeds, including the wrapper checks.
    const matches = [...themed.keys()].filter(
      (wrapper) => view.getComputedStyle(wrapper).color === fallback.get(wrapper)
    );
    for (const wrapper of matches) fallback.delete(wrapper);
  } finally {
    for (const [wrapper, color] of fallback) wrapper.style.color = color;
  }
}

/** Allowed block-level text containers that need ellipsis styles alongside the wrapper when clipped. */
const CLIP_BLOCKS =
  'blockquote, caption, center, dd, div, dt, figcaption, figure, h1, h2, h3, h4, h5, h6, li, p, pre';

function applyEllipsis(el: HTMLElement): void {
  el.style.maxWidth = '100%';
  el.style.whiteSpace = 'nowrap';
  el.style.overflow = 'hidden';
  el.style.textOverflow = 'ellipsis';
}

function clipWrapper(wrapper: HTMLElement): void {
  applyEllipsis(wrapper);
  if (typeof wrapper.querySelectorAll !== 'function') return;
  for (const block of wrapper.querySelectorAll<HTMLElement>(CLIP_BLOCKS)) {
    applyEllipsis(block);
  }
}

function prepareLabel(g: Element, sanitize: Sanitize, document: Document) {
  const rect = g.querySelector(':scope > rect');
  const desc = g.querySelector(':scope > desc');
  if (!rect || !desc) return;
  const content = sanitize(desc.textContent);
  const wrapper = content.firstElementChild as HTMLElement | null;
  if (wrapper) {
    // The <foreignObject> inherits the page's font and line height. An inline-block on the
    // baseline of a line taller than the label's would drop, and its bottom be clipped (#9341).
    wrapper.style.verticalAlign = 'top';
    if (g.classList.contains(CLIP_CLASS)) clipWrapper(wrapper);
  }
  const holder = document.createElementNS(SVG_NS, 'foreignObject');
  holder.setAttribute('width', rect.getAttribute('width') ?? '0');
  holder.setAttribute('height', rect.getAttribute('height') ?? '0');
  holder.append(content);
  return { g, holder, wrapper };
}

/**
 * Swaps every label placeholder under `root` for its HTML, sanitized again, in a
 * `<foreignObject>` of the placeholder's size. A placeholder already swapped is left alone, so
 * mounting twice changes nothing. Returns how many it swapped.
 */
export function mountLabels(root: Element, sanitize: Sanitize): number {
  const document = root.ownerDocument;
  const view = document.defaultView;
  if (!view) return 0;
  // Sanitizing a later label can call the host's warning handler and change an earlier fill.
  const prepared = [];
  for (const g of root.querySelectorAll(`g.${PLACEHOLDER_CLASS}`)) {
    const label = prepareLabel(g, sanitize, document);
    if (label) prepared.push(label);
  }
  let ready = 0;
  const sources: ThemeFills = new Map();
  let themed;
  try {
    // Page selectors can depend on the original <rect> and <desc>. Keep them in place
    // until both the computed colours and their sources have been read.
    for (const { g, wrapper } of prepared) {
      if (wrapper) {
        const fill = view.getComputedStyle(g).fill;
        if (fill && fill !== 'none' && !fill.startsWith('url(')) {
          wrapper.style.color = fill;
          collectThemeFills(root, { g, wrapper }, sources);
        }
      }
      ready++;
    }
    themed = probeThemeFills(view, sources);
  } finally {
    // On failure, mount only the completed labels, already carrying their fallback colours.
    for (const { g, holder } of prepared.slice(0, ready)) g.replaceChildren(holder);
  }
  applyThemeColors(view, themed);
  return ready;
}
