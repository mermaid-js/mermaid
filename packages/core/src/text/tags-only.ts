// A subpath of its own, which only the diagrams with such labels load (D557): core's index does
// not re-export it, so it stays outside the core closure (R-PERF-8).
import type { InlineSpans } from './inline.ts';

const DISABLED: InlineSpans = Object.freeze({
  extract: () => undefined,
  notRendered: () => false,
  warn: () => undefined,
  scratch: Object.freeze({}),
  image: undefined,
  link: undefined,
});

/**
 * `inline` for a label that draws no inline boxes, images or links, such as a title: it finds no
 * span, disables inline images and links, and keeps the render's whole-label provider (D695) and
 * warnings. Returns a disabled `InlineSpans` when `inline` is `undefined`.
 */
export const tagsOnly = (inline: InlineSpans | undefined): InlineSpans =>
  inline ? { ...inline, extract: () => undefined, image: undefined, link: undefined } : DISABLED;
