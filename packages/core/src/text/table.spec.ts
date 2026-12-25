import { describe, expect, it } from 'vitest';
import { Style, layoutLabel, type FontKey, type StyleBits } from './index.ts';
import { SLICE, UNITS, glyphEnd, tableMeasurer } from './table.ts';

// Arial at 10px: one em is 10.
const arial: FontKey = { family: 'Arial', size: 10, weight: 400 };
const width = (text: string, style: StyleBits = 0): number =>
  tableMeasurer.width(text, arial, style);
const slice = (text: string, from: number, to: number, style: StyleBits = 0): number =>
  tableMeasurer[SLICE](text, from, to, arial, style);
const units = (text: string, from: number, to: number, style: StyleBits = 0): number =>
  tableMeasurer[UNITS].units(text, from, to, arial, style);

const FAMILY = '👨‍👩‍👧‍👦';
const HEALTH_WORKER = '👩🏽‍⚕️'; // woman, medium skin tone, ZWJ, staff of Aesculapius, VS16
const COUPLE = '👩‍❤️‍👨';
const FLAG = '🇸🇪';
const KEYCAP = '1️⃣';
const TAG_FLAG = '🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}'; // England
const WAVE = '👋🏿';
const PLAIN = '😀';
const SEQUENCES = [FAMILY, HEALTH_WORKER, COUPLE, FLAG, KEYCAP, '#⃣', TAG_FLAG, WAVE, PLAIN];

/** Every way to cut `text` between glyphs into two parts. */
function glyphCuts(text: string): number[] {
  const cuts: number[] = [];
  for (let i = 0; i < text.length; i = glyphEnd(text, i)) cuts.push(i);
  return [...cuts, text.length];
}

