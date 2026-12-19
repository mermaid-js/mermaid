import { describe, expect, it } from 'vitest';
import { readFace } from './face.ts';
import { buildFont } from '../testing/build-font.ts';

describe('readFace', () => {
  const font = buildFont({
    unitsPerEm: 2048,
    ascender: 1854,
    descender: -434,
    lineGap: 67,
    advances: [1229, 569, 1139, 2048],
    // 'A'..'B' -> glyphs 1..2, 'é' -> glyph 3 (2048 is the last hmtx entry, reused beyond it)
    segments: [
      { start: 0x41, end: 0x42, delta: 1 - 0x41 },
      { start: 0xe9, end: 0xea, delta: 3 - 0xe9 },
    ],
  });

  it('reads advances in thousandths of an em by code point', () => {
    const face = readFace(font);
    expect(face.advance(0x41)).toBe(278); // 569 / 2048 * 1000
    expect(face.advance(0x42)).toBe(556); // 1139 / 2048 * 1000
    expect(face.advance(0xe9)).toBe(1000);
    expect(face.advance(0xea)).toBe(1000); // glyph 4 reuses the last long metric
  });

  it('reports unmapped code points as missing', () => {
    expect(readFace(font).advance(0x43)).toBeUndefined();
  });

  it('reads vertical metrics from hhea in thousandths of an em', () => {
    expect(readFace(font).vertical).toEqual({ ascent: 905, descent: 212, lineGap: 33 });
  });

  it('rejects data that is not a TrueType font', () => {
    expect(() => readFace(new Uint8Array(64))).toThrow(/not a TTF, OTF or WOFF2 font/);
  });
});
