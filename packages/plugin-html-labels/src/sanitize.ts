/**
 * The sanitizer of HTML labels (D694): DOMPurify with a fixed allow-list, always on. Everything
 * that enters the DOM goes through it, when a label is measured and again when it is mounted,
 * so a stored svg string is never trusted.
 *
 * Beyond DOMPurify's own checks:
 * - `href` passes core's link URL check (`checkUrl`, with `securityLevel` and `linkSchemes`) and
 *   `src` passes core's image URL check (`checkImageUrl`, allowing relative, `http`/`https`
 *   outside `stricter`, and raster `data:image/*` URLs, while always refusing `data:image/svg+xml`
 *   — D854), or the attribute goes.
 * - A `style` attribute is read through the browser's CSS parser, and a declaration goes when it
 *   positions the element or names something to load (`url(…)`): a label must not cover the
 *   page. The load check is best effort: it does not catch everything CSS can load (a `url(…)`
 *   reached through `var()`, for one), so the plugin is off under `stricter`.
 * - A link that opens a new window gets `rel="noopener noreferrer"`.
 */
import { checkImageUrl, checkUrl, type UrlOptions } from '@mermaid-js/core/svg';
import createDOMPurify from 'dompurify';
import { ALLOWED_TAGS } from './html.ts';

const ALLOWED_ATTR = [
  'align',
  'alt',
  'bgcolor',
  'border',
  'cellpadding',
  'cellspacing',
  'class',
  'color',
  'colspan',
  'datetime',
  'dir',
  'face',
  'height',
  'href',
  'lang',
  'rel',
  'rowspan',
  'size',
  'src',
  'style',
  'target',
  'title',
  'valign',
  'width',
];

/** Properties that take an element out of its label. */
const POSITIONING = new Set(['position', 'z-index', 'inset', 'top', 'right', 'bottom', 'left']);
// A value that loads something or runs something. The CSS parser has already resolved escapes.
const RE_LOADS = /url\(|image-set\(|image\(|expression\(|element\(/i;

/** Sanitizes label HTML into a fragment of `window`'s document. */
export type Sanitize = (html: string) => DocumentFragment;

/** Drops the declarations of `el`'s `style` attribute that position it or load something. */
function tidyStyle(el: Element): void {
  const style = (el as HTMLElement).style as CSSStyleDeclaration | undefined;
  if (!style) return el.removeAttribute('style');
  for (const name of [...style]) {
    if (POSITIONING.has(name) || RE_LOADS.test(style.getPropertyValue(name)))
      style.removeProperty(name);
  }
  if (style.length === 0) el.removeAttribute('style');
}

/** What decides which links and images a label keeps: the render's, as core reads them. */
export type LinkRules = Pick<UrlOptions, 'linkSchemes' | 'securityLevel' | 'warn'>;

/**
 * What the sanitizer does to each element after DOMPurify has filtered its attributes: drops a
 * link (`href`) or image source (`src`) the render's rules refuse, tidies its style, and keeps a
 * new browsing context from reaching back to the page.
 */
export function tidyAttributes(node: Element, links: LinkRules): void {
  const href = node.getAttribute('href');
  if (href !== null && checkUrl(href, links) === undefined) node.removeAttribute('href');
  const src = node.getAttribute('src');
  if (src !== null && checkImageUrl(src, links) === undefined) node.removeAttribute('src');
  if (node.hasAttribute('style')) tidyStyle(node);
  if (node.hasAttribute('target')) node.setAttribute('rel', 'noopener noreferrer');
}

/**
 * A sanitizer of its own for `window` (hooks are per instance, so the page's DOMPurify is not
 * changed), with the link rules of the render.
 */
export function createSanitizer(
  window: Window & typeof globalThis,
  links: LinkRules = {}
): Sanitize {
  const purify = createDOMPurify(window);
  purify.addHook('afterSanitizeAttributes', (node) => tidyAttributes(node, links));
  return (html) =>
    purify.sanitize(html, {
      ALLOWED_TAGS: [...ALLOWED_TAGS],
      ALLOWED_ATTR,
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: true,
      // Only what `checkUrl` then allows gets through; this keeps DOMPurify from dropping a
      // scheme the integrator listed.
      ALLOW_UNKNOWN_PROTOCOLS: true,
      RETURN_DOM_FRAGMENT: true,
    });
}
