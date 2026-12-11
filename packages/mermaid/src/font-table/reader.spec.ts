// cspell:words gvar hmtx HVAR loca sfnt wght
/**
 * The font reader on malformed and hostile files (D895, mermaid-js/mermaid-v13#1693): every
 * failure is a `FontError` that names the file, and no file makes it read outside its data,
 * decompress without a bound, or work without one.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildFont, buildSfnt, buildVariableFont, type VarGlyph } from '../testing/build-font.ts';
import { openFont, type Brotli } from './face.ts';
import { FontError, fontTable, type FontTableOptions } from './generate.ts';
import { readSfnt, Reader } from './sfnt.ts';

const FIXTURES = join(import.meta.dirname, '__fixtures__');
const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(join(FIXTURES, name)));
const brotli: Brotli = (data, maxLength) =>
  brotliDecompressSync(data, { maxOutputLength: maxLength });

const make = (bytes: Uint8Array, options: FontTableOptions = {}) =>
  fontTable({ regular: { name: 'x.font', bytes } }, { family: 'X', ...options }, brotli);

/** `make` throws a `FontError` whose message matches `message`. */
function fails(bytes: Uint8Array, message: RegExp, options: FontTableOptions = {}): void {
  const run = () => make(bytes, options);
  expect(run).toThrow(FontError);
  expect(run).toThrow(message);
}

/** The advance of 'A' in `table`'s regular column, in thousandths of an em. */
const advanceOfA = (bytes: Uint8Array, weight: number): number | undefined =>
  openFont(bytes, brotli).face({ wght: weight }).advance(0x41);

// Glyph 1 is 'A' (and, with MANY, every code point from U+0020 to U+04FF).
const A = [{ start: 0x41, end: 0x41, delta: 1 - 0x41 }];
// One segment per code point: a single segment would map them to consecutive glyphs.
const MANY = Array.from({ length: 0x500 - 0x20 }, (_, i) => ({
  start: 0x20 + i,
  end: 0x20 + i,
  delta: 1 - (0x20 + i),
}));
const variable = (glyph: VarGlyph, extra: Partial<Parameters<typeof buildVariableFont>[0]> = {}) =>
  buildVariableFont({
    advances: [500, 500],
    segments: A,
    glyphs: [{ points: 0 }, glyph],
    ...extra,
  });

describe('WOFF2 bounds', () => {
  it('rejects a WOFF2 file cut short instead of reading past it', () => {
    const woff2 = fixture('fixture-sans-bold.woff2');
    // Cut from a larger buffer, as a read of part of a file is: past the cut there is data.
    fails(woff2.subarray(0, 200), /^x\.font: the WOFF2 data is truncated$/);
  });

  it('asks Brotli for no more than the table directory declares', () => {
    const { limits, tables } = stream(fixture('fixture-sans-bold.woff2'));
    expect(limits).toEqual([tables.byteLength]);
  });

  it('rejects data that decompresses to more than declared', () => {
    const woff2 = fixture('fixture-sans-bold.woff2');
    const { end, tables } = stream(woff2);
    // The same directory over a stream with a megabyte more data.
    const bomb = brotliCompressSync(Buffer.concat([tables, Buffer.alloc(1 << 20)]));
    const file = new Uint8Array(end + bomb.byteLength);
    file.set(woff2.subarray(0, end));
    file.set(bomb, end);
    const view = new DataView(file.buffer);
    view.setUint32(8, file.byteLength);
    view.setUint32(20, bomb.byteLength);
    fails(file, /^x\.font: the WOFF2 data does not decompress$/);
  });

  it('accepts a WOFF2 font whose header reference size differs from the decoded size', () => {
    const woff2 = fixture('fixture-sans-bold.woff2');
    const expected = make(woff2);
    new DataView(woff2.buffer).setUint32(16, 1000);
    expect(make(woff2)).toEqual(expected);
  });

  it('reads UIntBase128 values up to 2^32 − 1 only', () => {
    const read = (...bytes: number[]) =>
      new Reader(new DataView(new Uint8Array(bytes).buffer)).base128();
    expect(read(0x8f, 0xff, 0xff, 0xff, 0x7f)).toBe(0xffffffff);
    expect(() => read(0x90, 0x80, 0x80, 0x80, 0x00)).toThrow(FontError);
    expect(() => read(0x80, 0x01)).toThrow(FontError);
  });
});

/** Where a WOFF2 file's compressed stream starts, its tables, and the limits Brotli was given. */
function stream(woff2: Uint8Array) {
  const limits: number[] = [];
  let end = 0;
  let tables: Uint8Array = new Uint8Array();
  readSfnt(woff2, (data, maxLength) => {
    limits.push(maxLength);
    end = data.byteOffset - woff2.byteOffset;
    tables = brotli(data, maxLength);
    return tables;
  });
  return { end, tables, limits };
}

