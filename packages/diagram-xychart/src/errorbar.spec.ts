import { describe, expect, it } from 'vitest';
import { renderXyChartForTest } from './render/harness.ts';
import { elements } from './render/read-svg.ts';
import { parseXyChart } from './testing.ts';

const errors = (src: string) =>
  parseXyChart(src)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message);
const plots = (src: string) => {
  expect(errors(src)).toEqual([]);
  return parseXyChart(src).model.plots;
};
const bars = async (src: string) =>
  elements((await renderXyChartForTest(src)).svg, 'path').filter((p) => p.class === 'error-bar');

describe('errorbar: text that was already valid keeps its meaning', () => {
  it.each([
    ['bar errorbar [1, 2]', 'errorbar'],
    ['line errorbar [1, 2]', 'errorbar'],
    ['bar My errorbar [1, 2]', 'My errorbar'],
    ['bar "errorbar: 2" [1, 2]', 'errorbar: 2'],
  ])('reads %s as a plot name', (statement, name) => {
    expect(plots(`xychart\n ${statement}`).map((p) => [p.name, p.errorBars])).toEqual([
      [name, undefined],
    ]);
  });

  it.each([
    ['x-axis errorbar [a, b]', 'errorbar'],
    ['x-axis My errorbar [a, b]', 'My errorbar'],
    ['x-axis My \nerrorbar [a, b]', 'My errorbar'],
  ])('reads %s as an axis title', (statement, title) => {
    const src = `xychart\n ${statement}\n bar [1, 2]`;
    expect(errors(src)).toEqual([]);
    expect(parseXyChart(src).model.xAxis.title).toBe(title);
  });

  it('leaves the colon to a comment glued to it, as v12 did', () => {
    const src = 'xychart\n title errorbar:%% note\n bar [1]';
    expect(errors(src)).toEqual([]);
    expect(parseXyChart(src).model.title).toBe('errorbar');
  });

  it('leaves comments, descriptions and titles alone', () => {
    const src = 'xychart\n title errorbar\n accDescr: errorbar: [1]\n %% errorbar: [9]\n bar [1]';
    expect(plots(src)[0]?.errorBars).toBeUndefined();
  });
});

describe('errorbar: model', () => {
  it('reads margins and bounds, on their own line or after the plot', () => {
    for (const gap of ['\n ', ' ', ';']) {
      expect(plots(`xychart\n bar [10, 20]${gap}errorbar: [2, 15 --> 30]`)[0]?.errorBars).toEqual([
        { lower: 8, upper: 12 },
        { lower: 15, upper: 30 },
      ]);
    }
  });

  it('accepts negative bounds, any case and blanks before the colon', () => {
    expect(plots('xychart\n bar [-1]\n ErrorBar : [-3 --> 0.5]')[0]?.errorBars).toEqual([
      { lower: -3, upper: 0.5 },
    ]);
  });

  it('belongs to the plot before it', () => {
    const [first, second] = plots('xychart\n bar [1]\n line [2]\n errorbar: [1]');
    expect(first?.errorBars).toBeUndefined();
    expect(second?.errorBars).toEqual([{ lower: 1, upper: 3 }]);
  });

  it('widens an automatic y range to the bounds and leaves a given one alone', () => {
    const auto = parseXyChart('xychart\n bar [10, 20]\n errorbar: [2 --> 10, 20-->41]').model;
    expect([auto.yAxis.min, auto.yAxis.max]).toEqual([2, 41]);
    const given = parseXyChart('xychart\n y-axis 0 --> 30\n bar [10]\n errorbar: [99]').model;
    expect([given.yAxis.min, given.yAxis.max]).toEqual([0, 30]);
  });

  it('counts entries against the values as written when a band cuts them', () => {
    const [p] = plots('xychart\n x-axis [a, b]\n bar [1, 2, 900]\n errorbar: [1, 1, 1]');
    expect(p?.errorBars).toHaveLength(3);
    expect(
      parseXyChart('xychart\n x-axis [a, b]\n bar [1, 2, 900]\n errorbar: [1, 1, 1]').model.yAxis
        .max
    ).toBe(3);
  });

  it.each([
    ['errorbar: [1]', 'needs a `bar` or `line` before it'],
    [
      'bar p50 [1, 2]\n errorbar: [1]',
      "one entry per value of bar plot 'p50': it has 1, the plot 2",
    ],
    ['line [1]\n errorbar: [-1]', 'entry 1 for line plot 1 is a negative margin (-1)'],
    ['bar [4]\n errorbar: [5 --> 3]', 'has lower bound 5 above upper bound 3'],
    ['bar [20]\n errorbar: [21 --> 25]', 'does not contain the value 20'],
    ['bar [1]\n errorbar: [1]\n errorbar: [1]', 'already has an `errorbar:`'],
  ])('rejects %s', (body, message) => {
    expect(errors(`xychart\n ${body}`).join('\n')).toContain(message);
  });

  it.each([
    'errorbar: 1',
    'errorbar: []',
    'errorbar: [[1, 2]]',
    'errorbar: [1 -->]',
    'errorbar: [1 --> 2 --> 3]',
  ])('rejects the syntax of %s', (statement) => {
    expect(errors(`xychart\n bar [1]\n ${statement}`)).not.toEqual([]);
  });
});

