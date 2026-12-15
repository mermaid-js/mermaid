// cspell:words glyf gvar loca maxp sfnt
/**
 * The number of outline points of each glyph, which `gvar` needs to find a glyph's phantom
 * points (OpenType `gvar`, "Phantom points"). A composite glyph has one point per component.
 */
import { FontError, Reader, type Sfnt } from './sfnt.ts';

/** Checks glyph `g`'s point count `n` (its component count when `composite`); throws if too many. */
type Check = (g: number, n: number, composite: boolean) => void;

// gvar numbers points with 16 bits.
const MAX_POINTS = 0xffff;
const MAXP_1 = 0x00010000;

/**
 * The check of each glyph's point count: at most 65,535, and, where `maxp` (version 1) gives
 * them, at most its `maxPoints` for a simple glyph and its `maxComponentElements` for a
 * composite one, whose points are its components.
 */
function pointCheck(maxp: DataView | undefined): Check {
  const full = maxp !== undefined && maxp.byteLength >= 32 && maxp.getUint32(0) === MAXP_1;
  const simple = full ? maxp.getUint16(6) : MAX_POINTS;
  const composite = full ? maxp.getUint16(28) : MAX_POINTS;
  return (g, n, isComposite) => {
    const limit = isComposite ? composite : simple;
    if (n > limit) {
      const what = isComposite ? 'components' : 'points';
      throw new FontError(`glyph ${g} has ${n} ${what}, more than the font allows (${limit})`);
    }
  };
}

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
  if (r.at > r.view.byteLength) throw new FontError('the composite glyph is truncated');
  return count;
}

/** Point counts from plain `glyf` and `loca` tables. */
function plainCounts(
  glyf: DataView,
  loca: DataView,
  longOffsets: boolean,
  glyphs: number,
  check: Check
) {
  const offset = (g: number): number =>
    longOffsets ? loca.getUint32(g * 4) : loca.getUint16(g * 2) * 2;
  const counts = new Uint32Array(glyphs);
  for (let g = 0; g < glyphs; g++) {
    const at = offset(g);
    const end = offset(g + 1);
    if (end < at || end > glyf.byteLength)
      throw new FontError(`glyph ${g} has an invalid loca interval`);
    if (end === at) continue;
    const glyph = new DataView(glyf.buffer, glyf.byteOffset + at, end - at);
    const contours = glyph.getInt16(0);
    const n =
      contours >= 0
        ? contours && glyph.getUint16(10 + (contours - 1) * 2) + 1
        : components(new Reader(glyph, 10));
    check(g, n, contours < 0);
    counts[g] = n;
  }
  return counts;
}

const WOFF2_GLYF_HEADER = 36;

/** Point counts from WOFF2's transformed `glyf` table (WOFF2 §5.1). */
function woff2Counts(glyf: DataView, check: Check): Uint32Array {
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
    check(g, n, contours < 0);
    counts[g] = n;
  }
  return counts;
}

/** The outline point count of each glyph, or undefined when the font has no TrueType outlines. */
export function pointCounts(font: Sfnt): Uint32Array | undefined {
  const { tables } = font;
  const [glyf, loca, head, maxp] = ['glyf', 'loca', 'head', 'maxp'].map((t) => tables.get(t));
  const check = pointCheck(maxp);
  if (font.woff2Glyf) return woff2Counts(font.woff2Glyf, check);
  if (!glyf || !loca || !head || !maxp) return undefined;
  return plainCounts(glyf, loca, head.getInt16(50) === 1, maxp.getUint16(4), check);
}
