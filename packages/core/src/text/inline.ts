// Inline boxes in labels (DESIGN §5.3, D177): an extension registers a provider for a delimiter
// pair or a pattern (D293), and label layout hands it each span, which comes back as a measured
// box drawn on the line's baseline. Math (`$$…$$`) is the first user; icons (`fa:fa-car`) the next.
import type { Resource } from '../pipeline/errors.ts';
import type { IconPacks } from '../pipeline/icon-packs.ts';
import type { SecurityLevel } from '../svg/url-policy.ts';
import type { InlineBox, LabelBoxSpan } from '../svg/writer.ts';
import type { LabelMarkup, LabelRole } from './label.ts';
import type { FontKey, Measurer, StyleBits, VerticalMetrics } from './measurer.ts';

/** What a provider gets with each span: the label's font and how to size against it. */
export interface InlineRequest {
  readonly font: FontKey;
  readonly measurer: Measurer;
  /** `measurer.metrics(font)`. */
  readonly metrics: VerticalMetrics;
  /** One ex in px. The tables carry no x-height, so this is half the font size (the MathJax default). */
  readonly ex: number;
  /**
   * The render's warnings, for a provider that declines a span it cannot draw (bad TeX), so the
   * span shown as written is not silent. As {@link InlineSpans.warn}: once per render.
   */
  readonly warn: Warn;
  /** The render's icon packs (D294), read-only, for a provider that draws icons. */
  readonly iconPacks?: IconPacks;
  /** The render's scratch ({@link InlineSpans.scratch}). */
  readonly scratch: Record<string, unknown>;
  /**
   * What this render is drawn without, because it has not loaded: the resources its one
   * `PLACEHOLDER` warning names (D655). A provider whose engine is among them returns `undefined`
   * without a warning of its own, since the render already said so. Empty otherwise.
   */
  readonly standIns: readonly Resource[];
}

/**
 * Boxes for one kind of span: a delimiter pair ({@link InlinePairProvider}) or a pattern
 * ({@link InlinePatternProvider}). Registered synchronously (an extension's `inline`); `box` runs
 * during layout, so it is synchronous too. A provider whose engine loads later returns
 * `undefined` until it has loaded (the span is then drawn as written); its extension asks for
 * the engine as a resource, so `prepare()` loads it first (R-API-2). Of every provider's next
 * span, the one that starts first wins; on a tie, the first registered.
 */
export type InlineProvider = InlinePairProvider | InlinePatternProvider;

/** Boxes for a delimiter pair (`$$…$$`). */
export interface InlinePairProvider {
  readonly open: string;
  readonly close: string;
  readonly pattern?: undefined;
  /** Lays out `source`, the text between the delimiters, or declines with `undefined`. */
  box(source: string, request: InlineRequest): InlineBox | undefined;
}

/**
 * Boxes for every match of a pattern (`fa:fa-car`, D293). Its flags are kept except `g`, `y` and
 * `m`; an empty match is no span.
 */
export interface InlinePatternProvider {
  readonly pattern: RegExp;
  readonly open?: undefined;
  readonly close?: undefined;
  /** Lays out `source`, the whole match, or declines with `undefined`. */
  box(source: string, request: InlineRequest): InlineBox | undefined;
}

/**
 * What a whole-label provider gets with each label (D695): the inline request, how the label
 * wraps and what it names (D699).
 */
export interface LabelRequest extends InlineRequest {
  /** The width the label wraps at, in px; `Infinity` for a label that wraps only where it says. */
  readonly maxWidth: number;
  /** The label's mode (D562). */
  readonly markup: LabelMarkup;
  /**
   * What the label names in its diagram (D699): `LabelOptions.role`, when the diagram set it.
   * `undefined` says nothing about the label.
   */
  readonly role?: LabelRole;
  /**
   * The width the diagram widens the label's shape to, in px, when the label is narrower:
   * `LabelOptions.minWidth`, when the diagram set it (D930). A provider whose content is sized
   * against the label, such as an HTML image at `width: 100%`, lays the label out at least this
   * wide, as v12's HTML labels were. `undefined` asks for no minimum.
   */
  readonly minWidth?: number;
  /**
   * Style bits every run starts from (`LabelOptions.style`, e.g. `Style.Bold | Style.Italic`).
   * Absent or 0 for plain text.
   */
  readonly style?: StyleBits;
}

