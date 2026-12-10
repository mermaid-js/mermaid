// Inline SVG `<img>` label parsing (PoC, gated by `imageLabels: true`). Turns HTML `<img …>`
// tags into measured `LabelBoxSpan` SVG `<image>` nodes validated through `checkImageUrl` (D854).
import type { Attrs } from '../svg/types.ts';
import { checkImageUrl } from '../svg/url.ts';
import type { LabelBoxSpan } from '../svg/writer.ts';
import { decodeEntities } from './entities.ts';
import type { ImageLabelConfig, InlineSpans } from './inline.ts';
import {
  RE_ATTR,
  bracketsOf,
  lastParenOf,
  mdLinkAt,
  tagEnd,
  unescapeAlt,
  type LineMarks,
} from './link-label.ts';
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

/** Context passed from `layoutLabel` to `imgTagAt` when `imageLabels: true`. */
export interface ImageLabelContext {
  readonly font: FontKey;
  readonly metrics: VerticalMetrics;
  readonly cfg: ImageLabelConfig;
  readonly warn: InlineSpans['warn'];
  readonly onBox: () => void;
}

/** Builds a per-label image context when `inline.image` is enabled. */
export function imageContext(
  inline: InlineSpans | undefined,
  font: FontKey,
  metrics: VerticalMetrics,
  onBox: () => void
): ImageLabelContext | undefined {
  return inline?.image ? { font, metrics, cfg: inline.image, warn: inline.warn, onBox } : undefined;
}

/** Result of reading an `<img>` tag at a line position: a box, fallback text, or nothing. */
export interface ImgTagResult {
  readonly next: number;
  readonly box?: LabelBoxSpan;
  readonly text?: string;
}

function setAttr(out: ImgAttrs, name: string, raw: string): void {
  const k = name.toLowerCase();
  if (k === 'src' || k === 'alt') out[k] ??= decodeEntities(raw);
  else if (k === 'width' || k === 'height') out[k] ??= raw;
}

function parseImgAttrs(attrs: string): ImgAttrs {
  const out: ImgAttrs = {};
  for (const m of attrs.matchAll(RE_ATTR)) {
    const raw = m[2] ?? m[3] ?? m[4];
    if (raw !== undefined) setAttr(out, m[1] as string, raw);
  }
  return out;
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
  const src = attrs.src?.trim();
  if (!src) return { next, text: attrs.alt };
  const box = buildBox(raw, src, attrs, ctx);
  return box ? { next, box } : { next, text: attrs.alt };
}

/**
 * Parses an HTML `<img …>` tag starting at `at`, or returns `undefined` if none starts there.
 * In ASCII mode, emits `ASCII_DROPPED` and falls back to `alt` (or the raw tag). In SVG mode,
 * validates `src` via `checkImageUrl` and produces an inline `<image>` box or `alt` fallback.
 */
export function imgTagAt(
  source: string,
  at: number,
  ctx: ImageLabelContext,
  lastGt = source.lastIndexOf('>')
): ImgTagResult | undefined {
  RE_IMG_START.lastIndex = at;
  if (!RE_IMG_START.test(source)) return undefined;
  const next = tagEnd(source, at, at + 4, lastGt);
  if (next < 0) return undefined;
  const raw = source.slice(at, next);
  const attrs = parseImgAttrs(raw.slice(4, raw.endsWith('/>') ? -2 : -1));
  return imgFromAttrs(raw, attrs, next, ctx);
}

/** Handles Markdown `![alt](url "title")` at `!` (`i`), leaving it literal when `img` is off. */
export function mdImageAt(
  source: string,
  i: number,
  marks: LineMarks,
  img: ImageLabelContext | undefined
): ImgTagResult | undefined {
  const found = mdLinkAt(source, i + 1, bracketsOf(source, marks), lastParenOf(source, marks));
  if (!found) return undefined;
  const raw = source.slice(i, found.next);
  if (!img) return { next: found.next, text: raw };
  const alt = unescapeAlt(found.label);
  return imgFromAttrs(raw, { src: found.dest, alt, title: found.title }, found.next, img);
}