describe('errorbar: drawing', () => {
  it('draws one whisker per value with two caps, vertical and horizontal', async () => {
    for (const header of ['xychart', 'xychart horizontal']) {
      const drawn = await bars(`${header}\n y-axis 0 --> 50\n bar [20, 30]\n errorbar: [4, 5]`);
      expect(drawn).toHaveLength(2);
      for (const p of drawn) expect(String(p.d).match(/M/g)).toHaveLength(3);
    }
  });

  it('draws no cap for a bound outside the plot', async () => {
    const [p] = await bars('xychart\n y-axis 0 --> 30\n line [20]\n errorbar: [10 --> 99]');
    expect(String(p?.d).match(/M/g)).toHaveLength(2);
  });

  it('draws every whisker over every bar and under every label', async () => {
    const { svg } = await renderXyChartForTest(
      'xychart\n x-axis [a]\n y-axis 0 --> 50\n bar [40]\n errorbar: [8]\n bar [35]\n line [20 "peak"]',
      { cssVariables: false }
    );
    const whisker = svg.indexOf('class="error-bar"');
    expect(whisker).toBeGreaterThan(svg.lastIndexOf('<rect'));
    expect(svg.indexOf('>peak<')).toBeGreaterThan(whisker);
  });

  it('keeps huge numbers finite', () => {
    const big = '9'.repeat(400);
    const m = parseXyChart(`xychart\n bar [${big}, 5]\n errorbar: [${big}, 1]`).model;
    const bounds = m.plots[0]?.errorBars?.flatMap((b) => [b.lower, b.upper]) ?? [];
    expect(bounds).toHaveLength(4);
    expect(bounds.every(Number.isFinite)).toBe(true);
  });

  it('counts entries against the data point cap', () => {
    const r = parseXyChart('xychart\n bar [1, 2]\n errorbar: [1, 1]', { maxNodes: 3 });
    expect(r.diagnostics.map((d) => d.code)).toContain('NODE_LIMIT');
  });

  it.each(['xychart', 'xychart horizontal'])(
    'puts the ends of a %s whisker at its bounds on the value axis',
    async (header) => {
      const { layout } = await renderXyChartForTest(
        `${header}\n y-axis 0 --> 50\n bar [20]\n errorbar: [10 --> 30]`
      );
      const horizontal = header !== 'xychart';
      const tick = (v: number) => {
        const t = layout.yAxis.ticks.find((k) => k.value === v)?.line;
        return horizontal ? t?.x1 : t?.y1;
      };
      const [stem, low, high] = layout.plots[0]?.errorBars?.[0]?.segments ?? [];
      const across = (s: typeof stem) => (horizontal ? [s?.x1, s?.x2] : [s?.y1, s?.y2]);
      expect(across(stem)).toEqual([tick(10), tick(30)]);
      expect(across(low)).toEqual([tick(10), tick(10)]);
      expect(across(high)).toEqual([tick(30), tick(30)]);
    }
  );

  it.each([
    'xychart\n line [20 "peak"]\n errorbar: [1]',
    '%%{init: {"xyChart": {"showDataLabel": true}}}%%\nxychart\n bar [20]\n errorbar: [1]',
  ])('writes each plot id as data-ast once, with labels over the whiskers', async (src) => {
    const { svg } = await renderXyChartForTest(src);
    expect(svg.match(/data-ast="plot:1"/g)).toHaveLength(1);
    expect(svg).toContain('-labels"');
  });

  it.each(['xychart', 'xychart horizontal', 'xychart\n x-axis 1 --> 60'])(
    'keeps the caps of neighbouring points apart on a dense linear axis: %s',
    async (header) => {
      const values = Array.from({ length: 60 }, () => 20).join(', ');
      const margins = Array.from({ length: 60 }, () => 1).join(', ');
      const { layout } = await renderXyChartForTest(
        `${header}\n line [${values}]\n errorbar: [${margins}]`
      );
      const horizontal = header.includes('horizontal');
      const spans = (layout.plots[0]?.errorBars ?? []).map(({ box }) =>
        horizontal ? [box.y, box.y + box.height] : [box.x, box.x + box.width]
      );
      spans.sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0));
      expect(spans).toHaveLength(60);
      spans.slice(1).forEach((s, i) => expect(s[0]).toBeGreaterThan(spans[i]?.[1] ?? Infinity));
    }
  );

  it('emits nothing without an errorbar', async () => {
    const { svg } = await renderXyChartForTest('xychart\n bar [1, 2]\n line [2, 1]');
    expect(svg).not.toMatch(/error/);
  });
});