/** How label layout asks {@link InlineSpans.label} for a whole label: the request's own fields. */
export type LabelHow = Pick<LabelRequest, 'maxWidth' | 'markup' | 'role' | 'minWidth' | 'style'>;

/** One render's whole-label providers as one function: the first box, or `undefined`. */
export type LabelBoxer = (raw: string, request: LabelRequest) => InlineBox | undefined;

/** What {@link InlineSpans.extract} and {@link InlineSpans.label} give label layout. */
export interface LabelBoxes {
  readonly source: string;
  readonly boxes: readonly LabelBoxSpan[];
}

/** A warning sink, as `RenderContext.warn`. */
type Warn = (warning: {
  readonly code: string;
  readonly message: string;
  readonly feature?: string;
}) => void;

/** Settings for inline SVG `<img>` labels when `imageLabels: true`. */
export interface ImageLabelConfig {
  readonly securityLevel: SecurityLevel;
  readonly ascii: boolean;
}

/** Settings for inline SVG `<a>` / Markdown links in labels. */
export interface LinkLabelConfig {
  readonly securityLevel: SecurityLevel;
  readonly linkSchemes?: readonly string[];
  readonly ascii: boolean;
}

/** Options configuring inline images and links on {@link inlineSpans}. */
export interface InlineLabelOptions {
  readonly image?: SecurityLevel;
  readonly securityLevel?: SecurityLevel;
  readonly linkSchemes?: readonly string[];
}

/** One render's providers and its once-per-render warnings, for `LabelOptions.inline`. */
export interface InlineSpans {
  /**
   * Replaces each span a provider boxes with a placeholder character (U+FDD0 + its index) and
   * returns the boxes, or `undefined` when the label has none.
   */
  extract(raw: string, font: FontKey, measurer: Measurer): LabelBoxes | undefined;
  /**
   * The whole label as one box (D695), when {@link InlineSpans.boxer} is set and boxes it: the
   * source is then one placeholder character. Label layout asks this before `extract`. Text
   * output and a label that holds a placeholder character get `undefined`. Optional, so spans
   * made by hand (a test's) need not have it.
   */
  label?(raw: string, font: FontKey, measurer: Measurer, how: LabelHow): LabelBoxes | undefined;
  /** The render's whole-label providers (D695). The hook run sets it when an extension has one. */
  boxer?: LabelBoxer;
  /**
   * Whether this render has warned that `feature`'s spans (`'math'`, `'icon'`) are not drawn: its
   * not-rendered warning (`MATH_NOT_RENDERED`, `ICON_NOT_RENDERED`, from core or a provider) or
   * `ASCII_DROPPED`. Not set by a provider's other warnings (`MATH_ERROR`) or the API's
   * `PLACEHOLDER`.
   */
  notRendered(feature: string): boolean;
  /**
   * The render's warnings as providers get them (`InlineRequest.warn`, `GlyphRequest.warn`): a
   * feature's not-rendered code (`ICON_NOT_RENDERED`) once per render (D291), any other code and
   * message once per render.
   */
  readonly warn: Warn;
  /**
   * One render's scratch object, the same in every `InlineRequest` and `GlyphRequest` of the
   * render and in its hooks (`ctx.inline.scratch`): what providers note for a `postRender` hook,
   * so an extension keeps no module state. Every extension shares it: key it by extension id.
   */
  readonly scratch: Record<string, unknown>;
  /** Set when `imageLabels: true`: enables inline SVG `<img>` parsing in `layoutLabel`. */
  readonly image?: ImageLabelConfig;
  /** Enabled by default; `tagsOnly` clears it to keep links out of titles. */
  readonly link?: LinkLabelConfig;
}

/** What core finds spans by: a delimiter pair or a pattern, as providers have them. */
interface Spans {
  readonly open?: string;
  readonly close?: string;
  readonly pattern?: RegExp;
}

