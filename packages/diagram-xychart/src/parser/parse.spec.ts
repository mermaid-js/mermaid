import { describe, expect, it } from 'vitest';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { preprocess } from '@mermaid-js/core/preprocess';
import {
  parseXyChart,
  XYCHART_DUPLICATE_CATEGORY,
  XYCHART_NO_PLOT,
  XYCHART_PLOT_BEFORE_AXIS,
  XYCHART_UNCLOSED_DESCRIPTION,
} from '../testing.ts';

const model = (src: string) => {
  const r = parseXyChart(src);
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return r.model;
};
const ids = (src: string) => parseXyChart(src).ast.children.map((n: AstNode) => n.id);
/** Each plot's `[x, y]` pairs, `null` for a missing value (as `getXYChartData()` shows them). */
const pairs = (src: string) => model(src).plots.map((p) => p.data.map((d) => [d.x, d.y ?? null]));

/**
 * The parser seam (spec #426 T2): the model holds what v12's `xychartDb.ts` held after the same
 * statements. Expected values were read from mermaid 12.2.0 (`getXYChartData()` and friends).
 */
describe('xychart parser: model', () => {
  it('infers the x range from the first plot only', () => {
    const m = model('xychart\nbar [1,2]\nline [1,2,3,4]');
    expect(m.xAxis).toEqual({ kind: 'linear', title: '', min: 1, max: 2 });
    expect(m.yAxis).toEqual({ kind: 'linear', title: '', min: 1, max: 4, explicit: false });
    expect(m.plots.map((p) => [p.ast, p.kind, p.index, p.data])).toEqual([
      [
        'plot:1',
        'bar',
        0,
        [
          { x: '1', y: 1 },
          { x: '2', y: 2 },
        ],
      ],
      [
        'plot:2',
        'line',
        1,
        [
          { x: '1', y: 1 },
          { x: '1.3333333333333333', y: 2 },
          { x: '1.6666666666666665', y: 3 },
          { x: '2', y: 4 },
        ],
      ],
    ]);
  });

  it('keeps for each plot the x axis it saw (D386)', () => {
    const src =
      'xychart\nbar [1,2,3]\nbar [4,5]\nx-axis [a,b,c,d]\nbar [9,8,7,6,5]\nx-axis 10 --> 20\nline [1,2]';
    expect(pairs(src)).toEqual([
      [
        ['1', 1],
        ['2', 2],
        ['3', 3],
      ],
      [
        ['1', 4],
        ['3', 5],
      ],
      [
        ['a', 9],
        ['b', 8],
        ['c', 7],
        ['d', 6],
      ],
      [
        ['10', 1],
        ['20', 2],
      ],
    ]);
    const m = model(src);
    expect(m.xAxis).toEqual({ kind: 'linear', title: '', min: 10, max: 20, ast: 'x-axis@2' });
    expect([m.yAxis.min, m.yAxis.max]).toEqual([1, 9]);
  });

  it('warns once for the plots before the last x-axis with data, naming each (D386)', () => {
    const r = parseXyChart('xychart\nbar [1,2]\nline [2]\nx-axis [a,b]\nbar [3]\nx-axis "T"');
    expect(r.diagnostics.map((d) => [d.severity, d.code, r.ast.children[3]?.range])).toEqual([
      ['warning', XYCHART_PLOT_BEFORE_AXIS, r.ast.children[3]?.range],
    ]);
    const [w] = r.model.warnings;
    expect(w?.range).toEqual({ start: 27, end: 39 });
    expect(w?.related?.map((x) => x.range)).toEqual([
      { start: 8, end: 17 },
      { start: 18, end: 26 },
    ]);
    expect(model('xychart\nx-axis [a]\nbar [1]\nx-axis "T"').warnings).toEqual([]);
  });

  it('does not warn when the later x-axis gives the plot the x values it already has', () => {
    expect(model('xychart\nx-axis [a]\nbar [1]\nx-axis [a]').warnings).toEqual([]);
    // The first plot inferred `1 --> 2`; the same range again changes nothing.
    expect(model('xychart\nbar [1, 2]\nx-axis "T" 1 --> 2').warnings).toEqual([]);
    const r = parseXyChart('xychart\nx-axis [a]\nbar [1]\nx-axis [b]\nbar [2]\nx-axis [b]');
    expect(r.model.warnings.map((w) => [w.code, w.related?.map((x) => x.message)])).toEqual([
      [XYCHART_PLOT_BEFORE_AXIS, ['Plot 1 comes before the `x-axis`.']],
    ]);
  });

  it('warns once where the first repeated category puts bars and line points together (#9608)', () => {
    const src =
      'xychart-beta\nx-axis [J, F, M, A, M, J]\nbar [10, 20, 30, 40, 50, 60]\nline [1, 2, 3, 4, 5, 6]';
    const first = src.indexOf('M');
    const repeat = src.lastIndexOf('M');
    expect(model(src).warnings).toMatchObject([
      {
        code: XYCHART_DUPLICATE_CATEGORY,
        severity: 'warning',
        range: { start: repeat, end: repeat + 1 },
        related: [{ range: { start: first, end: first + 1 } }],
      },
    ]);
  });

  it('compares trimmed labels on the final band axis, even after a title-only axis', () => {
    const m = model('xychart\nx-axis [Jan, " Jan "]\nx-axis "Month"\nbar [1, 2]');
    expect(m.warnings.map((w) => w.code)).toEqual([XYCHART_DUPLICATE_CATEGORY]);
    expect(model('xychart\nx-axis [a, a]\nx-axis [Jan, Jun]\nbar [1, 2]').warnings).toEqual([]);
    expect(model('xychart\nx-axis [a, a]\nx-axis 0 --> 1\nline [1, 2]').warnings).toEqual([]);
  });

  it('cuts values to the categories and leaves missing ones out; keeps duplicates (D383)', () => {
    expect(pairs('xychart\nx-axis [a,b,c]\nbar [1]')).toEqual([
      [
        ['a', 1],
        ['b', null],
        ['c', null],
      ],
    ]);
    const m = model('xychart\nx-axis [Q1, Q2]\nbar [10, 50, 999, 800]\nx-axis [a, a, b]');
    expect(m.plots[0]?.data).toEqual([
      { x: 'Q1', y: 10 },
      { x: 'Q2', y: 50 },
    ]);
    expect(m.plots[0]?.values).toEqual([10, 50, 999, 800]);
    expect(m.yAxis.max).toBe(50);
    expect(m.xAxis).toMatchObject({ kind: 'band', categories: ['a', 'a', 'b'] });
  });

  it('keeps a reversed range, and a later title-only axis keeps the data', () => {
    const m = model('xychart\nx-axis 10 --> 1\ny-axis 100 --> 0\nbar [1, 2]');
    expect(m.xAxis).toMatchObject({ kind: 'linear', min: 10, max: 1 });
    expect(m.yAxis).toMatchObject({ min: 100, max: 0, explicit: true });
    expect(pairs('xychart\nx-axis 10 --> 1\nbar [1, 2]')).toEqual([
      [
        ['10', 1],
        ['1', 2],
      ],
    ]);
    expect(model('xychart\nx-axis "T" [a]\nx-axis "U"\nbar [1, 2]').xAxis).toEqual({
      kind: 'band',
      title: 'U',
      categories: ['a'],
      ast: 'x-axis@2',
    });
    expect(model('xychart\ny-axis 0 --> 10\ny-axis "T"\nbar [50]').yAxis).toEqual({
      kind: 'linear',
      title: 'T',
      min: 0,
      max: 10,
      explicit: true,
      ast: 'y-axis@2',
    });
  });

  it('turns the chart only for `horizontal` as written, the last header winning', () => {
    expect(model('xychart horizontal\nbar [1]').orientation).toBe('horizontal');
    expect(model('xychart HORIZONTAL\nbar [1]').orientation).toBe('vertical');
    expect(model('xychart horizontal xychart vertical\nbar [1]').orientation).toBe('vertical');
    expect(model('xychart\nbar [1]').orientation).toBeUndefined();
  });

  it('joins unquoted words with one space (#683) and trims what v12 trimmed', () => {
    const m = model(
      'xychart\ntitle Sales 2024 & co\nx-axis Month name [jan feb, " mar "]\nline " n " [1 " p ", 2]\nbar b [3 "x"]'
    );
    expect(m.title).toBe('Sales 2024 & co');
    expect(m.xAxis).toMatchObject({ title: 'Month name', categories: ['jan feb', 'mar'] });
    expect(m.plots.map((p) => [p.name, p.pointLabels])).toEqual([
      ['n', ['p', '']],
      ['b', undefined],
    ]);
  });

  it('lets the last title, accTitle and accDescr win; the in-text title over front matter', () => {
    const src =
      'xychart\ntitle one\ntitle "two"\naccTitle: a\naccTitle: b\naccDescr: c\naccDescr {\n  d\n    e\n}\nbar [1]';
    const m = model(src);
    expect([m.title, m.titleAst, m.accTitle, m.accDescr]).toEqual(['two', 'title@2', 'b', 'd\ne']);
    expect(model('---\ntitle: FM\n---\nxychart\nbar [1]').title).toBe('FM');
    expect(model('---\ntitle: FM\n---\nxychart\ntitle "  "\nbar [1]').title).toBe('');
  });

  it('reads an unclosed accDescr as v12: its text, then an empty description', () => {
    const r = parseXyChart('xychart\nbar [1]\naccDescr {\nnever closed');
    expect(r.model.accDescr).toBe('');
    expect(r.diagnostics.map((d) => [d.severity, d.code])).toEqual([
      ['warning', XYCHART_UNCLOSED_DESCRIPTION],
    ]);
  });

  it('accepts statements with no separator and repeated headers, as jison does', () => {
    expect(model('xychart\ntitle a x-axis [q] bar [5]').plots[0]?.data).toEqual([{ x: 'q', y: 5 }]);
    expect(model('xychart\nxychart-beta\n;bar [1] line [2]').plots).toHaveLength(2);
  });

  it('reports "no plot" beside the warning when an unclosed directive took every plot (D884)', () => {
    const found = (src: string) =>
      parseXyChart(src)
        .diagnostics.map((d) => `${d.severity} ${d.code}`)
        .sort();
    for (const src of ['%%{init: {}\nxychart\nbar [1]', 'xychart\n%%{init: {}\nbar [1]']) {
      expect(found(src)).toEqual([`error ${XYCHART_NO_PLOT}`, 'warning UNCLOSED_DIRECTIVE']);
      const pre = preprocess(src);
      expect(parseXyChart(src, { preprocessed: pre }).diagnostics.map((d) => d.code)).toEqual([
        XYCHART_NO_PLOT,
      ]);
    }
    // A plot before the directive is kept: the warning is all there is.
    const after = 'xychart\nbar [1]\n%%{init: {}\nline [2]';
    expect(found(after)).toEqual(['warning UNCLOSED_DIRECTIVE']);
    expect(model(after).plots).toHaveLength(1);
  });

  /**
   * #683 row 1, v12's fix mermaid-js/mermaid#8575: a blank between two words of unquoted text is
   * one space (12.2.0 joined the words, `SalesReport`). The ends are trimmed, quoted text is
   * kept as written, and a line break still ends the statement unless blanks come before it.
   */
  describe('unquoted text keeps the spaces between its words (#683)', () => {
    const title = (body: string) => model(`xychart\n${body}\nbar [1]`).title;

    it('in the title', () => {
      expect(title('title Sales Report')).toBe('Sales Report');
    });

    it('in axis titles and categories', () => {
      const m = model('xychart\nx-axis Big Months [jan feb, mar]\ny-axis Total Sales\nbar [3, 7]');
      expect(m.xAxis).toMatchObject({
        kind: 'band',
        title: 'Big Months',
        categories: ['jan feb', 'mar'],
      });
      expect(m.yAxis.title).toBe('Total Sales');
    });

    it('in plot names', () => {
      const m = model('xychart\nline Net Profit [1, 2]\nbar Gross Sales [3]');
      expect(m.plots.map((p) => p.name)).toEqual(['Net Profit', 'Gross Sales']);
    });

    it('keeps the punctuation and digits between the words', () => {
      expect(title('title Q1 2024 - R&D + Ops = Total_Cost')).toBe(
        'Q1 2024 - R&D + Ops = Total_Cost'
      );
    });

    it('adds no space where the text had none', () => {
      expect(title('title R&D-2024 plan')).toBe('R&D-2024 plan');
    });

    it('makes a run of blanks one space and trims the ends', () => {
      expect(title('title Sales   \t  Report')).toBe('Sales Report');
      expect(model('xychart\ny-axis   Total   Sales   \nbar [1]').yAxis.title).toBe('Total Sales');
    });

    it('reads a line break after a blank as one space', () => {
      expect(title('title Sales \nReport')).toBe('Sales Report');
    });

    it('still ends the statement at a line break with no blank before it', () => {
      const r = parseXyChart('xychart\ntitle Sales\nReport\nbar [1]');
      expect(r.diagnostics.some((d) => d.severity === 'error')).toBe(true);
    });

    it('brings back no empty quoted string between two words', () => {
      expect(title('title a "" b')).toBe('a b');
    });

    it('leaves quoted text as written', () => {
      expect(title('title "Sales   Report"')).toBe('Sales   Report');
    });

    it('names the symbols with the spaces', () => {
      const r = parseXyChart('xychart\nx-axis [jan feb, mar]\nbar Net Profit [1, 2]');
      expect(r.symbols.map((s) => s.name)).toEqual(['jan feb', 'mar', 'Net Profit']);
    });
  });

  it('rejects a chart without a plot with v12 message (R-PARSE-4)', () => {
    const r = parseXyChart('xychart\ntitle T');
    expect(r.diagnostics.map((d) => [d.code, d.message])).toEqual([
      [XYCHART_NO_PLOT, 'No Plot to render, please provide a plot with some data'],
    ]);
  });

  it('reports unclosed descriptions and strings without diagram-relative line numbers (D947)', () => {
    const desc = parseXyChart('xychart\nbar [1]\naccDescr {\n  still open').diagnostics;
    expect(desc.map((d) => [d.code, d.message])).toEqual([
      [
        'XYCHART_UNCLOSED_DESCRIPTION',
        'Unclosed description: the `accDescr {` has no closing `}`, so the chart has no description. Add `}` after the description.',
      ],
    ]);
    const str = parseXyChart('xychart\ntitle "open\nbar [1]').diagnostics.filter(
      (d) => d.code === 'UNCLOSED_STRING'
    );
    expect(str.map((d) => d.message)).toEqual([
      'Unclosed string: the `"` has no closing `"`. Add it after the text.',
    ]);
  });
});

describe('xychart parser: AST', () => {
  it('names statements, with @n for repeats and plots by position', () => {
    expect(
      ids(
        'xychart\naccTitle: a\ntitle t\nx-axis [a]\nbar [1]\nline [2]\nx-axis "b"\ny-axis 0 --> 1\ntitle u\naccDescr: d\naccTitle: e\nxychart'
      )
    ).toEqual([
      'header',
      'accTitle',
      'title',
      'x-axis',
      'plot:1',
      'plot:2',
      'x-axis@2',
      'y-axis',
      'title@2',
      'accDescr',
      'accTitle@2',
    ]);
  });

  it('records categories and plot names as symbols, quotes in the range', () => {
    const src = 'xychart\nx-axis [jan, "Q 2"]\nbar "Sales" [1, 2]';
    const r = parseXyChart(src);
    expect(r.symbols.map((s) => [s.kind, s.name, src.slice(s.range.start, s.range.end)])).toEqual([
      ['category', 'jan', 'jan'],
      ['category', 'Q 2', '"Q 2"'],
      ['plot', 'Sales', '"Sales"'],
    ]);
    expect(r.statements.map((s) => s.kind)).toEqual(['header', 'axis', 'plot']);
  });
});