const huge = (digit: number) => `${digit}${'0'.repeat(300)}`;

describe('errorbar: extreme values, diagnostics and source mapping', () => {
  it.each([
    [`bar [${huge(2)}]\n errorbar: [${huge(3)} --> ${huge(1)}]`, 'above upper bound'],
    [
      `bar [${huge(2)}]\n errorbar: [${huge(3)} --> ${huge(4)}]`,
      '3e+300 --> 4e+300 does not contain the value 2e+300',
    ],
    [`bar [1]\n errorbar: [-${huge(2)}]`, 'negative margin (-2e+300)'],
  ])('checks bounds as written, beyond the size they are held at', (body, message) => {
    expect(errors(`xychart\n ${body}`)).toEqual([expect.stringContaining(message)]);
  });

  it.each(['xychart', 'xychart horizontal'])(
    'draws a %s whisker across a plot that a huge margin overflows',
    async (header) => {
      const { layout, svg } = await renderXyChartForTest(
        `${header}\n y-axis 0 --> 0.0000000001\n bar [0]\n errorbar: [${huge(1)}]`
      );
      expect(svg).not.toMatch(/NaN|Infinity/);
      const segments = layout.plots[0]?.errorBars?.[0]?.segments ?? [];
      expect(segments).toHaveLength(1);
      const { x, y, width, height } = layout.plot;
      const [stem] = segments;
      const across = header === 'xychart' ? [stem?.y1, stem?.y2] : [stem?.x1, stem?.x2];
      const edges = header === 'xychart' ? [y, y + height] : [x, x + width];
      expect(across.sort((a = 0, b = 0) => a - b)).toEqual(edges);
    }
  );

  it('reports every independent errorbar: that does not fit', () => {
    const src = 'xychart\n bar [1]\n errorbar: [-1]\n line [2]\n errorbar: [-1]';
    expect(errors(src)).toHaveLength(2);
  });

  it('reports it after an unrelated parse error too', () => {
    const src = 'xychart\n bar [1]\n x-axis [a,]\n errorbar: [-1]';
    expect(errors(src)).toContainEqual(expect.stringContaining('negative margin'));
  });

  const past = (digit: number) => `${digit}${'0'.repeat(309)}`;

  it.each([
    `bar [${past(2)}]\n errorbar: [${past(3)} --> ${past(1)}]`,
    `bar [${past(2)}]\n errorbar: [1 --> 3]`,
    `bar [1]\n errorbar: [0 --> ${past(1)}]`,
  ])('rejects bounds too large to compare', (body) => {
    expect(errors(`xychart\n ${body}`)).toEqual([expect.stringContaining('too large')]);
  });

  it('keeps the painted edge of a cap on the plot edge inside the drawing bounds', async () => {
    const hidden = 'showLabel: false, showTick: false, showAxisLine: false, showTitle: false';
    const { layout } = await renderXyChartForTest(
      `---\nconfig:\n  xyChart:\n    xAxis: {${hidden}}\n    yAxis: {${hidden}}\n---\nxychart\n y-axis 0 --> 40\n bar [20]\n errorbar: [20]`
    );
    expect(layout.bounds.y).toBeLessThanOrEqual(layout.plot.y - 1.75);
  });

  it('reports it once a later plot parses after a failed one', () => {
    const src = 'xychart\n line [oops]\n bar [1]\n errorbar: [-1]';
    expect(errors(src)).toContainEqual(expect.stringContaining('negative margin'));
  });

  it('says nothing more when the plot it follows failed', () => {
    const src = 'xychart\n bar [1]\n line [oops]\n errorbar: [1, 2]';
    expect(errors(src)).not.toContainEqual(expect.stringContaining('errorbar:'));
  });

  it('gives the whiskers the data-ast of their statement', async () => {
    const src = 'xychart\n bar [10]\n errorbar: [2]\n line [5]\n errorbar: [1]';
    const { svg } = await renderXyChartForTest(src);
    for (const id of ['errorbar', 'errorbar@2'])
      expect(svg.match(new RegExp(`data-ast="${id}"`, 'g'))).toHaveLength(1);
  });
});