describe('emoji sequences in the table measurer (D895, D901)', () => {
  it('measures a family, a profession with a skin tone, a flag, a keycap and a plain emoji as one em', () => {
    expect(width(FAMILY)).toBe(10);
    expect(width(HEALTH_WORKER)).toBe(10);
    expect(width(FLAG)).toBe(10);
    expect(width(KEYCAP)).toBe(10);
    expect(width(PLAIN)).toBe(10);
  });

  it('measures other sequences as one em', () => {
    for (const s of [COUPLE, '#⃣', '*️⃣', TAG_FLAG, WAVE]) expect(width(s), s).toBe(10);
  });

  it('measures a sequence in monospace as one wide cell, 1.2 em', () => {
    for (const s of SEQUENCES) expect(width(s, Style.Mono), s).toBeCloseTo(12, 9);
  });

  it('measures a sequence in bold as one em', () => {
    for (const s of SEQUENCES) expect(width(s, Style.Bold), s).toBe(10);
  });

  it('pairs regional indicators: one em per flag, an odd one out one em', () => {
    expect(width('🇸🇪🇳🇴🇩🇰')).toBe(30);
    expect(width('🇸🇪🇳')).toBe(20);
    expect(width(`a${FLAG}b${FLAG}`)).toBeCloseTo(width('ab') + 20, 9);
  });

  it('keeps CJK at one em per character', () => {
    expect(width('中文字')).toBe(30);
    expect(width('𠀋')).toBe(10);
  });

  it('adds no width for an emoji after a ZWJ only: a letter after one keeps its advance', () => {
    expect(width('a‍b')).toBe(width('ab'));
    expect(width(`${PLAIN}‍`)).toBe(10);
  });

  // D901: a ZWJ joins only after an emoji (past U+FE0F and a skin tone).
  it('joins through a ZWJ only after an emoji', () => {
    expect(width('a‍😀')).toBeCloseTo(width('a') + 10, 9);
    expect(width('‍😀')).toBe(10);
    expect(width('a‍∀')).toBe(width('a∀'));
    expect(width('a‍→b')).toBe(width('a→b'));
    expect(width('中‍😀')).toBe(20);
    expect(width('🇸‍😀')).toBe(20);
    expect(width('😀🏽‍😀')).toBe(10);
    expect(width('❤️‍😀')).toBe(10);
  });

  it('measures a chain of emoji a ZWJ joins as one glyph, a sequence browsers lack included (D901)', () => {
    expect(width('😀‍😀‍😀')).toBe(10);
  });

  it('joins the pictographs and the symbols U+2100–2BFF through a ZWJ, and nothing past them', () => {
    expect(width('🐈‍⬛')).toBe(10); // U+2B1B
    expect(width('🙂‍↔️')).toBe(10); // U+2194
    expect(width('😀‍℀')).toBe(10); // U+2100
    expect(width('😀‍\u2bff')).toBe(10);
    expect(width('😀‍🀄')).toBe(10); // U+1F004
    expect(width('😀‍‼')).toBeCloseTo(10 + width('‼'), 9); // U+203C
    expect(width('😀‍\u2c00')).toBeCloseTo(10 + width('\u2c00'), 9);
    expect(width('😀‍𠀋')).toBe(20); // astral CJK keeps its em
  });

  it('joins a skin tone to the emoji right before it only, U+1F3FB–1F3FF', () => {
    expect(width('🏽')).toBe(10);
    expect(width('👋🏻')).toBe(10);
    expect(width('👋🏿')).toBe(10);
    expect(width('🚀🏽')).toBe(10);
    expect(width(`👋${'🏽'.repeat(50)}`)).toBe(500);
    expect(width('a🏽')).toBeCloseTo(width('a') + 10, 9);
  });

  it('measures a symbol made an emoji by U+FE0F or a skin tone as one em, else as itself', () => {
    expect(width('❤️')).toBe(10);
    expect(width('❤️‍🔥')).toBe(10);
    expect(width('☝🏽')).toBe(10);
    expect(width('❤️‍🔥', Style.Mono)).toBeCloseTo(12, 9);
    expect(width('❤️‍🔥', Style.Bold)).toBe(10);
    expect(width('❤')).toBeLessThan(10);
    expect(width('a❤b')).toBeCloseTo(width('a') + width('❤') + width('b'), 9);
    expect(width('é️')).toBe(width('é'));
  });

  it('gives a keycap mark after a key what makes the key one em, and measures it as itself elsewhere', () => {
    expect(width('1️')).toBe(width('1'));
    expect(width('⃣')).toBeGreaterThan(0);
    expect(width('a⃣')).toBeCloseTo(width('a') + width('⃣'), 9);
  });

  it('measures the other combining marks for symbols as themselves', () => {
    for (const mark of ['\u20d0', '\u20d7', '\u20dd', '\u20e2', '\u20e4', '\u20ff']) {
      expect(width(mark), mark).toBeGreaterThan(0);
      expect(width(`1${mark}`), mark).toBeCloseTo(width('1') + width(mark), 9);
    }
  });

  it('measures a slice cut between code points as the text cut out: nothing before it counts', () => {
    const text = `${FAMILY}${FLAG}🇳${HEALTH_WORKER}❤️‍🔥#️⃣`;
    const cuts = [0];
    for (const ch of text) cuts.push((cuts.at(-1) ?? 0) + ch.length);
    for (const from of cuts)
      for (const to of cuts.filter((c) => c >= from))
        expect(slice(text, from, to), `${from} ${to}`).toBe(width(text.slice(from, to)));
  });

  it('gives every slice the width of the sliced text, and the units of its parts', () => {
    const texts = [
      SEQUENCES.join(''),
      SEQUENCES.join(' '),
      `${FAMILY.repeat(3)} 中文 ${FLAG.repeat(3)}x${KEYCAP}y`,
      '🇸🇪🇳🇴🇩',
    ];
    for (const style of [0, Style.Bold, Style.Mono, Style.Sub]) {
      for (const text of texts) {
        const cuts = glyphCuts(text);
        for (const from of cuts) {
          for (const to of cuts.filter((c) => c >= from)) {
            const at = JSON.stringify({ text, from, to, style });
            expect(slice(text, from, to, style), at).toBe(width(text.slice(from, to), style));
            for (const mid of cuts.filter((c) => c >= from && c <= to)) {
              expect(units(text, from, mid, style) + units(text, mid, to, style), at).toBe(
                units(text, from, to, style)
              );
            }
          }
        }
      }
    }
  });

  it('keeps each sequence in one glyph', () => {
    for (const s of SEQUENCES) expect(glyphEnd(s, 0), s).toBe(s.length);
    expect(glyphCuts(FLAG.repeat(3))).toEqual([0, 4, 8, 12]);
    expect(glyphCuts('éx')).toEqual([0, 2, 3]);
  });
});

