// cspell:words cmap fvar gvar hhea hmtx HVAR sfnt subtable wght HarfBuzz
/**
 * The font reader of `mermaid font-table` and `tools/gen-metrics` (D895): horizontal advances by
 * code point (cmap format 4 or 12, hmtx, and for a variable font HVAR or gvar at an instance),
 * the hhea vertical metrics and the family name. Values are in thousandths of an em, rounded to
 * integers.
 */
import { FontError, readSfnt, type Brotli, type Sfnt } from './sfnt.ts';
import { advanceDelta, avar2, normalize, readAxes, type Axis } from './variation.ts';

export type { Axis } from './variation.ts';
export { FontError, type Brotli } from './sfnt.ts';

export interface Vertical {
  ascent: number;
  descent: number;
  lineGap: number;
}

/** A font at one instance. */
export interface Face {
  /** Advance width of a code point, or undefined when the font has no glyph for it. */
  advance(code: number): number | undefined;
  vertical: Vertical;
}

/** A font file, at any instance of its axes. */
export interface Font {
  /** The family in the name table (typographic family first), if it has one. */
  readonly family: string | undefined;
  /** The `fvar` axes; none for a static font. */
  readonly axes: readonly Axis[];
  /** What the reader leaves out at an instance other than the default, for a warning. */
  readonly notes: readonly string[];
  /** The font at `location` (axis tag → user value); axes it leaves out are at their default. */
  face(location?: Readonly<Record<string, number>>): Face;
}

/** A glyph id by code point, 0 for none. */
type Cmap = (code: number) => number;

function format4(view: DataView, sub: number): Cmap {
  const segX2 = view.getUint16(sub + 6);
  const ends = sub + 14;
  const starts = ends + segX2 + 2;
  const deltas = starts + segX2;
  const ranges = deltas + segX2;
  return (code) => {
    for (let s = 0; s < segX2; s += 2) {
      if (view.getUint16(ends + s) < code) continue;
      const start = view.getUint16(starts + s);
      if (start > code) return 0;
      const delta = view.getInt16(deltas + s);
      const range = view.getUint16(ranges + s);
      if (range === 0) return (code + delta) & 0xffff;
      const glyph = view.getUint16(ranges + s + range + (code - start) * 2);
      return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
    }
    return 0;
  };
}

function format12(view: DataView, sub: number): Cmap {
  const groups = view.getUint32(sub + 12);
  return (code) => {
    for (let g = 0; g < groups; g++) {
      const at = sub + 16 + g * 12;
      if (code < view.getUint32(at) || code > view.getUint32(at + 4)) continue;
      return view.getUint32(at + 8) + code - view.getUint32(at);
    }
    return 0;
  };
}

/** The Unicode cmap subtable: format 12 if the font has one, else format 4. */
function readCmap(cmap: DataView): Cmap {
  let best: Cmap | undefined;
  for (let i = 0; i < cmap.getUint16(2); i++) {
    const rec = 4 + i * 8;
    const platform = cmap.getUint16(rec);
    const encoding = cmap.getUint16(rec + 2);
    const sub = cmap.getUint32(rec + 4);
    const unicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
    const format = unicode ? cmap.getUint16(sub) : 0;
    if (format === 12) return format12(cmap, sub);
    if (format === 4) best = format4(cmap, sub);
  }
  if (!best) throw new FontError('the font has no usable cmap (Unicode format 4 or 12)');
  return best;
}

const FAMILY = 1;
const TYPOGRAPHIC_FAMILY = 16;
const WINDOWS_ENGLISH = 0x409;

/** The rank of a name record: lower is better, Infinity for one this reader does not decode. */
function nameRank(id: number, platform: number, language: number): number {
  if (id !== FAMILY && id !== TYPOGRAPHIC_FAMILY) return Infinity;
  const byPlatform = [1, 3, Infinity, 0][platform] ?? Infinity;
  const english = platform !== 3 || language === WINDOWS_ENGLISH ? 0 : 0.5;
  return (id === TYPOGRAPHIC_FAMILY ? 0 : 10) + byPlatform + english;
}

/** The family in the name table: typographic family first, Windows English first. */
function readFamily(name: DataView | undefined): string | undefined {
  if (!name) return undefined;
  const strings = name.getUint16(4);
  let best: { rank: number; text: string } | undefined;
  for (let i = 0; i < name.getUint16(2); i++) {
    const rec = 6 + i * 12;
    const platform = name.getUint16(rec);
    const rank = nameRank(name.getUint16(rec + 6), platform, name.getUint16(rec + 4));
    if (rank === Infinity || (best && best.rank <= rank)) continue;
    const at = strings + name.getUint16(rec + 10);
    const length = name.getUint16(rec + 8);
    const units =
      platform === 1
        ? Array.from({ length }, (_, k) => name.getUint8(at + k))
        : Array.from({ length: length >> 1 }, (_, k) => name.getUint16(at + k * 2));
    best = { rank, text: String.fromCharCode(...units) };
  }
  return best?.text.trim() || undefined;
}

function table(font: Sfnt, tag: string): DataView {
  const view = font.tables.get(tag);
  if (!view) throw new FontError(`the font has no ${tag} table`);
  return view;
}

/** `step()`, with any error that is not a `FontError` (a read outside a table, say) made one. */
function guarded<T>(step: () => T): T {
  try {
    return step();
  } catch (e) {
    if (e instanceof FontError) throw e;
    throw new FontError('the font file is malformed', { cause: e });
  }
}

/**
 * Opens a TTF, OTF or WOFF2 font. It, its faces and their advances throw a `FontError` that
 * says why they cannot be read.
 */
export function openFont(bytes: Uint8Array, brotli?: Brotli): Font {
  const font = readSfnt(bytes, brotli);
  return guarded(() => fontOf(font));
}

function fontOf(font: Sfnt): Font {
  const head = table(font, 'head');
  const hhea = table(font, 'hhea');
  const hmtx = table(font, 'hmtx');
  const glyphFor = readCmap(table(font, 'cmap'));
  const unitsPerEm = head.getUint16(18);
  if (unitsPerEm === 0) throw new FontError('the font has unitsPerEm 0');
  const em = (units: number): number => Math.round((units * 1000) / unitsPerEm);
  const numHMetrics = hhea.getUint16(34);
  if (numHMetrics === 0) throw new FontError('the font has no advances (numberOfHMetrics is 0)');
  const vertical = {
    ascent: em(hhea.getInt16(4)),
    descent: em(-hhea.getInt16(6)),
    lineGap: em(hhea.getInt16(8)),
  };
  const axes = readAxes(font);
  return {
    family: readFamily(font.tables.get('name')),
    axes,
    notes: avar2(font) ? ['its avar table is version 2; only the segment maps are applied'] : [],
    face(location = {}) {
      const delta = guarded(() =>
        axes.length ? advanceDelta(font, normalize(font, axes, location)) : () => 0
      );
      return {
        advance: (code) =>
          guarded(() => {
            const glyph = glyphFor(code);
            if (glyph === 0) return undefined;
            // The delta in whole font units, as fontTools and HarfBuzz instance a font.
            const units = hmtx.getUint16(Math.min(glyph, numHMetrics - 1) * 4);
            return em(units + Math.round(delta(glyph)));
          }),
        vertical,
      };
    },
  };
}

/** The default instance of a font: what `tools/gen-metrics` reads. */
export function readFace(bytes: Uint8Array, brotli?: Brotli): Face {
  return openFont(bytes, brotli).face();
}
