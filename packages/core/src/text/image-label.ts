// Inline SVG `<img>` and Markdown `![alt](url)` label parsing (D904, D907; gated by `imageLabels: true`).
// Turns images into measured `LabelBoxSpan` SVG `<image>` nodes checked with `checkImageUrl` (D854).
import { checkImageUrl } from '../svg/url.ts';
import type { LabelBoxSpan } from '../svg/writer.ts';
import { decodeEntities, decodeXmlEntities, entityAt } from './entities.ts';
import { INLINE_LIMIT, MAX_BOXES, type ImageLabelConfig, type InlineSpans } from './inline.ts';
import {
  RE_ATTR,
  RE_ESCAPABLE,
  mdLinkAt,
  parseTagAttrs,
  tagEnd,
  type LineMarks,
} from './link-label.ts';
import type { FontKey, VerticalMetrics } from './measurer.ts';

const MAX_DIM = 4000;
const RE_IMG_START = /<img(?=[\s/>])/iy;
const RE_DIM = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/i;
// A `data:` URI's header, which is kept when the URI is drawn as written (#9282, D934).
const RE_DATA_HEAD = /^\s*data:(?:[^,]{0,64},)?/i;

const ASCII_IMAGE = {
  code: 'ASCII_DROPPED',
  feature: 'image',
  message: 'Text output has no images (<img>): shown as alt text or as written.',
} as const;

interface ImgAttrs {
  src?: string;
  width?: string;
  height?: string;
  alt?: string;
  title?: string;
}

/** Context passed from `layoutLabel` to image scanners when `imageLabels: true`. */
export interface ImageLabelContext {
  readonly font: FontKey;
  readonly metrics: VerticalMetrics;
  readonly cfg: ImageLabelConfig;
  readonly warn: InlineSpans['warn'];
  boxes: number;
}

/** Builds a per-label image context when `inline.image` is enabled and `src` may hold an image. */
export function imageContext(
  inline: InlineSpans | undefined,
  font: FontKey,
  metrics: VerticalMetrics,
  boxes: number,
  src: string,
  markdown: boolean
): ImageLabelContext | undefined {
  return inline?.image && ((markdown && src.includes('![')) || /<img[\s/>]/i.test(src))
    ? { font, metrics, cfg: inline.image, warn: inline.warn, boxes }
    : undefined;
}

/** Result of reading an image at a line position: a box, fallback text, or nothing. */
export interface ImgTagResult {
  readonly next: number;
  readonly box?: LabelBoxSpan;
  readonly text?: string;
  /** A span of the source drawn as `…`, and the tag's end: the tag is drawn as written (D934). */
  readonly cut?: readonly [number, number, number];
}

function parseDim(raw = ''): number | undefined {
  const n = Number(RE_DIM.exec(raw)?.[1]);
  return n > 0 && n <= MAX_DIM ? n : undefined;
}

function makeImageBox(
  raw: string,
  href: NonNullable<ReturnType<typeof checkImageUrl>>,
  attrs: ImgAttrs,
  ctx: ImageLabelContext
): LabelBoxSpan {
  const w = parseDim(attrs.width);
  const h = parseDim(attrs.height);
  const side = w ?? h ?? ctx.font.size * 5;
  const width = w ?? side;
  const height = h ?? side;
  return {
    kind: 'box',
    text: raw,
    width,
    height,
    baseline: ctx.metrics.ascent + (height - ctx.metrics.lineHeight) / 2,
    node: {
      tag: 'image',
      attrs: {
        href,
        width,
        height,
        preserveAspectRatio: 'xMidYMid meet',
        'aria-label': attrs.alt || undefined,
      },
      children: attrs.title ? [{ tag: 'title', children: [attrs.title] }] : undefined,
    },
  };
}

/** The index in `source` past the first `n` characters drawn from `from`, references decoded. */
function pastDrawn(source: string, from: number, n: number): number {
  let at = from;
  for (let drawn = 0; drawn < n && at < source.length; ) {
    const entity = source[at] === '&' ? entityAt(source, at) : undefined;
    drawn += entity ? entity[0].length : 1;
    at += entity ? entity[1] : 1;
  }
  return at;
}

