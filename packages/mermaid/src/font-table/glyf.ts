// cspell:words glyf gvar loca maxp sfnt
/**
 * The number of outline points of each glyph, which `gvar` needs to find a glyph's phantom
 * points (OpenType `gvar`, "Phantom points"). A composite glyph has one point per component.
 */
import { Reader, type Sfnt } from './sfnt.ts';

const ARG_1_AND_2_ARE_WORDS = 0x0001;
const WE_HAVE_A_SCALE = 0x0008;
const MORE_COMPONENTS = 0x0020;
const WE_HAVE_AN_X_AND_Y_SCALE = 0x0040;
const WE_HAVE_A_TWO_BY_TWO = 0x0080;

/** The number of components of the composite glyph whose components start at `r.at`. */
function components(r: Reader): number {
  let count = 0;
  let flags = MORE_COMPONENTS;
  while (flags & MORE_COMPONENTS) {
    flags = r.u16();
    count++;
    // Glyph index, then the two arguments, then the transform.
    r.at += 2 + (flags & ARG_1_AND_2_ARE_WORDS ? 4 : 2);
    if (flags & WE_HAVE_A_SCALE) r.at += 2;
    else if (flags & WE_HAVE_AN_X_AND_Y_SCALE) r.at += 4;
    else if (flags & WE_HAVE_A_TWO_BY_TWO) r.at += 8;
  }
  return count;
}

/** Point counts from plain `glyf` and `loca` tables. */
function plainCounts(glyf: DataView, loca: DataView, longOffsets: boolean, glyphs: number) {
  const offset = (g: number): number =>
    longOffsets ? loca.getUint32(g * 4) : loca.getUint16(g * 2) * 2;
  const counts = new Uint32Array(glyphs);
  for (let g = 0; g < glyphs; g++) {
    const at = offset(g);
    if (offset(g + 1) === at) continue;
    const contours = glyf.getInt16(at);
    counts[g] =
      contours >= 0
        ? contours && glyf.getUint16(at + 10 + (contours - 1) * 2) + 1
        : components(new Reader(glyf, at + 10));
  }
  return counts;
}

const WOFF2_GLYF_HEADER = 36;

/** Point counts from WOFF2's transformed `glyf` table (WOFF2 §5.1). */
function woff2Counts(glyf: DataView): Uint32Array {
  const glyphs = glyf.getUint16(4);
  const size = (i: number): number => glyf.getUint32(8 + i * 4);
  // The streams: contour counts, point counts, flags, glyphs, composites.
  const contoursAt = WOFF2_GLYF_HEADER;
  const points = new Reader(glyf, contoursAt + size(0));
  const composite = new Reader(glyf, points.at + size(1) + size(2) + size(3));
  const counts = new Uint32Array(glyphs);
  for (let g = 0; g < glyphs; g++) {
    const contours = glyf.getInt16(contoursAt + g * 2);
    let n = contours < 0 ? components(composite) : 0;
    for (let c = 0; c < contours; c++) n += points.u255();
    counts[g] = n;
  }
  return counts;
}

/** The outline point count of each glyph, or undefined when the font has no TrueType outlines. */
export function pointCounts(font: Sfnt): Uint32Array | undefined {
  if (font.woff2Glyf) return woff2Counts(font.woff2Glyf);
  const { tables } = font;
  const [glyf, loca, head, maxp] = ['glyf', 'loca', 'head', 'maxp'].map((t) => tables.get(t));
  if (!glyf || !loca || !head || !maxp) return undefined;
  return plainCounts(glyf, loca, head.getInt16(50) === 1, maxp.getUint16(4));
}
