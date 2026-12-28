import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FONT_FAMILY,
  Style,
  resolveFontFamily,
  tableMeasurer,
  type FontKey,
  type Measurer,
} from './index.ts';

// Expected widths are sums of the fonts' published advance widths (thousandths of an em),
// e.g. Arial: H 722, e 556, l 222, o 556; bold l 278, o 611.
const font = (family: string, size = 16, weight = 400): FontKey => ({ family, size, weight });
const arial = font('Arial');

describe('tableMeasurer', () => {
  it('sums Arial advance widths at the font size', () => {
    expect(tableMeasurer.width('Hello', arial, 0)).toBeCloseTo(36.448, 9);
  });

  it('uses the first family in the stack that has a table', () => {
    expect(tableMeasurer.width('Hello', font(DEFAULT_FONT_FAMILY), 0)).toBeCloseTo(36.448, 9); // Arimo
    expect(tableMeasurer.width('Hello', font('"trebuchet ms", "Courier New"'), 0)).toBeCloseTo(
      48,
      9
    );
    expect(tableMeasurer.width('Hello', font('"Comic Neue", Verdana, monospace'), 0)).toBeCloseTo(
      48,
      9
    );
    expect(tableMeasurer.width('Hello', font("'ARIAL' ;"), 0)).toBeCloseTo(36.448, 9);
  });

  it('falls back to Arial for unknown families', () => {
    expect(tableMeasurer.width('Hello', font('Comic Neue, sans-serif'), 0)).toBeCloseTo(36.448, 9);
    expect(tableMeasurer.width('Hello', font(''), 0)).toBeCloseTo(36.448, 9);
    expect(tableMeasurer.width('Hello', font('Consolas'), 0)).toBeCloseTo(36.448, 9);
  });

  // D895: their tables are mermaid/fonts/*.json, passed through `fontTables`; without them, the
  // stacks the v12 themes named measure with the sans table.
  it('measures Trebuchet MS and Verdana with the sans table', () => {
    for (const family of [
      '"trebuchet ms", verdana, arial, sans-serif',
      'Trebuchet MS',
      'Verdana',
    ]) {
      expect(tableMeasurer.width('Hello', font(family), 0), family).toBeCloseTo(36.448, 9);
      expect(tableMeasurer.metrics(font(family)), family).toEqual(tableMeasurer.metrics(arial));
    }
  });

  // #759: every Courier New advance is 600, so 'Hello' at 16px is 5 × 9.6.
  it('measures Courier New from its own row', () => {
    expect(tableMeasurer.width('Hello', font('"Courier New"'), 0)).toBeCloseTo(48, 9);
    expect(tableMeasurer.width('Hello', font('Courier New', 16, 700), 0)).toBeCloseTo(48, 9);
    expect(tableMeasurer.width('±é', font('Courier New'), 0)).toBeCloseTo(19.2, 9);
  });

  it.each([
    'courier',
    'Courier',
    'monospace',
    'ui-monospace',
    'Andale Mono',
    'DejaVu Sans Mono',
    'Liberation Mono',
    'Menlo',
    'Monaco',
    'PT Mono',
  ])('measures %s with the Courier New row', (family) => {
    expect(tableMeasurer.width('Hello', font(family), 0)).toBeCloseTo(48, 9);
    expect(tableMeasurer.metrics(font(family)).ascent).toBeCloseTo(13.328, 9);
  });

  it('reaches the Courier New row through a monospace name later in the stack', () => {
    expect(tableMeasurer.width('Hello', font('Consolas, monospace'), 0)).toBeCloseTo(48, 9);
    expect(tableMeasurer.width('Hello', font('Arial, monospace'), 0)).toBeCloseTo(36.448, 9);
  });

  it('uses the bold table for the Bold bit or a weight of 600 and up', () => {
    expect(tableMeasurer.width('Hello', arial, Style.Bold)).toBeCloseTo(39.12, 9);
    expect(tableMeasurer.width('Hello', font('Arial', 16, 700), 0)).toBeCloseTo(39.12, 9);
    expect(tableMeasurer.width('Hello', font('Arial', 16, 500), 0)).toBeCloseTo(36.448, 9);
  });

  it('covers Latin-1', () => {
    expect(tableMeasurer.width('é', arial, 0)).toBeCloseTo(8.896, 9); // 556
    expect(tableMeasurer.width(' ', arial, 0)).toBeCloseTo(4.448, 9); // no-break space 278
  });

  it('measures wide characters and emoji as one em', () => {
    expect(tableMeasurer.width('中文', arial, 0)).toBeCloseTo(32, 9);
    expect(tableMeasurer.width('한', arial, 0)).toBeCloseTo(16, 9);
    expect(tableMeasurer.width('😀', arial, 0)).toBeCloseTo(16, 9);
  });

  it('measures combining marks, zero-width and control characters as zero', () => {
    expect(tableMeasurer.width('é', arial, 0)).toBeCloseTo(8.896, 9);
    expect(tableMeasurer.width('a​b­c﻿', arial, 0)).toBeCloseTo(25.792, 9); // 556+556+500
    expect(tableMeasurer.width('\t\n', arial, 0)).toBe(0);
    expect(tableMeasurer.width('', arial, 0)).toBe(0);
  });

  it('measures other characters at the mean a–z advance of the face', () => {
    expect(tableMeasurer.width('Ω', arial, 0)).toBeCloseTo(7.824, 9); // Arial a–z mean 489
  });

  describe('Cyrillic', () => {
    // At 1000px a width is the sum of the advances in thousandths of an em.
    const width = (text: string, style = 0): number =>
      tableMeasurer.width(text, font('Arial', 1000), style);

    it.each([
      ['small letters like n', 'дйнояіґћѝұ', 556, 611],
      ['capitals like N', 'ДЙНОЯЄҐЋЍҰ', 722, 722],
      ['wide letters like m', 'жмфшщыюљњЖМФШЩЫЮЉЊ', 833, 889],
    ])('measures %s', (_, letters, regular, bold) => {
      for (const letter of letters) {
        expect(width(letter), letter).toBe(regular);
        expect(width(letter, Style.Bold), letter).toBe(bold);
        expect(width(letter, Style.Mono), letter).toBe(600);
      }
    });

    it('keeps the mean for the characters next to the Cyrillic blocks', () => {
      expect(width('\u03ff')).toBe(489);
      expect(width('\u0530')).toBe(489);
    });

    // The last two numbers are what Arimo and Liberation Sans, regular and bold, draw it at.
    it.each([
      ['Russian', 'Проверка подключения', 10928, 11835],
      ['Ukrainian', 'Перевірка підключення', 10809, 11714],
      ['Serbian', 'Повезивање уређаја', 9614, 10248],
      ['Bulgarian', 'Свързване с устройство', 11317, 12328],
      ['capitals', 'ШИРОКОПОЛОСНЫЙ МАРШРУТИЗАТОР', 19742, 20204],
    ])('gives text the room it is drawn in: %s', (_, text, regular, bold) => {
      for (const [measured, drawn] of [
        [width(text), regular],
        [width(text, Style.Bold), bold],
      ] as const) {
        expect(measured).toBeGreaterThanOrEqual(drawn);
        expect(measured).toBeLessThan(drawn * 1.11);
      }
    });
  });

  it('measures Mono text at 0.6 em, wide characters at 1.2 em', () => {
    expect(tableMeasurer.width('abc', arial, Style.Mono)).toBeCloseTo(28.8, 9);
    expect(tableMeasurer.width('中', arial, Style.Mono)).toBeCloseTo(19.2, 9);
  });

  it('measures subscript and superscript at the smaller size', () => {
    expect(tableMeasurer.width('Hello', arial, Style.Sub)).toBeCloseTo(36.448 / 1.2, 9);
    expect(tableMeasurer.width('Hello', arial, Style.Sup)).toBeCloseTo(36.448 / 1.2, 9);
  });

  it('ignores Italic and Underline for widths', () => {
    expect(tableMeasurer.width('Hello', arial, Style.Italic | Style.Underline)).toBeCloseTo(
      36.448,
      9
    );
  });

  it('takes vertical metrics from the table', () => {
    const m = tableMeasurer.metrics(arial);
    expect(m.ascent).toBeCloseTo(14.48, 9);
    expect(m.descent).toBeCloseTo(3.392, 9);
    expect(m.lineHeight).toBeCloseTo(18.4, 9);
    const t = tableMeasurer.metrics(font('"trebuchet ms", "courier new"', 20));
    expect(t.ascent).toBeCloseTo(16.66, 9);
    expect(t.descent).toBeCloseTo(6, 9);
    expect(t.lineHeight).toBeCloseTo(22.66, 9);
    const c = tableMeasurer.metrics(font('Courier New'));
    expect(c.ascent).toBeCloseTo(13.328, 9);
    expect(c.descent).toBeCloseTo(4.8, 9);
    expect(c.lineHeight).toBeCloseTo(18.128, 9);
  });

  it('measures Arimo, Arial, Liberation Sans and Helvetica with one table (D895)', () => {
    const names = ['Arimo', 'Arial', 'Liberation Sans', '"Liberation Sans"', 'Helvetica'];
    for (const style of [0, Style.Bold]) {
      const widths = names.map((n) => tableMeasurer.width('Hello, Wörld µ', font(n), style));
      expect(new Set(widths).size, `style ${style}`).toBe(1);
    }
    const metrics = names.map((n) => JSON.stringify(tableMeasurer.metrics(font(n))));
    expect(new Set(metrics).size).toBe(1);
  });

  it('has a stable id for the determinism key', () => {
    expect(tableMeasurer.id).toBe('table');
  });
});

describe('custom measurers', () => {
  it('implement the same interface', () => {
    const grid: Measurer = {
      id: 'grid',
      width: (text) => text.length,
      metrics: () => ({ ascent: 1, descent: 0, lineHeight: 1 }),
    };
    expect(grid.width('abc', arial, 0)).toBe(3);
  });
});

describe('resolveFontFamily', () => {
  it('defaults to the Arimo stack (D895)', () => {
    expect(DEFAULT_FONT_FAMILY).toBe('Arimo, Arial, "Liberation Sans", Helvetica, sans-serif');
    expect(resolveFontFamily()).toBe(DEFAULT_FONT_FAMILY);
    expect(resolveFontFamily('  ', '')).toBe(DEFAULT_FONT_FAMILY);
  });

  it('prefers the --mermaid-fontFamily variable, which is what the page draws with', () => {
    expect(resolveFontFamily('Inter, sans-serif', ' Roboto, sans-serif ')).toBe(
      'Roboto, sans-serif'
    );
    expect(resolveFontFamily('Inter, sans-serif', undefined)).toBe('Inter, sans-serif');
    expect(resolveFontFamily('Inter, sans-serif', ' ')).toBe('Inter, sans-serif');
  });
});