/**
 * The span of `raw`, an `<img>` tag, that holds the payload of a `data:` URI in its `src` (the
 * first one with a value, as `parseTagAttrs` reads it), read with its character references
 * decoded. The payload has no break opportunity, so a label that drew it was as wide as the URI
 * (#9282, D934).
 */
function payloadOf(raw: string): readonly [number, number] | undefined {
  // `<img` reads as an attribute with no value, which is passed over.
  for (const m of raw.slice(0, raw.endsWith('/>') ? -2 : -1).matchAll(RE_ATTR)) {
    const value = m[2] ?? m[3] ?? m[4];
    if (value === undefined || (m[1] as string).toLowerCase() !== 'src') continue;
    const head = RE_DATA_HEAD.exec(decodeEntities(value))?.[0].length;
    if (head === undefined) return undefined;
    // The value ends its match, or the match but its closing quote.
    const at = m.index + m[0].lastIndexOf(value);
    const from = pastDrawn(raw, at, head);
    return from < at + value.length ? [from, at + value.length] : undefined;
  }
  return undefined;
}

/** `raw` with the payload of its `data:` URI drawn as `…`; a Markdown image is kept as written. */
function shortened(raw: string): string {
  const cut = raw.startsWith('<') ? payloadOf(raw) : undefined;
  return cut ? `${raw.slice(0, cut[0])}…${raw.slice(cut[1])}` : raw;
}

function imgFromAttrs(
  raw: string,
  attrs: ImgAttrs,
  next: number,
  ctx: ImageLabelContext
): ImgTagResult {
  if (ctx.cfg.ascii) {
    ctx.warn(ASCII_IMAGE);
    return { next, text: attrs.alt || shortened(raw) };
  }
  if (ctx.boxes >= MAX_BOXES) {
    ctx.warn(INLINE_LIMIT);
    return { next, text: shortened(raw) };
  }
  const src = attrs.src?.trim();
  const href = src ? checkImageUrl(src, { ...ctx.cfg, warn: ctx.warn }) : undefined;
  if (!href) return { next, text: attrs.alt };
  ctx.boxes++;
  return { next, box: makeImageBox(raw, href, attrs, ctx) };
}

/**
 * Parses an HTML `<img …>` tag starting at `at`, or returns `undefined` if none starts there.
 * Without `ctx` (`imageLabels` off), only an `<img>` with a `data:` URI is read, to shorten the
 * URI in the text drawn (#9282). In ASCII mode, emits `ASCII_DROPPED` and falls back to `alt`
 * (or the raw tag). In SVG mode, validates `src` via `checkImageUrl` and produces an inline
 * `<image>` box or `alt` fallback.
 */
export function imgTagAt(
  source: string,
  at: number,
  marks: LineMarks,
  ctx: ImageLabelContext | undefined
): ImgTagResult | undefined {
  RE_IMG_START.lastIndex = at;
  const next = RE_IMG_START.test(source) ? tagEnd(source, at, at + 4, marks) : -1;
  if (next < 0) return undefined;
  const raw = source.slice(at, next);
  if (!ctx) {
    // Drawn as written (D801), but for a `data:` URI's payload, which the scanner skips.
    const cut = payloadOf(raw);
    return cut && { next: 0, cut: [at + cut[0], at + cut[1], next] };
  }
  const a = parseTagAttrs(raw.slice(4, raw.endsWith('/>') ? -2 : -1));
  const dec = (v: string | undefined): string | undefined => v && decodeXmlEntities(v);
  return imgFromAttrs(
    raw,
    { src: dec(a.src), width: a.width, height: a.height, alt: dec(a.alt), title: dec(a.title) },
    next,
    ctx
  );
}

/** Handles Markdown `![alt](url "title")` at `!` (`i`), returning `undefined` when `img` is off. */
export function mdImageAt(
  source: string,
  i: number,
  marks: LineMarks,
  img: ImageLabelContext | undefined
): ImgTagResult | undefined {
  const found = img && mdLinkAt(source, i + 1, marks);
  if (!found) return undefined;
  const [label, dest, title, next] = found;
  const alt =
    decodeEntities(label.replace(/\\(.)/g, (m, c: string) => (RE_ESCAPABLE.test(c) ? c : m))) ||
    undefined;
  return imgFromAttrs(source.slice(i, next), { src: dest, alt, title }, next, img);
}
