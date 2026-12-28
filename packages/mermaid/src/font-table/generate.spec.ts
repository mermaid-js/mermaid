/**
 * `mermaid font-table`'s generator (D895, mermaid-js/mermaid-v13#1693): tables from TTF, OTF,
 * WOFF2 and variable fixture fonts measure as the fonts' own advances (`__fixtures__/README.md`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createTableMeasurer } from '@mermaid-js/core/text/font-tables';
import type { FontTable } from '@mermaid-js/core/text';
import { FontError, fontTable, type FontTableOptions } from './generate.ts';
import { buildFont } from '../testing/build-font.ts';
import { openFont, type Brotli } from './face.ts';

const brotli: Brotli = (data, maxLength) =>
  brotliDecompressSync(data, { maxOutputLength: maxLength });
const FIXTURES = join(import.meta.dirname, '__fixtures__');
const file = (name: string) => ({ name, bytes: readFileSync(join(FIXTURES, name)) });

interface Expected {
  sample: string;
  fonts: Record<string, { unitsPerEm: number } & Record<string, Record<string, number>>>;
}
const EXPECTED = JSON.parse(readFileSync(join(FIXTURES, 'expected.json'), 'utf8')) as Expected;

function make(regular: string, options: FontTableOptions = {}, bold?: string) {
  const files = { regular: file(regular), ...(bold ? { bold: file(bold) } : {}) };
  return fontTable(files, options, brotli);
}

/** Each character's width in thousandths of an em, as `table` measures it. */
function widths(table: FontTable, text: string, bold = false): number[] {
  const m = createTableMeasurer({ faces: [table] });
  const font = { family: table.family, size: 1000, weight: bold ? 700 : 400 };
  return [...text].map((c) => m.width(c, font, 0));
}

/** The font's own advances for `text`, in thousandths of an em (not rounded). */
function own(name: string, text: string, instance = 'default'): number[] {
  const font = EXPECTED.fonts[name];
  if (!font) throw new Error(`no expected advances for ${name}`);
  const advances = font[instance] ?? {};
  return [...text].map((c) => {
    const units = advances[String(c.codePointAt(0))];
    if (units === undefined) throw new Error(`no expected advance for ${c} in ${name}`);
    return (units * 1000) / font.unitsPerEm;
  });
}

/**
 * `actual` is `expected` rounded to thousandths of an em, character by character: the reader
 * rounds a variation delta to font units first, as fontTools does, so it is exact.
 */
function expectClose(actual: number[], expected: number[]): void {
  expect(actual).toEqual(expected.map((e) => Math.round(e)));
}

const LATIN = 'Hamburgefonstiv 0123 ÀÉßü';
// The accented letters are composite glyphs, whose phantom points follow their components.
const VAR_TEXT = 'Hamburgefonstiv 0123 ÀÉßü';
const GREEK = 'Αλφαβήτα';
const CYRILLIC = 'Жизнь';

describe('font-table from each container (D895)', () => {
  it.each([
    ['fixture-sans.ttf', 'fixture sans'],
    ['fixture-sans-bold.woff2', 'fixture sans'],
    ['fixture-cff.otf', 'fixture serif'],
  ])('measures %s as its own advances', (name, family) => {
    const { table } = make(name);
    expect(table).toMatchObject({ format: 1, family });
    expect(table).not.toHaveProperty('bold');
    expect(() => createTableMeasurer({ faces: [table] })).not.toThrow();
    expectClose(widths(table, LATIN), own(name, LATIN));
  });

  it('reads the vertical metrics from hhea', () => {
    const { table } = make('fixture-sans.ttf');
    // Arimo: ascender 1854, descender -434, line gap 67 at 2048 units per em.
    expect(table).toMatchObject({ ascent: 905, descent: 212, lineGap: 33 });
  });

  it('takes the bold column from --bold, a WOFF2 file here', () => {
    const { table } = make('fixture-sans.ttf', {}, 'fixture-sans-bold.woff2');
    expectClose(widths(table, LATIN), own('fixture-sans.ttf', LATIN));
    expectClose(widths(table, LATIN, true), own('fixture-sans-bold.woff2', LATIN));
  });

  it('takes the family from --family, and aliases as given, lower case', () => {
    const { table } = make('fixture-sans.ttf', { family: ' Acme Sans ', aliases: ['Acme'] });
    expect(table).toMatchObject({ family: 'acme sans', aliases: ['acme'] });
  });
});