describe('wrapping emoji sequences (D895)', () => {
  const lines = (raw: string, max: number, style: StyleBits = 0): string[] =>
    layoutLabel(raw, arial, max, tableMeasurer, { style }).lines.map((line) =>
      line.map((r) => r.text).join('')
    );

  it('wraps a label of ten families between sequences only', () => {
    const label = FAMILY.repeat(10);
    for (const max of [10, 25, 35, 45, 99]) {
      const wrapped = lines(label, max);
      expect(wrapped.join(''), String(max)).toBe(label);
      const perLine = Math.max(1, Math.floor(max / 10));
      for (const line of wrapped.slice(0, -1))
        expect(line, String(max)).toBe(FAMILY.repeat(perLine));
    }
    expect(lines(label, 35)).toHaveLength(4);
  });

  it('wraps the other sequences between sequences only', () => {
    for (const s of SEQUENCES) {
      const wrapped = lines(s.repeat(5), 25, Style.Bold);
      expect(wrapped, s).toEqual([s.repeat(2), s.repeat(2), s]);
    }
  });

  // 〽 (U+303D) and ㊗ (U+3297) sit in the CJK block, where every character is a break
  // opportunity; the U+FE0F after one still belongs to its glyph.
  it('keeps U+FE0F with a CJK-block emoji at a break opportunity', () => {
    for (const s of ['〽\ufe0f', '㊗\ufe0f', '㊙\ufe0f']) {
      expect(lines(`${s}A`, 10), s).toEqual([s, 'A']);
      expect(lines(`${s}${s}${s}`, 15), s).toEqual([s, s, s]);
    }
  });

  // Pieces end where glyphs end: a zero-width mark after closing punctuation stays with it, and
  // a mark with a width of its own (U+20D7) is a glyph of its own.
  it('cuts pieces where glyphs end, around CJK closing punctuation and marks', () => {
    expect(lines('中。\u0301A', 20)).toEqual(['中。\u0301', 'A']);
    for (const text of ['中\u20d7', '中\u20d7中']) {
      const wrapped = lines(text, 10);
      expect(wrapped.join(''), text).toBe(text);
      expect(wrapped[0], text).toBe('中');
    }
  });

  it('measures a wrapped line of sequences as one em each', () => {
    const box = layoutLabel(`${FAMILY.repeat(3)} ${FLAG.repeat(2)}`, arial, 40, tableMeasurer);
    expect(box.widths).toEqual([30, 20]);
  });
});

describe('Georgian script in the table measurer (#9234)', () => {
  it('measures Georgian blocks wider than the mean lower-case Latin advance, per weight', () => {
    const meanRegular = width('Ω');
    const meanBold = width('Ω', Style.Bold);
    // Georgian (Asomtavruli + Mkhedruli + punctuation), Extended (Mtavruli), Supplement (Nuskhuri).
    for (const ch of ['\u10a0', 'ა', 'ქ', '\u10ff', '\u1c90', 'Ქ', '\u1cbf', '\u2d00', '\u2d2f']) {
      expect(width(ch), ch).toBeGreaterThan(meanRegular);
      expect(width(ch), ch).toBeCloseTo(6.8, 9);
      expect(width(ch, Style.Bold), `${ch} bold`).toBeGreaterThan(meanBold);
      expect(width(ch, Style.Bold), `${ch} bold`).toBeCloseTo(7.5, 9);
      expect(
        tableMeasurer.width(ch, { family: 'Arial', size: 10, weight: 600 }, 0),
        ch
      ).toBeCloseTo(7.5, 9);
      expect(width(ch, Style.Mono), `${ch} mono`).toBeCloseTo(6, 9);
      expect(width(ch, Style.Sub), `${ch} sub`).toBeCloseTo(6.8 / 1.2, 9);
    }
  });

  it('does not apply the Georgian advance outside the Georgian blocks', () => {
    const meanRegular = width('Ω');
    for (const ch of ['\u109f', '\u1c8f', '\u1cc0', '\u2cff', '\u2d30'])
      expect(width(ch), ch).toBeCloseTo(meanRegular, 9);
    // U+1100 is Hangul Jamo (wide, 1 em), immediately after U+10FF.
    expect(width('\u1100')).toBe(10);
  });

  it('preserves slice and unit additivity for mixed Georgian text', () => {
    const text = 'A: ქართული ᲥᲐ 中 😀';
    for (const style of [0, Style.Bold, Style.Mono, Style.Sub]) {
      const cuts = glyphCuts(text);
      for (const from of cuts) {
        for (const to of cuts.filter((c) => c >= from)) {
          const at = JSON.stringify({ from, to, style });
          expect(slice(text, from, to, style), at).toBe(width(text.slice(from, to), style));
          for (const mid of cuts.filter((c) => c >= from && c <= to)) {
            expect(units(text, from, mid, style) + units(text, mid, to, style), at).toBe(
              units(text, from, to, style)
            );
          }
        }
      }
    }
  });

  it('wraps Georgian labels using the wider advance', () => {
    const label = 'გრძელი ქართული წარწერა კანბანის ბარათზე';
    const font: FontKey = { family: 'Arial', size: 14, weight: 400 };
    const box = layoutLabel(label, font, 165, tableMeasurer);
    const wrapped = box.lines.map((line) => line.map((r) => r.text).join(''));
    expect(wrapped).toEqual(['გრძელი ქართული', 'წარწერა კანბანის', 'ბარათზე']);
  });
});
