// Measurer selection and the browser canvas measurer (DESIGN §5.1, R-TEXT-5, R-TEXT-7).
// Core never imports this module; `mermaid` injects the selected measurer into the render
// context, so core stays free of the DOM (R-ARCH-1).
import {
  SMALLER,
  Style,
  tableMeasurer,
  type FontKey,
  type Measurer,
  type StyleBits,
  type VerticalMetrics,
} from '@mermaid-js/core/text';

interface Context2D {
  font: string;
  measureText(text: string): {
    width: number;
    fontBoundingBoxAscent?: number;
    fontBoundingBoxDescent?: number;
  };
}

// The parts of document.fonts used here (`size` is in lib DOM.Iterable, not lib DOM).
interface FontSet {
  readonly size: number;
  check(font: string, text?: string): boolean;
}

/** Entries kept per CSS font; at this size the font's cache is cleared whole (D201). */
const MAX_CACHED = 20000;
const MONO_FAMILY = 'monospace';

function context(): Context2D | null {
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      return new OffscreenCanvas(1, 1).getContext('2d') as Context2D | null;
    }
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      return document.createElement('canvas').getContext('2d');
    }
  } catch {
    return null;
  }
  return null;
}

const RE_NON_ASCII = /[\u0080-\uffff]/;

function cssFont(font: FontKey, style: StyleBits): string {
  const size = style & (Style.Sub | Style.Sup) ? font.size / SMALLER : font.size;
  return (
    (style & Style.Italic ? 'italic ' : '') +
    (style & Style.Bold ? 'bold' : String(font.weight)) +
    ` ${size}px ` +
    (style & Style.Mono ? MONO_FAMILY : font.family)
  );
}

interface FontEntry {
  readonly w: Map<string, number>;
  m?: VerticalMetrics;
  ok?: boolean;
}

/**
 * A measurer that measures whole strings with canvas `measureText`, or null where there is
 * no canvas. Widths are cached per CSS font (20k entries, then cleared whole), except while
 * `document.fonts.check` says the font is not loaded yet; all caches are dropped when
 * `document.fonts.size` changes, so a late-loading web font is re-measured.
 */
export function canvasMeasurer(): Measurer | null {
  const ctx = context();
  if (!ctx) return null;
  const fonts =
    typeof document === 'undefined'
      ? undefined
      : (document.fonts as unknown as FontSet | undefined);
  const entries = new Map<string, FontEntry>();
  let faces = fonts?.size;
  let current = '';
  let lastFont: FontKey | undefined;
  let lastStyle = -1;
  let lastCss = '';
  let lastEntry: FontEntry | undefined;

  const getEntry = (): FontEntry => {
    if (!lastEntry) entries.set(lastCss, (lastEntry = { w: new Map() }));
    return lastEntry;
  };

  const isLoaded = (text: string): boolean => {
    if (!faces) return true;
    const ascii = !RE_NON_ASCII.test(text);
    if (ascii && lastEntry?.ok) return true;
    try {
      if (!fonts!.check(lastCss, text)) return false;
      if (ascii && fonts!.check(lastCss, 'M')) getEntry().ok = true;
    } catch {
      // A font that cannot be checked counts as loaded.
    }
    return true;
  };

  const measure = (text: string) => {
    if (lastCss !== current) ctx.font = current = lastCss;
    return ctx.measureText(text);
  };

  const select = (font: FontKey, style: StyleBits): void => {
    if (fonts?.size !== faces) {
      faces = fonts?.size;
      entries.clear();
      lastStyle = -1;
    }
    if (
      style === lastStyle &&
      font.size === lastFont?.size &&
      font.weight === lastFont.weight &&
      font.family === lastFont.family
    )
      return;
    lastFont = font;
    lastStyle = style;
    lastCss = cssFont(font, style);
    lastEntry = entries.get(lastCss);
  };

  return {
    id: 'canvas',
    width(text, font, style) {
      select(font, style);
      const hit = lastEntry?.w.get(text);
      if (hit !== undefined) return hit;
      const w = measure(text).width;
      if (isLoaded(text)) {
        const map = getEntry().w;
        if (map.size >= MAX_CACHED) map.clear();
        map.set(text, w);
      } else {
        // The context resolved the font to a fallback when `font` was set; set it again
        // next time so the loaded face is picked up (Chromium keeps the fallback otherwise).
        current = '';
      }
      return w;
    },
    metrics(font) {
      select(font, 0);
      if (lastEntry?.m) return lastEntry.m;
      const m = measure('Mg');
      if (m.fontBoundingBoxAscent === undefined || m.fontBoundingBoxDescent === undefined) {
        return tableMeasurer.metrics(font);
      }
      const out: VerticalMetrics = {
        ascent: m.fontBoundingBoxAscent,
        descent: m.fontBoundingBoxDescent,
        lineHeight: m.fontBoundingBoxAscent + m.fontBoundingBoxDescent,
      };
      if (isLoaded('Mg')) getEntry().m = out;
      else current = '';
      return out;
    },
  };
}

let shared: Measurer | undefined;

export interface MeasurerOptions {
  /** An integrator-supplied measurer. `deterministic` overrides it (R-TEXT-7). */
  measurer?: Measurer;
  /** Forces the table measurer in every environment, even over `measurer` (R-TEXT-7). */
  deterministic?: boolean;
  /** The table measurer with the integrator's font tables (D645); the built-in one by default. */
  table?: Measurer;
}

/**
 * The measurer for a render: the table measurer when `deterministic`, else the integrator's,
 * else the shared canvas measurer in a browser, else the table measurer.
 */
export function selectMeasurer(options: MeasurerOptions = {}): Measurer {
  const table = options.table ?? tableMeasurer;
  if (options.deterministic) return table;
  if (options.measurer) return options.measurer;
  shared ??= canvasMeasurer() ?? undefined;
  return shared ?? table;
}