describe('font-table from a variable font (D895)', () => {
  it.each(['fixture-var.ttf', 'fixture-var-gvar.ttf', 'fixture-var-gvar.woff2'])(
    '%s at --weight 400,700 gives two columns that match the instances',
    (name) => {
      const { table, warnings } = make(name, { weights: [400, 700] });
      expect(table.bold).toBeDefined();
      expect(widths(table, 'm', true)).not.toEqual(widths(table, 'm'));
      expectClose(widths(table, VAR_TEXT), own(name, VAR_TEXT, '400'));
      expectClose(widths(table, VAR_TEXT, true), own(name, VAR_TEXT, '700'));
      // Between the masters.
      const between = make(name, { weights: [550] }).table;
      expectClose(widths(between, VAR_TEXT), own(name, VAR_TEXT, '550'));
      // The subset has a–z and the sample's ASCII only: the rest is listed, at the a–z mean.
      expect(warnings).toEqual([
        expect.stringMatching(/^regular: no glyph for U\+0021–U\+002F, /),
        expect.stringMatching(/^bold: no glyph for /),
      ]);
    }
  );

  it('reads the default instance without --weight', () => {
    const { table } = make('fixture-var.ttf');
    expectClose(widths(table, VAR_TEXT), own('fixture-var.ttf', VAR_TEXT));
    expect(table).not.toHaveProperty('bold');
  });

  it('reads one weight from --weight for the regular column only', () => {
    const { table } = make('fixture-var.ttf', { weights: [700] });
    expectClose(widths(table, VAR_TEXT), own('fixture-var.ttf', VAR_TEXT, '700'));
    expect(table).not.toHaveProperty('bold');
  });

  it('keeps axes other than wght at their defaults, through avar', () => {
    const name = 'fixture-recursive.ttf';
    const { table } = make(name, { weights: [400, 700] });
    expectClose(widths(table, VAR_TEXT), own(name, VAR_TEXT, '400'));
    expectClose(widths(table, VAR_TEXT, true), own(name, VAR_TEXT, '700'));
    // The reader itself takes any axis: MONO changes Recursive's advances.
    const font = openFont(file(name).bytes);
    expect(font.axes.map((a) => a.tag)).toEqual(['MONO', 'wght']);
    for (const instance of ['MONO=1,wght=400', 'MONO=0.5,wght=650']) {
      const pairs = instance.split(',').map((kv): [string, number] => {
        const [tag = '', value = ''] = kv.split('=');
        return [tag, Number(value)];
      });
      const face = font.face(Object.fromEntries(pairs));
      expectClose(
        [...VAR_TEXT].map((c) => face.advance(c.codePointAt(0) ?? 0) ?? NaN),
        own(name, VAR_TEXT, instance)
      );
    }
  });

  it('ignores --weight for a static font, with a warning', () => {
    const { table, warnings } = make('fixture-cff.otf', { weights: [400, 700] });
    expect(table).toEqual(make('fixture-cff.otf').table);
    expect(warnings).toEqual(['the regular font has no wght axis; --weight 400,700 is ignored']);
    const both = make('fixture-sans.ttf', { weights: [400, 700] }, 'fixture-sans-bold.woff2');
    expect(both.warnings).toEqual([
      'the regular font has no wght axis; --weight 400 is ignored',
      'the bold font has no wght axis; --weight 700 is ignored',
    ]);
  });
});

