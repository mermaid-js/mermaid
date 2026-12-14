// Measurer selection and the browser canvas measurer (DESIGN §5.1, R-TEXT-5, R-TEXT-7).
// Core never imports this module; `mermaid` injects the selected measurer into the render
// context, so core stays free of the DOM (R-ARCH-1).
import {
  markMonotone,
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
  svg?: Map<string, number>;
  m?: VerticalMetrics;
}

/** Browser-only capability. Diagram packages keep measuring through the injected port. */
function svgTextWidth(text: string, css: string, caps?: 'all-small-caps'): number | undefined {
  if (typeof document === 'undefined') {
    return undefined;
  }
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const label = document.createElementNS(ns, 'text');
  if (typeof label.getBBox !== 'function') return undefined;
  svg.style.cssText = 'position:absolute;left:-9999px;top:-9999px';
  label.style.font = css;
  label.style.fontVariantCaps = caps ?? 'normal';
  label.textContent = text;
  svg.appendChild(label);
  const body = document.querySelector('body');
  if (!body) return undefined;
  body.appendChild(svg);
  try {
    const width = label.getBBox().width;
    return Number.isFinite(width) && width > 0 ? width : undefined;
  } catch {
    return undefined;
  } finally {
    svg.remove();
  }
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
    try {
      return fonts!.check(lastCss, text);
    } catch {
      return true;
    }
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

  return markMonotone({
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
    svgWidth(text, font, caps) {
      select(font, 0);
      const key = (caps ?? 'normal') + '\0' + text;
      const cached = lastEntry?.svg?.get(key);
      if (cached !== undefined) return cached;
      const width = svgTextWidth(text, lastCss, caps);
      if (width !== undefined && isLoaded(text)) {
        const entry = getEntry();
        const map = (entry.svg ??= new Map());
        if (map.size >= MAX_CACHED) map.clear();
        map.set(key, width);
      }
      return width;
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
  });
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