describe('gvar bounds', () => {
  it('rejects descending loca offsets', () => {
    const font = variable({ points: 1 });
    const loca = readSfnt(font).tables.get('loca');
    if (!loca) throw new Error('expected a loca table');
    loca.setUint16(0, 7);
    fails(font, /glyph 0 has an invalid loca interval/, { weights: [550] });
  });

  it('rejects a composite component that extends into the next glyph', () => {
    const font = variable({ points: 1 }, { glyphs: [{ points: 1 }, { points: 1 }] });
    const glyf = readSfnt(font).tables.get('glyf');
    if (!glyf) throw new Error('expected a glyf table');
    // The first glyph is 14 bytes; a header and a component need at least 16.
    glyf.setInt16(0, -1);
    glyf.setUint16(10, 0);
    fails(font, /the composite glyph is truncated/, { weights: [550] });
  });

  it('rejects a glyph with more than 65,535 points, or more than maxp allows', () => {
    fails(
      variable({ points: 65536 }),
      /^x\.font: glyph 1 has 65536 points, more than the font allows \(65535\)$/,
      {
        weights: [550],
      }
    );
    fails(
      variable({ points: 12 }, { maxPoints: 10 }),
      /glyph 1 has 12 points, more than the font allows \(10\)/,
      {
        weights: [550],
      }
    );
  });

  it('rejects tuples whose data does not hold their deltas, quickly', () => {
    // knsv's crafted font: many tuples of size 0 over one copy of the deltas of 60,000 points.
    const zeros = Array.from({ length: 60004 }, () => 0);
    const glyph: VarGlyph = {
      points: 60000,
      sharedData: true,
      tuples: Array.from({ length: 1000 }, () => ({
        points: 'all' as const,
        xs: zeros,
        size: 0,
      })),
    };
    const font = variable(glyph, { segments: MANY });
    const started = performance.now();
    fails(font, /^x\.font: the gvar data of glyph 1 is malformed$/, {
      weights: [550],
      ranges: ['cyrillic'],
    });
    // A bound, not a timing: the unbounded reader took minutes on this file.
    expect(performance.now() - started).toBeLessThan(5000);
  });

  it('reads each glyph’s delta once, however many code points share the glyph', () => {
    const glyph: VarGlyph = {
      points: 2000,
      tuples: Array.from({ length: 4 }, () => ({
        points: 'all' as const,
        xs: Array.from({ length: 2004 }, (_, i) => (i === 2001 ? 40 : 1)),
      })),
    };
    const reads = (segments: typeof A): number => {
      const font = openFont(variable(glyph, { segments }), brotli).face({ wght: 900 });
      const spy = vi.spyOn(DataView.prototype, 'getInt16');
      for (let c = 0x20; c <= 0x4ff; c++) font.advance(c);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      // 500 and four tuples of 40 − 1 at phantom points 2001 and 2000.
      expect(font.advance(0x41)).toBe(656);
      if (segments === MANY) expect(font.advance(0x4ff)).toBe(656);
      return n;
    };
    // One code point on the glyph, then 1,248: the delta's reads happen once in both.
    expect(reads(MANY)).toBeLessThan(reads(A) * 2);
  });

  it('sums the deltas of a point listed twice', () => {
    const font = variable({ points: 4, tuples: [{ points: [5, 5], xs: [10, 20] }] });
    expect(advanceOfA(font, 900)).toBe(530);
  });
});

afterEach(() => vi.restoreAllMocks());