describe('font-table --ranges (format 2, D895)', () => {
  it('measures Greek and Cyrillic as the font does; format 1 by rule', () => {
    const two = make('fixture-sans.ttf', { ranges: ['greek', 'cyrillic'] }).table;
    expect(two).toMatchObject({ format: 2 });
    expect(two.ranges?.map((r) => [r.from, r.to])).toEqual([
      [0x370, 0x3ff],
      [0x400, 0x4ff],
    ]);
    for (const text of [GREEK, CYRILLIC])
      expectClose(widths(two, text), own('fixture-sans.ttf', text));
    const one = make('fixture-sans.ttf').table;
    expect(one.format).toBe(1);
    const mean = widths(one, 'abcdefghijklmnopqrstuvwxyz').reduce((a, b) => a + b) / 26;
    for (const w of widths(one, GREEK)) expect(w).toBe(Math.round(mean));
    // Cyrillic is measured like Latin letters: the wide Ж as m, the others as n.
    expect(widths(one, CYRILLIC)).toEqual(widths(one, 'mnnnn'));
    // Characters outside the ranges measure as in format 1.
    expect(widths(two, LATIN)).toEqual(widths(one, LATIN));
  });

  it('gives a character the font lacks the default width and lists it', () => {
    const { table, warnings } = make('fixture-sans.ttf', { ranges: ['greek', 'latin-ext'] });
    const greek = table.ranges?.[0];
    const at = (code: number): number =>
      parseInt(greek?.regular.slice((code - 0x370) * 2, (code - 0x370) * 2 + 2) ?? '', 36);
    const mean = Math.round(
      widths(table, 'abcdefghijklmnopqrstuvwxyz').reduce((a, b) => a + b) / 26
    );
    // U+0378 is not assigned; Arimo has no glyph for it, and it is not listed.
    expect(at(0x378)).toBe(mean);
    // The subset has every assigned Greek character and no Latin Extended at all.
    expect(warnings).toEqual([
      'regular: no glyph for U+0100–U+024F; measured as the mean a–z advance',
    ]);
  });

  it('uses capped advances to fill missing glyphs with or without Greek enabled', () => {
    const bytes = buildFont({
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 0,
      advances: [0, 1500, 505],
      segments: [{ start: 0x61, end: 0x62, delta: 1 - 0x61 }],
    });
    const files = { regular: { name: 'wide.ttf', bytes } };
    const latin = fontTable(files, { family: 'X' }).table;
    const greek = fontTable(files, { family: 'X', ranges: ['greek'] }).table;
    // (1295 + 505) / 2; neither the missing letters nor the raw advance of 1500 count.
    expect(widths(latin, 'abAλ')).toEqual([1295, 505, 900, 900]);
    expect(widths(greek, 'abAλ')).toEqual(widths(latin, 'abAλ'));
  });

  it('packs the ranges of both weights', () => {
    const { table } = make('fixture-var.ttf', { weights: [400, 700], ranges: ['latin-ext'] });
    expect(table.ranges?.[0]).toMatchObject({ from: 0x100, to: 0x24f });
    expect(table.ranges?.[0]?.bold).toHaveLength(0x150 * 2);
    expect(() => createTableMeasurer({ faces: [table] })).not.toThrow();
  });
});

describe('font-table errors', () => {
  const fails = (bytes: Uint8Array, message: RegExp): void => {
    const run = () => fontTable({ regular: { name: 'x.font', bytes } }, {}, brotli);
    expect(run).toThrow(FontError);
    expect(run).toThrow(message);
  };

  it('rejects a file that is not a font, or a container it does not read', () => {
    fails(new Uint8Array(64), /^x\.font: not a TTF, OTF or WOFF2 font$/);
    fails(new Uint8Array(4), /^x\.font: not a font file$/);
    fails(new TextEncoder().encode('wOFF and then some bytes'), /WOFF 1 is not supported/);
    fails(
      new TextEncoder().encode('ttcf and then some bytes'),
      /font collections are not supported/
    );
  });

  it('rejects a font that names no family unless --family names it, and an unknown range', () => {
    const font = buildFont({
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 0,
      advances: [0, 500],
      segments: [{ start: 0x20, end: 0xff, delta: 1 - 0x20 }],
    });
    fails(font, /^x\.font: the font names no family; pass --family$/);
    const files = { regular: { name: 'x.font', bytes: font } };
    expect(fontTable(files, { family: 'X' }).table).toMatchObject({ family: 'x', format: 1 });
    expect(() => fontTable(files, { family: 'X', ranges: ['klingon'] })).toThrow(
      'unknown range "klingon"'
    );
  });

  it('rejects a font with no usable cmap', () => {
    const font = buildFont({
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 0,
      advances: [500],
      segments: [],
    });
    const view = new DataView(font.buffer, font.byteOffset, font.byteLength);
    // Rename the cmap table in the directory.
    for (let i = 0; i < view.getUint16(4); i++)
      if (view.getUint32(12 + i * 16) === 0x636d6170) view.setUint32(12 + i * 16, 0x786d6170);
    fails(font, /^x\.font: the font has no cmap table$/);
  });

  it('rejects truncated and malformed data', () => {
    const ttf = readFileSync(join(FIXTURES, 'fixture-sans.ttf'));
    fails(ttf.subarray(0, 200), /^x\.font: the font file is truncated$/);
    const woff2 = new Uint8Array(readFileSync(join(FIXTURES, 'fixture-sans-bold.woff2')));
    woff2.fill(0xff, 200, 260);
    fails(woff2, /^x\.font: the WOFF2 data does not decompress$/);
  });
});
