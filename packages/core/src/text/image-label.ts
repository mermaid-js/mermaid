// Inline SVG `<img>` and Markdown `![alt](url)` label parsing (D904, D905; gated by `imageLabels: true`).
// Turns images into measured `LabelBoxSpan` SVG `<image>` nodes checked with `checkImageUrl` (D854).
import type { Attrs } from '../svg/types.ts';
import { checkImageUrl } from '../svg/url.ts';
import type { LabelBoxSpan } from '../svg/writer.ts';
import { decodeEntities } from './entities.ts';
import { INLINE_LIMIT, MAX_BOXES, type ImageLabelConfig, type InlineSpans } from './inline.ts';
import { RE_ESCAPABLE, mdLinkAt, parseTagAttrs, tagEnd, type LineMarks } from './link-label.ts';
import type { FontKey, VerticalMetrics } from './measurer.ts';

const MAX_DIM = 4000;
const RE_IMG_START = /<img(?=[\s/>])/iy;
const RE_DIM = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/i;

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

function imageSize(
  widthAttr: string | undefined,
  heightAttr: string | undefined,
  fontSize: number
): readonly [width: number, height: number] {
  const w = parseDim(widthAttr);
  const h = parseDim(heightAttr);
  if (w !== undefined && h !== undefined) return [w, h];
  const side = w ?? h ?? fontSize * 5;
  return [side, side];
}

function buildBox(
  raw: string,
  src: string,
  attrs: ImgAttrs,
  ctx: ImageLabelContext
): LabelBoxSpan | undefined {
  const href = checkImageUrl(src, { securityLevel: ctx.cfg.securityLevel, warn: ctx.warn });
  if (!href) return undefined;
  const [width, height] = imageSize(attrs.width, attrs.height, ctx.font.size);
  const baseline = ctx.metrics.ascent + (height - ctx.metrics.lineHeight) / 2;
  const svgAttrs: Attrs = {
    href,
    width,
    height,
    preserveAspectRatio: 'xMidYMid meet',
    'aria-label': attrs.alt || undefined,
  };
  return {
    kind: 'box',
    text: raw,
    width,
    height,
    baseline,
    node: attrs.title
      ? { tag: 'image', attrs: svgAttrs, children: [{ tag: 'title', children: [attrs.title] }] }
      : { tag: 'image', attrs: svgAttrs },
  };
}

function imgFromAttrs(
  raw: string,
  attrs: ImgAttrs,
  next: number,
  ctx: ImageLabelContext
): ImgTagResult {
  if (ctx.cfg.ascii) {
    ctx.warn(ASCII_IMAGE);
    return { next, text: attrs.alt || raw };
  }
  if (ctx.boxes >= MAX_BOXES) {
    ctx.warn(INLINE_LIMIT);
    return { next, text: raw };
  }
  const src = attrs.src?.trim();
  const box = src ? buildBox(raw, src, attrs, ctx) : undefined;
  if (!box) return { next, text: attrs.alt };
  ctx.boxes++;
  return { next, box };
}

/**
 * Parses an HTML `<img …>` tag starting at `at`, or returns `undefined` if none starts there.
 * In ASCII mode, emits `ASCII_DROPPED` and falls back to `alt` (or the raw tag). In SVG mode,
 * validates `src` via `checkImageUrl` and produces an inline `<image>` box or `alt` fallback.
 */
export function imgTagAt(
  source: string,
  at: number,
  marks: LineMarks,
  ctx: ImageLabelContext | undefined
): ImgTagResult | undefined {
  if (!ctx) return undefined;
  RE_IMG_START.lastIndex = at;
  if (!RE_IMG_START.test(source)) return undefined;
  const next = tagEnd(source, at, at + 4, marks);
  if (next < 0) return undefined;
  const raw = source.slice(at, next);
  const a = parseTagAttrs(raw.slice(4, raw.endsWith('/>') ? -2 : -1));
  return imgFromAttrs(
    raw,
    {
      src: a.src && decodeEntities(a.src, true),
      width: a.width,
      height: a.height,
      alt: a.alt && decodeEntities(a.alt, true),
      title: a.title && decodeEntities(a.title, true),
    },
    next,
    ctx
  );
}

/** Handles Markdown `![alt](url "title")` at `!` (`i`), leaving it literal when `img` is off. */
export function mdImageAt(
  source: string,
  i: number,
  marks: LineMarks,
  img: ImageLabelContext | undefined
): ImgTagResult | undefined {
  const found = mdLinkAt(source, i + 1, marks);
  if (!found) return undefined;
  const [label, dest, title, next] = found;
  const raw = source.slice(i, next);
  if (!img) return { next, text: raw };
  const alt =
    decodeEntities(label.replace(/\\(.)/g, (m, c: string) => (RE_ESCAPABLE.test(c) ? c : m))) ||
    undefined;
  return imgFromAttrs(raw, { src: dest, alt, title }, next, img);
}
