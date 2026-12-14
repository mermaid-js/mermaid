// Inline SVG `<img>` and Markdown `![alt](url)` label parsing (D904, D907; gated by `imageLabels: true`).
// Turns images into measured `LabelBoxSpan` SVG `<image>` nodes checked with `checkImageUrl` (D854).
import { checkImageUrl } from '../svg/url.ts';
import type { LabelBoxSpan } from '../svg/writer.ts';
import { decodeEntities, decodeXmlEntities } from './entities.ts';
import { INLINE_LIMIT, MAX_BOXES, type ImageLabelConfig, type InlineSpans } from './inline.ts';
import { RE_ESCAPABLE, mdLinkAt, parseTagAttrs, tagEnd, type LineMarks } from './link-label.ts';
import type { FontKey, VerticalMetrics } from './measurer.ts';

const MAX_DIM = 4000;
const RE_IMG_START = /<img(?=[\s/>])/iy;
const RE_DIM = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/i;
// The start of a `data:` URI in an `<img>`'s `src` (#9282).
const RE_DATA_SRC = /\ssrc\s*=\s*(["']?)data:/i;
const RE_UNQUOTED_END = /[\s>]/g;
// A `data:` URI's header (`data:image/png;base64,`) is kept when its comma is this close.
const MAX_DATA_HEADER = 64;
const DATA_KEEP = 'data:'.length + 8;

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

/** Builds a per-label image context when `inline.image` is enabled. */
export function imageContext(
  inline: InlineSpans | undefined,
  font: FontKey,
  metrics: VerticalMetrics,
  boxes: number
): ImageLabelContext | undefined {
  return inline?.image ? { font, metrics, cfg: inline.image, warn: inline.warn, boxes } : undefined;
}

/** Result of reading an image at a line position: a box, fallback text, or nothing. */
export interface ImgTagResult {
  readonly next: number;
  readonly box?: LabelBoxSpan;
  readonly text?: string;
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

/**
 * Where the part of `raw`'s `src` to leave out when the tag is drawn as written starts and ends:
 * the payload of a `data:` URI, after its header. It has no break opportunity, so a label that
 * drew it was as wide as the URI (#9282).
 */
function dataPayload(raw: string): [from: number, to: number] | undefined {
  const m = RE_DATA_SRC.exec(raw);
  if (!m) return undefined;
  const value = m.index + m[0].length - 'data:'.length;
  const quote = m[1] as string;
  let end: number;
  if (quote) end = raw.indexOf(quote, value);
  else {
    RE_UNQUOTED_END.lastIndex = value;
    end = RE_UNQUOTED_END.exec(raw)?.index ?? raw.length;
    if (raw[end - 1] === '/' && end === raw.length - 1) end--;
  }
  if (end < 0) end = raw.length;
  const comma = raw.indexOf(',', value);
  const from =
    comma >= 0 && comma < end && comma - value < MAX_DATA_HEADER ? comma + 1 : value + DATA_KEEP;
  return from < end ? [from, end] : undefined;
}

/** `raw` with the payload of a `data:` URI in its `src` shortened to `…` (#9282). */
function shortened(raw: string): string {
  const cut = dataPayload(raw);
  return cut ? `${raw.slice(0, cut[0])}…${raw.slice(cut[1])}` : raw;
}

/**
 * An `<img>` drawn as written while `imageLabels` is off, when its `src` is a `data:` URI: `raw`
 * with the URI's payload shortened to `…` and its character references decoded, as the text
 * around it is. Any other `<img>` is left to be read as text (D801).
 */
function writtenImg(raw: string, next: number): ImgTagResult | undefined {
  const cut = dataPayload(raw);
  if (!cut) return undefined;
  const text = `${decodeEntities(raw.slice(0, cut[0]))}…${decodeEntities(raw.slice(cut[1]))}`;
  return { next, text };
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
  if (!ctx) return writtenImg(raw, next);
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