/**
 * A feature core knows: its spans, the `warning` a label gives for a span no provider's span
 * covers, and the `ASCII_DROPPED` warning text output gives instead (D179).
 */
interface Feature extends Spans {
  readonly warning: { readonly code: string; readonly message: string };
  readonly ascii: {
    readonly code: 'ASCII_DROPPED';
    readonly feature: string;
    readonly message: string;
  };
}

/**
 * Spans core knows a feature for. A span is claimed when a provider's span covers it, so with an
 * icons extension core is quiet and the extension warns about icons it cannot draw (D291).
 */
const FEATURES: readonly Feature[] = [
  {
    open: '$$',
    close: '$$',
    warning: {
      code: 'MATH_NOT_RENDERED',
      message:
        'Math ($$…$$) is not rendered without a math extension: the TeX is shown as written.',
    },
    ascii: {
      code: 'ASCII_DROPPED',
      feature: 'math',
      message: 'Text output has no math ($$…$$): the TeX is shown as written.',
    },
  },
  {
    // D296: v12's prefixes plus `fad`, with no left boundary (`sofa:fa-x` matches). The icons
    // extension's provider has the same regex (`plugin-icons/src/index.ts` `LABEL`): keep them
    // equal. Not shared, since an exported constant costs core bytes (R-PERF-8). `extract`
    // looks for `:fa-` (and `$$`) before it looks for spans: keep that with these.
    // cspell:disable-next-line
    pattern: /(fa[bdklrs]?):fa-([\w-]+)/,
    warning: {
      code: 'ICON_NOT_RENDERED',
      message:
        'Icons (fa:fa-…) are not rendered without an icons extension: the text is shown as written.',
    },
    ascii: {
      code: 'ASCII_DROPPED',
      feature: 'icon',
      message: 'Text output has no icons (fa:fa-…): the text is shown as written.',
    },
  },
];

/** Placeholders are Unicode non-characters, which never occur in interchange text. */
export const PLACEHOLDER = 0xfdd0;
/** Maximum inline boxes per label across all inline providers and `<img>` labels. */
export const MAX_BOXES = 32;
/** Given once per render when a label's spans are shown as written because of the limits above. */
export const INLINE_LIMIT = {
  code: 'INLINE_LIMIT',
  message: `A label has more than ${MAX_BOXES} inline spans, or a character in U+FDD0–U+FDEF: those spans are shown as written.`,
} as const;
const hex = (n: number): string => n.toString(16).padStart(4, '0');
const RE_PLACEHOLDER = new RegExp(
  `[\\u${hex(PLACEHOLDER)}-\\u${hex(PLACEHOLDER + MAX_BOXES - 1)}]`
);
const RE_IMG_OPEN = /<img(?=[\s/>])/gi;

/** How many of `raw`'s spans may be boxed: none in a label that holds a placeholder character. */
const roomIn = (raw: string): number => (RE_PLACEHOLDER.test(raw) ? 0 : MAX_BOXES);

/** End of the `<img` tag that opens at `start`, or undefined when it is not a tag. */
function imgTagEnd(raw: string, start: number): number | undefined {
  let quote = '';
  for (let j = start + 4; j < raw.length; j++) {
    const ch = raw[j] as string;
    if (ch === '\n' || ch === '\r') return undefined;
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return j + 1;
    } else if (ch === '<') {
      return undefined;
    }
  }
  return undefined;
}

/** Source ranges of `<img …>` tags when imageLabels is enabled: provider spans inside them are text. */
function imgTagRanges(raw: string): readonly (readonly [number, number])[] {
  const ranges: [number, number][] = [];
  let cursor = 0;
  for (const m of raw.matchAll(RE_IMG_OPEN)) {
    if (m.index < cursor) continue;
    const end = imgTagEnd(raw, m.index);
    if (end === undefined) continue;
    ranges.push([m.index, end]);
    cursor = end;
  }
  return ranges;
}