describe('malformed tables', () => {
  it('names the file when reading an advance fails', () => {
    const sans = fixture('fixture-sans.ttf');
    // An advance-time read outside hmtx (review of mermaid-js/mermaid#9120).
    for (const [at, value] of [
      [3221, 0x7f],
      [3084, 0x7f],
      [1187, 0x80],
    ] as const)
      sans[at] = value;
    fails(sans, /^x\.font: the font file is malformed$/, { ranges: ['greek'] });
  });

  it('rejects a font with no advances, or with unitsPerEm 0', () => {
    const font = (unitsPerEm: number, advances: number[]) =>
      buildFont({ unitsPerEm, ascender: 800, descender: -200, lineGap: 0, advances, segments: A });
    fails(font(1000, []), /^x\.font: the font has no advances \(numberOfHMetrics is 0\)$/);
    fails(font(0, [0, 500]), /^x\.font: the font has unitsPerEm 0$/);
  });

  it('rejects a negative advance', () => {
    const font = variable({ points: 4, tuples: [{ points: [4, 5], xs: [0, -900] }] });
    fails(font, /^x\.font: U\+0041 has a negative advance \(-400\)$/, { weights: [900] });
  });

  it('maps every glyph to itself through an empty HVAR advance map', () => {
    const bytes = fixture('fixture-var.ttf');
    const { tables } = readSfnt(bytes);
    const hvar = tables.get('HVAR');
    if (!hvar) throw new Error('fixture-var.ttf has no HVAR');
    // The same HVAR with an advance map of format 0 and no entries at its end.
    const mapped = new Uint8Array(hvar.byteLength + 4);
    mapped.set(new Uint8Array(hvar.buffer, hvar.byteOffset, hvar.byteLength));
    mapped.set([0, 0x10, 0, 0], hvar.byteLength);
    new DataView(mapped.buffer).setUint32(8, hvar.byteLength);
    const rebuilt = buildSfnt(
      [...tables].map(([tag, v]) => [
        tag,
        tag === 'HVAR' ? mapped : new Uint8Array(v.buffer, v.byteOffset, v.byteLength),
      ])
    );
    const at = (font: Uint8Array) => {
      const face = openFont(font).face({ wght: 700 });
      return [...'Hamburg'].map((c) => face.advance(c.codePointAt(0) ?? 0));
    };
    expect(at(rebuilt)).toEqual(at(bytes));
  });
});

describe('warnings and the missing-glyph advance', () => {
  it('warns when --weight is outside the wght axis and clamps it', () => {
    const { table, warnings } = fontTable(
      { regular: { name: 'v.ttf', bytes: fixture('fixture-var.ttf') } },
      { weights: [100, 2000] },
      brotli
    );
    const axis = openFont(fixture('fixture-var.ttf')).axes.find((a) => a.tag === 'wght');
    expect(warnings.slice(0, 2)).toEqual([
      `regular: --weight 100 is outside the wght axis (${axis?.min}–${axis?.max}); measured at ${axis?.min}`,
      `bold: --weight 2000 is outside the wght axis (${axis?.min}–${axis?.max}); measured at ${axis?.max}`,
    ]);
    const clamped = fontTable(
      { regular: { name: 'v.ttf', bytes: fixture('fixture-var.ttf') } },
      { weights: [axis?.min ?? 0, axis?.max ?? 0] },
      brotli
    ).table;
    expect(table).toEqual(clamped);
  });

  it('warns that only the segment maps of an avar version 2 are applied', () => {
    const bytes = fixture('fixture-recursive.ttf');
    const { tables } = readSfnt(bytes);
    const avar = tables.get('avar');
    if (!avar) throw new Error('fixture-recursive.ttf has no avar');
    avar.setUint16(0, 2);
    const name = 'r.ttf';
    const run = (weights?: number[]) =>
      fontTable({ regular: { name, bytes } }, weights ? { weights } : {}, brotli).warnings;
    expect(run([400, 700])).toContain(
      'r.ttf: its avar table is version 2; only the segment maps are applied'
    );
    // At the default instance avar does nothing.
    expect(run().filter((w) => w.includes('avar'))).toEqual([]);
  });

  it('measures a missing character as the mean of the a–z the font has, never 0', () => {
    const font = (segments: typeof A, advances: number[]) =>
      buildFont({
        unitsPerEm: 1000,
        ascender: 800,
        descender: -200,
        lineGap: 0,
        advances,
        segments,
      });
    const digit = (packed: string, i: number): number =>
      parseInt(packed.slice(i * 2, i * 2 + 2), 36);
    // Only 'a', at 520: b–z and every other character are 520, not 20.
    const onlyA = make(font([{ start: 0x61, end: 0x61, delta: 1 - 0x61 }], [0, 520]));
    expect(digit(onlyA.table.regular, 0x62 - 0x20)).toBe(520);
    expect(digit(onlyA.table.regular, 0)).toBe(520);
    // A Cyrillic subset: the mean of its own advances.
    const cyrillic = make(font([{ start: 0x410, end: 0x44f, delta: 1 - 0x410 }], [0, 600]), {
      ranges: ['cyrillic'],
    });
    expect(digit(cyrillic.table.regular, 0x61 - 0x20)).toBe(600);
    expect(cyrillic.warnings[0]).toMatch(
      /; measured as the mean advance of the characters it has$/
    );
    // Nothing at all in the table: half an em.
    const none = make(font([{ start: 0x3000, end: 0x3000, delta: 1 - 0x3000 }], [0, 1000]));
    expect(digit(none.table.regular, 0)).toBe(500);
    expect(none.warnings[0]).toMatch(/; measured as half an em$/);
  });
});