/** Index of the first tag range that ends after `at`. */
function rangeAfter(at: number, ranges: readonly (readonly [number, number])[]): number {
  let lo = 0;
  let hi = ranges.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const range = ranges[mid];
    if (range && range[1] > at) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** The end of the first tag range that overlaps `[start, next)`, if any. */
function protectedEnd(
  start: number,
  next: number,
  ranges: readonly (readonly [number, number])[]
): number | undefined {
  const range = ranges[rangeAfter(start, ranges)];
  return range && range[0] < next ? range[1] : undefined;
}

/** Whether `at` lies inside one of `ranges`. */
function inRanges(at: number, ranges: readonly (readonly [number, number])[]): boolean {
  const range = ranges[rangeAfter(at, ranges)];
  return range !== undefined && range[0] <= at;
}

/** Where to resume after a span that overlaps a tag range, if it does. */
function resumeAfter(
  start: number,
  next: number,
  ranges: readonly (readonly [number, number])[]
): number | undefined {
  const end = protectedEnd(start, next, ranges);
  if (end === undefined) return undefined;
  return inRanges(start, ranges) ? end : next;
}

const isCovered = (s: Found<unknown>, covered: readonly Found<unknown>[]): boolean =>
  covered.some((c) => c.start <= s.start && s.next <= c.next);

/** A span found from `at`: its owner (`by`), where it starts and ends (`next`), and its `source`. */
interface Found<P> {
  readonly by: P;
  readonly start: number;
  readonly next: number;
  readonly source: string;
}

/** How to find one provider's (or feature's) spans. */
type Finder<P> = (raw: string, at: number) => Found<P> | undefined;

/**
 * `by`'s next span from `at`, as a regex: a pattern with `g` added and `y`, `m` dropped (its
 * `source` is the whole match), or the pair's `open`, the fewest characters, then `close` (its
 * `source` is what is between them). An empty match is no span and moves the search on by a code
 * point: by a code unit, a `u` or `v` pattern would find it again inside a surrogate pair.
 */
function finder<P extends Spans>(by: P): Finder<P> {
  const { open, close, pattern } = by;
  const re = pattern
    ? new RegExp(pattern.source, `${pattern.flags.replace(/[gmy]/g, '')}g`)
    : new RegExp(`${escape(open!)}([^]*?)${escape(close!)}`, 'g');
  return (raw, at) => {
    re.lastIndex = at;
    for (let m = re.exec(raw); m; m = re.exec(raw)) {
      const start = m.index;
      if (m[0]) return { by, start, next: re.lastIndex, source: pattern ? m[0] : m[1]! };
      re.lastIndex = start + (raw.codePointAt(start)! > 0xffff ? 2 : 1);
    }
    return undefined;
  };
}

/** `text` as a regex matching it: every character but a letter, digit, `_` or space escaped. */
const escape = (text: string): string => text.replace(/[^\w\s]/g, '\\$&');

const FINDERS = FEATURES.map(finder);

/** The span that starts first from `at`; on a tie, the first finder's. */
function earliest<P>(finders: readonly Finder<P>[], raw: string, at: number): Found<P> | undefined {
  let found: Found<P> | undefined;
  for (const find of finders) {
    const f = find(raw, at);
    if (f && (!found || f.start < found.start)) found = f;
  }
  return found;
}

/**
 * Gives `spans` the warning of each feature's span in `raw` that none of `covered` covers: it is
 * not drawn (D291). A feature that has warned in this render is not looked for again.
 */
function warnUncovered(
  raw: string,
  covered: readonly Found<unknown>[],
  spans: InlineSpans,
  ascii: boolean,
  ranges: readonly (readonly [number, number])[] = []
): void {
  for (const find of FINDERS) {
    let s = find(raw, 0);
    while (s && !spans.notRendered(s.by.ascii.feature)) {
      const resume = resumeAfter(s.start, s.next, ranges);
      if (resume === undefined && !isCovered(s, covered))
        spans.warn(ascii ? s.by.ascii : s.by.warning);
      s = find(raw, resume ?? s.next);
    }
  }
}

const boxSpan = (
  text: string,
  { width, height, baseline, node, monotone }: InlineBox
): LabelBoxSpan =>
  monotone === true
    ? { kind: 'box', text, width, height, baseline, node, monotone: true }
    : { kind: 'box', text, width, height, baseline, node };

/**
 * The inline spans of one render: `providers` in registration order (the span that starts first
 * wins; on a tie, the first registered), `warn` for the feature warnings, given once per render,
 * the render's icon packs for the providers (D294), and what the render is drawn without
 * (`InlineRequest.standIns`, D655).
 *
 * Text output (`format: 'ascii'`) draws no boxes, provider or not: every span is shown as
 * written, with one `ASCII_DROPPED` warning per feature (D179).
 */
export function inlineSpans(
  providers: readonly InlineProvider[],
  warn: Warn,
  format: 'svg' | 'ascii' = 'svg',
  iconPacks?: IconPacks,
  standIns: readonly Resource[] = [],
  imageOrOptions?: SecurityLevel | InlineLabelOptions
): InlineSpans {
  const options = typeof imageOrOptions === 'string' ? { image: imageOrOptions } : imageOrOptions;
  const ascii = format === 'ascii';
  const finders = ascii ? [] : providers.map(finder);
  const given = new Set<string>();
  const notDrawn = new Set<string>();
  const scratch = {};
  const once: Warn = (w) => {
    let key = `${w.code}\n${w.message}`;
    for (const { warning, ascii: dropped } of FEATURES)
      if (w.code === warning.code) notDrawn.add((key = dropped.feature));
    if (w.code === 'ASCII_DROPPED' && w.feature) notDrawn.add((key = w.feature));
    if (given.has(key)) return;
    given.add(key);
    warn(w);
  };
  const requestFor = (font: FontKey, measurer: Measurer): InlineRequest => ({
    font,
    measurer,
    metrics: measurer.metrics(font),
    ex: font.size / 2,
    warn: once,
    iconPacks,
    scratch,
    standIns,
  });
  const self: InlineSpans = {
    warn: once,
    scratch,
    image: options?.image === undefined ? undefined : { securityLevel: options.image, ascii },
    link: {
      securityLevel: options?.securityLevel ?? options?.image ?? 'strict',
      linkSchemes: options?.linkSchemes,
      ascii,
    },
    notRendered: (feature) => notDrawn.has(feature),
    label(raw, font, measurer, { maxWidth, markup, role, minWidth, style }) {
      if (ascii || !self.boxer || RE_PLACEHOLDER.test(raw)) return undefined;
      const box = self.boxer(raw, {
        ...requestFor(font, measurer),
        maxWidth,
        markup,
        role,
        ...(minWidth !== undefined && { minWidth }),
        ...(style ? { style } : {}),
      });
      if (!box) return undefined;
      return { source: String.fromCharCode(PLACEHOLDER), boxes: [boxSpan(raw, box)] };
    },
    extract(raw, font, measurer) {
      // Without a provider, only a feature's span can be found, and each holds `$$` or `:fa-`.
      if (finders.length === 0 && !raw.includes('$$') && !raw.includes(':fa-')) return undefined;
      const room = roomIn(raw);
      const spans: Found<InlineProvider>[] = [];
      const boxes: LabelBoxSpan[] = [];
      const ranges = self.image ? imgTagRanges(raw) : [];
      let request: InlineRequest | undefined;
      let source = '';
      let at = 0;
      let searchAt = 0;
      for (
        let found = earliest(finders, raw, searchAt);
        found;
        found = earliest(finders, raw, searchAt)
      ) {
        const { by, start, next } = found;
        const resume = resumeAfter(start, next, ranges);
        if (resume !== undefined) {
          searchAt = resume;
          continue;
        }
        spans.push(found);
        let box: InlineBox | undefined;
        if (boxes.length === room) once(INLINE_LIMIT);
        else box = by.box(found.source, (request ??= requestFor(font, measurer)));
        if (box) {
          source += raw.slice(at, start) + String.fromCharCode(PLACEHOLDER + boxes.length);
          boxes.push(boxSpan(raw.slice(start, next), box));
        } else source += raw.slice(at, next);
        at = next;
        searchAt = next;
      }
      warnUncovered(raw, spans, self, ascii, ranges);
      return boxes.length > 0 ? { source: source + raw.slice(at), boxes } : undefined;
    },
  };
  return self;
}
