import { beforeAll, describe, expect, it } from 'vitest';
import type { Warning } from '@mermaid-js/core';
import type { Theme } from '@mermaid-js/core/theme';
import { parseXyChart } from '../parser/index.ts';
import { xyChartOptions } from '../config.ts';
import { xyChartTestContext, xyChartTestTheme } from '../test-context.ts';
import type { XyChartModel } from '../model.ts';
import { xyChartLayoutViolations } from './invariants.ts';
import {
  layoutXyChart,
  XYCHART_EMPTY_RANGE,
  XYCHART_LABEL_TOO_SMALL,
  XYCHART_MISSING_VALUE,
  type XyBarPlotLayout,
  type XyChartLayout,
  type XyLinePlotLayout,
} from './index.ts';

// The layout seam: parser-produced models of small sources, laid out with the table measurer.
// v12's numbers are checked by packages/conformance/src/xychart/layout-parity.spec.ts; these
// pin what v13 decided differently (D382, D383, D385) and the shape of the result.
let theme: Theme;
beforeAll(async () => {
  theme = await xyChartTestTheme();
});

function parse(source: string): XyChartModel {
  const r = parseXyChart(source);
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return r.model;
}

function lay(
  source: string,
  section: Record<string, unknown> = {}
): { layout: XyChartLayout; warnings: Warning[]; model: XyChartModel } {
  const model = parse(source);
  const warnings: Warning[] = [];
  const layout = layoutXyChart(model, xyChartTestContext(theme, section, { warnings }));
  expect(xyChartLayoutViolations(model, layout)).toEqual([]);
  return { layout, warnings, model };
}

const bars = (l: XyChartLayout, i = 0): XyBarPlotLayout => l.plots[i] as XyBarPlotLayout;
const line = (l: XyChartLayout, i = 0): XyLinePlotLayout => l.plots[i] as XyLinePlotLayout;

describe('layoutXyChart: the frame', () => {
  it('puts the x axis under the plot and the y axis left of it when vertical', () => {
    const { layout } = lay('xychart\n  title "T"\n  x-axis [a, b]\n  bar [1, 2]\n');
    const { plot, xAxis, yAxis, title } = layout;
    expect(layout.orientation).toBe('vertical');
    expect([xAxis.position, yAxis.position]).toEqual(['bottom', 'left']);
    expect(xAxis.box.y).toBe(plot.y + plot.height);
    expect(yAxis.box.x + yAxis.box.width).toBe(plot.x);
    expect(title?.text).toBe('T');
    expect([layout.width, layout.height]).toEqual([700, 500]);
  });

  it('puts the x axis left and the y axis on top when horizontal, from the text or the config', () => {
    for (const [src, section] of [
      ['xychart horizontal\n  bar [1, 2]\n', {}],
      ['xychart\n  bar [1, 2]\n', { chartOrientation: 'horizontal' }],
    ] as const) {
      const { layout } = lay(src, section);
      expect(layout.orientation).toBe('horizontal');
      expect([layout.xAxis.position, layout.yAxis.position]).toEqual(['left', 'top']);
      expect(layout.yAxis.box.y + layout.yAxis.box.height).toBe(layout.plot.y);
    }
  });

  it('gives a left linear axis its domain reversed and its ticks counting down', () => {
    const { layout } = lay('xychart\n  y-axis 0 --> 100\n  bar [1, 2]\n');
    expect(layout.yAxis.domain).toEqual([100, 0]);
    expect(layout.yAxis.ticks.map((t) => t.value)).toEqual([
      100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 0,
    ]);
  });

  it('drops the title when it does not fit, and the legend when it does not', () => {
    const src = 'xychart\n  title "Too short"\n  line "CPU" [1, 2, 3]\n';
    expect(lay(src).layout.title).toBeDefined();
    expect(lay(src).layout.legend?.rows.map((r) => r.label.text)).toEqual(['CPU']);
    const { layout } = lay(src, { height: 60, width: 120 });
    expect(layout.title).toBeUndefined();
    expect(layout.legend).toBeUndefined();
  });

  it('reads a labelRotation outside ±90 as 0, as v12 did', () => {
    const src = 'xychart\n  x-axis [Monitor, Mouse]\n  bar [1, 2]\n';
    const rot = (r: unknown): number[] =>
      lay(src, { xAxis: { labelRotation: r } }).layout.xAxis.ticks.map((t) => t.label!.rotation);
    expect(rot(45)).toEqual([45, 45]);
    expect(rot(120)).toEqual([0, 0]);
    expect(rot(-100)).toEqual([0, 0]);
  });

  it('lays out author text by core label layout (D385): `<br>` breaks a category', () => {
    const { layout } = lay('xychart\n  x-axis ["one<br>two", b]\n  bar [1, 2]\n');
    const [first, second] = layout.xAxis.ticks;
    expect(first!.label!.label!.lines.length).toBe(2);
    expect(second!.label!.label!.lines.length).toBe(1);
  });

  it('breaks the title and the axis titles at `<br>` too, and gives them the room (D385)', () => {
    const one = lay(
      'xychart\n  title "T"\n  x-axis "X" [a]\n  y-axis "Y" 0 --> 5\n  bar [1]\n'
    ).layout;
    const two = lay(
      'xychart\n  title "T<br>t"\n  x-axis "X<br>x" [a]\n  y-axis "Y<br>y" 0 --> 5\n  bar [1]\n'
    ).layout;
    for (const t of [two.title, two.xAxis.title, two.yAxis.title])
      expect(t!.label!.lines.length).toBe(2);
    expect(two.plot.y).toBeGreaterThan(one.plot.y);
    expect(two.xAxis.box.height).toBeGreaterThan(one.xAxis.box.height);
    expect(two.yAxis.box.width).toBeGreaterThan(one.yAxis.box.width);
  });

  it("spaces legend rows by a name's extra lines, single lines as v12 (D385)", () => {
    const src = (a: string) =>
      `xychart\n  line "${a}" [1, 2]\n  line "b" [2, 1]\n  bar "c" [1, 1]\n`;
    const plain = lay(src('a')).layout.legend!.rows;
    const step = plain[1]!.label.y - plain[0]!.label.y;
    // v12: legendFontSize + 0.5 · legendFontSize.
    expect(step).toBe(14 * 1.5);
    const broken = lay(src('a<br>two<br>three')).layout.legend!.rows;
    expect(broken[0]!.label.label!.lines.length).toBe(3);
    expect(broken[1]!.label.box.y).toBeGreaterThanOrEqual(
      broken[0]!.label.box.y + broken[0]!.label.box.height
    );
    expect(broken[2]!.label.y - broken[1]!.label.y).toBe(step);
  });

  it('takes config values outside the schema as v12 did (story 6), and others as the default', () => {
    const o = xyChartOptions({
      plotReservedSpacePercent: 20,
      titlePadding: -5,
      width: 'wide',
      height: '300',
      showLegend: 'no',
      xAxis: { labelPadding: -3, labelRotation: 120, labelFontSize: 400 },
      yAxis: { labelRotation: -45 },
    });
    expect([o.plotReservedSpacePercent, o.titlePadding, o.width, o.height, o.showLegend]).toEqual([
      20,
      -5,
      700,
      300,
      true,
    ]);
    expect([o.xAxis.labelPadding, o.xAxis.labelRotation, o.xAxis.labelFontSize]).toEqual([
      -3, 0, 400,
    ]);
    expect(o.yAxis.labelRotation).toBe(-45);
    // The layout follows: a negative title padding pulls the plot up by twice it.
    const src = 'xychart\n  title "T"\n  bar [1]\n';
    const at = (titlePadding: number) =>
      layoutXyChart(parse(src), xyChartTestContext(theme, { titlePadding })).plot.y;
    expect(at(10) - at(-2)).toBe(24);
  });

  it('covers every drawn part with the bounds, past the canvas when a label sticks out', () => {
    const { layout } = lay('xychart\n  x-axis [a, b]\n  line [1, 2]\n', {
      width: 200,
      height: 100,
    });
    expect(layout.bounds.x).toBeLessThanOrEqual(0);
    expect(layout.bounds.width).toBeGreaterThanOrEqual(200);
  });
});

describe('layoutXyChart: bars and lines', () => {
  it('draws a vertical bar from the plot bottom to its value, 0.95 · min(2 · outer padding, tick distance) wide', () => {
    const { layout } = lay('xychart\n  x-axis [a, b, c]\n  y-axis 0 --> 10\n  bar [5, 10, 0]\n');
    const { plot } = layout;
    const [b0, b1, b2] = bars(layout).bars;
    for (const b of [b0!, b1!, b2!]) expect(b.y + b.height).toBe(plot.y + plot.height);
    // The y scale runs inside the axis's outer padding: 10 at its top, 0 at its bottom.
    const [top, low] = layout.yAxis.range;
    expect([b1!.y, b2!.y]).toEqual([top, low]);
    const { range, outerPadding, ticks } = layout.xAxis;
    const tickDistance = Math.abs(range[1] - range[0]) / 3;
    // With a bar plot the outer padding grew to ⌊0.7 · tickDistance / 2⌋, read before it grew.
    expect(outerPadding).toBeGreaterThan(0);
    expect(b0!.width).toBeCloseTo(Math.min(2 * outerPadding, tickDistance) * 0.95, 9);
    expect(b0!.x + b0!.width / 2).toBeCloseTo(ticks[0]!.at, 9);
  });

  it('holds a bar past either end of the y range inside the plot box (v12 drew it outside)', () => {
    const { layout } = lay(
      'xychart\n  x-axis [a, b]\n  y-axis 4000 --> 12000\n  bar [500, 20000]\n'
    );
    const { plot } = layout;
    const [low, high] = bars(layout).bars;
    expect(low!.height).toBe(0);
    expect(low!.y).toBe(plot.y + plot.height);
    expect(high!.y).toBe(plot.y);
  });

  it('draws vertical bars from zero when the y range spans zero (#1374)', () => {
    const { layout } = lay(
      'xychart\n  x-axis [a, b, c]\n  y-axis -20 --> 40\n  bar [20, -10, 0]\n',
      {
        showDataLabel: true,
      }
    );
    const [top, low] = layout.yAxis.range;
    // y=0 is 2/3 of the way from top (40) down to low (-20).
    const zeroY = top + ((40 - 0) / (40 - -20)) * (low - top);
    const [pos, neg, zero] = bars(layout).bars;
    expect(pos!.y + pos!.height).toBeCloseTo(zeroY, 6);
    expect(pos!.y).toBeLessThan(zeroY);
    expect(neg!.y).toBeCloseTo(zeroY, 6);
    expect(neg!.y + neg!.height).toBeGreaterThan(zeroY);
    expect(zero!.y).toBeCloseTo(zeroY, 6);
    expect(zero!.height).toBeCloseTo(0, 6);
    // Negative bar data label anchors near its bottom tip (inside), positive near its top tip.
    const labels = bars(layout).dataLabels;
    expect(labels.map((l) => l.text)).toEqual(['20', '-10']);
    expect(labels[0]).toMatchObject({ y: pos!.y + 10, baseline: 'hanging' });
    expect(labels[1]).toMatchObject({ y: neg!.y + neg!.height - 10, baseline: 'alphabetic' });
    // Outside labels sit above positive bars and below negative bars.
    const out = bars(
      lay('xychart\n  x-axis [a, b]\n  y-axis -20 --> 40\n  bar [20, -10]\n', {
        showDataLabel: true,
        showDataLabelOutsideBar: true,
      }).layout
    );
    expect(out.dataLabels[0]).toMatchObject({ y: out.bars[0]!.y - 10, baseline: 'alphabetic' });
    expect(out.dataLabels[1]).toMatchObject({
      y: out.bars[1]!.y + out.bars[1]!.height + 10,
      baseline: 'hanging',
    });
  });

  it('draws horizontal bars from zero when the y range spans zero (#1374)', () => {
    const { layout } = lay(
      'xychart horizontal\n  x-axis [a, b, c]\n  y-axis -10 --> 10\n  bar [5, -5, 0]\n',
      { showDataLabel: true }
    );
    const [left, right] = layout.yAxis.range;
    const zeroX = (left + right) / 2;
    const [pos, neg, zero] = bars(layout).bars;
    expect(pos!.x).toBeCloseTo(zeroX, 6);
    expect(pos!.x + pos!.width).toBeGreaterThan(zeroX);
    expect(neg!.x + neg!.width).toBeCloseTo(zeroX, 6);
    expect(neg!.x).toBeLessThan(zeroX);
    expect(zero!.x).toBeCloseTo(zeroX, 6);
    expect(zero!.width).toBeCloseTo(0, 6);
    // Negative horizontal bar label anchors near its left tip.
    const labels = bars(layout).dataLabels;
    expect(labels.map((l) => l.text)).toEqual(['5', '-5']);
    expect(labels[0]).toMatchObject({ x: pos!.x + pos!.width - 10, anchor: 'end' });
    expect(labels[1]).toMatchObject({ x: neg!.x + 10, anchor: 'start' });
    const out = bars(
      lay('xychart horizontal\n  x-axis [a, b]\n  y-axis -10 --> 10\n  bar [5, -5]\n', {
        showDataLabel: true,
        showDataLabelOutsideBar: true,
      }).layout
    );
    expect(out.dataLabels[0]).toMatchObject({
      x: out.bars[0]!.x + out.bars[0]!.width + 10,
      anchor: 'start',
    });
    expect(out.dataLabels[1]).toMatchObject({ x: out.bars[1]!.x - 10, anchor: 'end' });
  });

  it('anchors data labels at the value tip on an inverted zero-spanning y axis (#1374)', () => {
    const { layout } = lay('xychart\n  x-axis [a, b]\n  y-axis 40 --> -20\n  bar [20, -10]\n', {
      showDataLabel: true,
    });
    const [pos, neg] = bars(layout).bars;
    const [posLabel, negLabel] = bars(layout).dataLabels;
    // On an inverted axis (40 at bottom, -20 at top), +20 grows downward and -10 grows upward.
    expect(posLabel).toMatchObject({ y: pos!.y + pos!.height - 10, baseline: 'alphabetic' });
    expect(negLabel).toMatchObject({ y: neg!.y + 10, baseline: 'hanging' });
  });

  it('draws a line through its points as d3 line(), and one point as `M…Z`', () => {
    const { layout } = lay('xychart\n  line [1, 2, 3]\n');
    expect(line(layout).points.length).toBe(3);
    expect(line(layout).path).toMatch(/^M[\d.]+,[\d.]+L[\d.]+,[\d.]+L[\d.]+,[\d.]+$/);
    expect(line(lay('xychart\n  line [4]\n').layout).path).toMatch(/^M[\d.]+,[\d.]+Z$/);
  });

  it('places point labels 10 px above the point, or right of it when horizontal', () => {
    const v = line(lay('xychart\n  x-axis [a, b]\n  line [1 "one", 2]\n').layout);
    expect(v.pointLabels.map((t) => [t.text, t.x, t.y, t.font.size])).toEqual([
      ['one', v.points[0]!.x, v.points[0]!.y - 10, 12],
    ]);
    const h = line(lay('xychart horizontal\n  x-axis [a, b]\n  line [1, 2 "two"]\n').layout);
    expect(h.pointLabels.map((t) => [t.text, t.x, t.y, t.anchor])).toEqual([
      ['two', h.points[1]!.x + 10, h.points[1]!.y, 'start'],
    ]);
  });

  it('clips a line past the y-axis range to the plot box and keeps the canvas height (#9283)', () => {
    const repro = [
      'xychart-beta',
      '  title "Requests per day"',
      '  x-axis [Mon, Tue, Wed, Thu, Fri, Sat]',
      '  y-axis "Requests" 0 --> 100',
      '  line [20, 40, 30, 320, 50, 25]',
      '  line [10, 15, 12, 18, 14, 11]',
      '',
    ].join('\n');
    const { layout } = lay(repro);
    const { plot, bounds } = layout;
    expect(bounds.y).toBe(0);
    expect(bounds.height).toBe(500);
    const p = line(layout, 0);
    // Leaves through the top edge on Wed -> Thu and re-enters on Thu -> Fri (two subpaths).
    const moves = p.path.match(/M/g) ?? [];
    expect(moves).toHaveLength(2);
    const nums = (p.path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    expect(nums.length).toBeGreaterThanOrEqual(12);
    for (let i = 0; i < nums.length; i += 2) {
      expect(nums[i]!).toBeGreaterThanOrEqual(plot.x - 0.01);
      expect(nums[i]!).toBeLessThanOrEqual(plot.x + plot.width + 0.01);
      expect(nums[i + 1]!).toBeGreaterThanOrEqual(plot.y - 0.01);
      expect(nums[i + 1]!).toBeLessThanOrEqual(plot.y + plot.height + 0.01);
    }
    // The clipped exit point lies on the true slope from Wed (index 2) toward Thu (index 3).
    const wed = p.points[2]!;
    const thu = p.points[3]!;
    const tExit = (plot.y - wed.y) / (thu.y - wed.y);
    const expectedExitX = wed.x + (thu.x - wed.x) * tExit;
    expect(nums[6]!).toBeCloseTo(expectedExitX, 2);
    expect(nums[7]!).toBeCloseTo(plot.y, 2);
  });

  it('clips below-min, horizontal, crossing, all-outside lines and omits off-plot point labels (#9283)', () => {
    // Vertical below minimum.
    const low = lay(
      'xychart\n  title "Low"\n  x-axis [a, b, c]\n  y-axis 0 --> 100\n  line [20, -150, 50]\n'
    ).layout;
    expect([low.bounds.y, low.bounds.height]).toEqual([0, 500]);
    expect(line(low).path.match(/M/g)).toHaveLength(2);

    // Horizontal above max and below min.
    const horiz = lay(
      'xychart horizontal\n  title "H"\n  x-axis [a, b, c, d]\n  y-axis 0 --> 100\n  line [20, 320, -150, 50]\n'
    ).layout;
    expect(horiz.bounds.x).toBe(0);
    expect(horiz.bounds.width).toBeLessThanOrEqual(702);

    // Segment crossing straight across the plot box from below min to above max.
    const cross = lay(
      'xychart\n  title "Cross"\n  x-axis [a, b]\n  y-axis 0 --> 100\n  line [-50, 250]\n'
    ).layout;
    expect([cross.bounds.y, cross.bounds.height]).toEqual([0, 500]);
    expect(line(cross).path).toMatch(/^M[\d.]+,[\d.]+L[\d.]+,[\d.]+$/);

    // All points outside the plot box: nothing drawn, canvas keeps configured size.
    const allOut = lay(
      'xychart\n  title "Out"\n  x-axis [a, b]\n  y-axis 0 --> 100\n  line [200, 300]\n'
    ).layout;
    expect(line(allOut).path).toBe('');
    expect([allOut.bounds.y, allOut.bounds.height]).toEqual([0, 500]);

    // Single isolated point outside the plot box.
    const oneOut = lay(
      'xychart\n  title "One"\n  x-axis [a]\n  y-axis 0 --> 100\n  line [200]\n'
    ).layout;
    expect(line(oneOut).path).toBe('');
    expect([oneOut.bounds.y, oneOut.bounds.height]).toEqual([0, 500]);

    // Point label on an off-plot point is omitted; in-plot point labels stay.
    const labelled = lay(
      'xychart\n  title "Labels"\n  x-axis [a, b, c]\n  y-axis 0 --> 100\n  line [20 "ok", 320 "spike", 50]\n'
    ).layout;
    expect(line(labelled).pointLabels.map((t) => t.text)).toEqual(['ok']);
    expect([labelled.bounds.y, labelled.bounds.height]).toEqual([0, 500]);
  });

  it('preserves visible clipped segments for extreme out-of-range values in both directions (D935, #9283)', () => {
    const hidden = {
      xAxis: { showLabel: false, showTick: false, showAxisLine: false, showTitle: false },
      yAxis: { showLabel: false, showTick: false, showAxisLine: false, showTitle: false },
    };
    // 1e20 -> 50: previously collapsed because Liang-Barsky `enter` rounded to `1` === `leave`.
    const entering = lay(
      'xychart-beta\n  x-axis [a, b]\n  y-axis 0 --> 100\n  line [100000000000000000000, 50]\n',
      hidden
    ).layout;
    const leaving = lay(
      'xychart-beta\n  x-axis [a, b]\n  y-axis 0 --> 100\n  line [50, 100000000000000000000]\n',
      hidden
    ).layout;
    expect(line(entering).runs).toHaveLength(1);
    expect(line(leaving).runs).toHaveLength(1);
    expect(line(entering).path).toMatch(/^M[\d.]+,0L[\d.]+,250$/);
    expect(line(leaving).path).toMatch(/^M[\d.]+,250L[\d.]+,0$/);

    // Extreme opposite-side crossing (-1e20 -> 1e20): stays visible across the full plot height.
    const across = lay(
      'xychart-beta\n  x-axis [a, b]\n  y-axis 0 --> 100\n  line [-100000000000000000000, 100000000000000000000]\n',
      hidden
    ).layout;
    expect(line(across).runs).toHaveLength(1);
    expect(line(across).path).toMatch(/^M[\d.]+,500L[\d.]+,0$/);

    // Extreme diagonal whose first clipped end lands on a corner (later linear x-axis puts one
    // endpoint past x = 700): clipping both ends against the original segment keeps it in both orders,
    // while the perpendicular diagonal that only grazes corner (700, 0) is cleanly dropped.
    const diagUp = lay(
      'xychart-beta\n  y-axis 0 --> 100\n  line [-100000000000000000000, 100000000000000000000]\n  x-axis 1 --> 1.5\n',
      hidden
    ).layout;
    const diagRev = lay(
      'xychart-beta\n  y-axis 0 --> 100\n  line [100000000000000000000, -100000000000000000000]\n  x-axis 2 --> 1.5\n',
      hidden
    ).layout;
    const cornerGraze = lay(
      'xychart-beta\n  y-axis 0 --> 100\n  line [100000000000000000000, -100000000000000000000]\n  x-axis 1 --> 1.5\n',
      hidden
    ).layout;
    expect(line(diagUp).runs).toHaveLength(1);
    expect(line(diagRev).runs).toHaveLength(1);
    expect(line(diagUp).path).toBe('M700,500L700,0');
    expect(line(diagRev).path).toBe('M700,0L700,500');
    expect(line(cornerGraze).runs).toEqual([]);
    expect(line(cornerGraze).path).toBe('');
  });
});

describe('layoutXyChart: D383, never NaN or Infinity, one warning per kind', () => {
  it('draws no bar, point or label for a missing band value: XYCHART_MISSING_VALUE once', () => {
    const { layout, warnings } = lay('xychart\n  x-axis [a, b, c]\n  bar [1]\n  line [1, 2]\n', {
      showDataLabel: true,
    });
    expect(bars(layout).bars.map((b) => b.datum)).toEqual([0]);
    expect(line(layout, 1).points.map((p) => p.datum)).toEqual([0, 1]);
    expect(warnings.filter((w) => w.code === XYCHART_MISSING_VALUE).map((w) => w.astIds)).toEqual([
      ['plot:1', 'plot:2'],
    ]);
  });

  it('breaks a line at a missing value', () => {
    const src = 'xychart\n  x-axis [a, b, c, d]\n  line [1, 2]\n  bar [1, 2, 3, 4]\n';
    const m = parse(src);
    // The bar plot has every value; the line stops after two.
    expect(m.plots[0]!.data.map((d) => d.y)).toEqual([1, 2, undefined, undefined]);
    expect(line(lay(src).layout).path).not.toContain('NaN');
  });

  it('maps an empty range to the axis middle: XYCHART_EMPTY_RANGE once', () => {
    const { layout, warnings } = lay(
      'xychart\n  x-axis 0 --> 0\n  y-axis 3 --> 3\n  line [3, 3]\n'
    );
    const { plot } = layout;
    const pts = line(layout).points;
    for (const p of pts) {
      expect(p.x).toBeCloseTo(plot.x + plot.width / 2, 6);
      expect(p.y).toBeCloseTo(plot.y + plot.height / 2, 6);
    }
    expect(warnings.map((w) => [w.code, w.astIds])).toEqual([
      [XYCHART_EMPTY_RANGE, ['x-axis', 'y-axis']],
    ]);
  });

  it('warns XYCHART_EMPTY_RANGE for an inferred empty range too', () => {
    // One value: x is inferred 1 --> 1, y 4 --> 4; neither axis is written, so no ids.
    const one = lay('xychart\n  line [4]\n');
    expect(one.warnings.map((w) => [w.code, w.astIds])).toEqual([[XYCHART_EMPTY_RANGE, undefined]]);
    // A band axis with one value: y is inferred 5 --> 5.
    const band = lay('xychart\n  x-axis [a]\n  bar [5]\n');
    expect(band.warnings.map((w) => w.code)).toEqual([XYCHART_EMPTY_RANGE]);
    const { plot } = band.layout;
    expect(bars(band.layout).bars[0]!.y).toBeCloseTo(plot.y + plot.height / 2, 6);
  });

  it('draws a 309-digit value at a finite place', () => {
    const big = '9'.repeat(320);
    const { layout } = lay(`xychart\n  bar [1, ${big}]\n  line [${big}, -${big}]\n`);
    expect(bars(layout).bars.length).toBe(2);
  });
});

describe('layoutXyChart: data labels', () => {
  const src = 'xychart\n  x-axis [a, b]\n  y-axis 0 --> 100\n  bar [50, 100]\n  bar [10, 20]\n';
  const rectsOverlap = (
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number }
  ) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

  it('labels each bar plot with its own values (D382), at one font size', () => {
    const { layout } = lay(src, { showDataLabel: true });
    expect(bars(layout, 0).dataLabels.map((t) => t.text)).toEqual(['50', '100']);
    expect(bars(layout, 1).dataLabels.map((t) => t.text)).toEqual(['10', '20']);
    const sizes = new Set(bars(layout, 0).dataLabels.map((t) => t.font.size));
    expect(sizes.size).toBe(1);
    expect(Number.isInteger([...sizes][0])).toBe(true);
  });

  it('puts a label inside the bar top, or above it outside', () => {
    const inside = bars(lay(src, { showDataLabel: true }).layout);
    const b = inside.bars[0]!;
    expect(inside.dataLabels[0]).toMatchObject({
      x: b.x + b.width / 2,
      y: b.y + 10,
      baseline: 'hanging',
    });
    const outside = bars(lay(src, { showDataLabel: true, showDataLabelOutsideBar: true }).layout);
    expect(outside.dataLabelsOutside).toBe(true);
    expect(outside.dataLabels[0]).toMatchObject({
      y: b.y - 10,
      baseline: 'alphabetic',
    });
    expect(outside.dataLabels[0]!.outside).toBeUndefined();
  });

  it('moves an outside label inside its bar when it would cross outside the plot box (D860, #1439)', () => {
    const v =
      'xychart\n  title "Outside labels"\n  x-axis [a, b, c]\n  y-axis 0 --> 30\n  bar [10, 20, 30]\n';
    const { layout } = lay(v, { showDataLabel: true, showDataLabelOutsideBar: true });
    const p = bars(layout);
    expect(p.dataLabelsOutside).toBe(true);
    // Bars 10 and 20 have room above them; bar 30 reaches the top of the y range and moves inside.
    expect(p.dataLabels[0]).toMatchObject({
      text: '10',
      y: p.bars[0]!.y - 10,
      baseline: 'alphabetic',
    });
    expect(p.dataLabels[0]!.outside).toBeUndefined();
    expect(p.dataLabels[1]).toMatchObject({
      text: '20',
      y: p.bars[1]!.y - 10,
      baseline: 'alphabetic',
    });
    expect(p.dataLabels[1]!.outside).toBeUndefined();
    expect(p.dataLabels[2]).toMatchObject({
      text: '30',
      y: p.bars[2]!.y + 10,
      baseline: 'hanging',
      outside: false,
    });
    expect(p.dataLabels[2]!.box.y).toBeGreaterThanOrEqual(layout.plot.y);
    expect(layout.bounds.y).toBeGreaterThanOrEqual(0);

    // Same in horizontal orientation: a full-width bar moves its label inside so it stays in plot.
    const h = v.replace('xychart', 'xychart horizontal');
    const hl = lay(h, { showDataLabel: true, showDataLabelOutsideBar: true }).layout;
    const hp = bars(hl);
    expect(hp.dataLabelsOutside).toBe(true);
    expect(hp.dataLabels[0]).toMatchObject({
      text: '10',
      x: hp.bars[0]!.x + hp.bars[0]!.width + 10,
      anchor: 'start',
    });
    expect(hp.dataLabels[0]!.outside).toBeUndefined();
    expect(hp.dataLabels[2]).toMatchObject({
      text: '30',
      x: hp.bars[2]!.x + hp.bars[2]!.width - 10,
      anchor: 'end',
      outside: false,
    });
    expect(hp.dataLabels[2]!.box.x + hp.dataLabels[2]!.box.width).toBeLessThanOrEqual(
      hl.plot.x + hl.plot.width
    );
  });

  it('gives a horizontal bar its label 10 px inside its end, or outside it', () => {
    const h = 'xychart horizontal\n  x-axis [a, b]\n  y-axis 0 --> 100\n  bar [50, 100]\n';
    const p = bars(lay(h, { showDataLabel: true }).layout);
    const b = p.bars[0]!;
    expect(p.dataLabels[0]).toMatchObject({
      x: b.x + b.width - 10,
      y: b.y + b.height / 2,
      anchor: 'end',
    });
    const o = bars(lay(h, { showDataLabel: true, showDataLabelOutsideBar: true }).layout);
    expect(o.dataLabels[0]).toMatchObject({ x: b.x + b.width + 10, anchor: 'start' });
  });

  it('labels no bar without an area, and none when none has room: XYCHART_LABEL_TOO_SMALL', () => {
    // Without y labels the y axis has no outer padding, so a 0 is a bar with no height.
    const zero = bars(
      lay('xychart\n  x-axis [a, b]\n  y-axis 0 --> 10\n  bar [0, 5]\n', {
        showDataLabel: true,
        yAxis: { showLabel: false },
      }).layout
    );
    expect(zero.bars[0]!.height).toBe(0);
    expect(zero.dataLabels.map((t) => t.text)).toEqual(['5']);
    // Every bar is shorter than the 10 px margin: none has room (D611).
    const { layout, warnings } = lay('xychart\n  x-axis [a, b]\n  bar [1, 2]\n', {
      showDataLabel: true,
      height: 16,
    });
    expect(bars(layout).bars.every((b) => b.height > 0 && b.height < 10)).toBe(true);
    expect(bars(layout).dataLabels).toEqual([]);
    expect(warnings.map((w) => w.code)).toContain(XYCHART_LABEL_TOO_SMALL);
  });

  it('leaves out only the bars with no room for their label, with an automatic range (D611)', () => {
    // #537: the inferred range starts at the lowest value, so its bar is a few px high.
    for (const orientation of ['vertical', 'horizontal']) {
      const { layout, warnings } = lay('xychart\n  bar [10, 30]\n', {
        showDataLabel: true,
        chartOrientation: orientation,
      });
      const p = bars(layout);
      expect(
        p.dataLabels.map((t) => t.text),
        orientation
      ).toEqual(['30']);
      expect(p.dataLabels[0]!.font.size, orientation).toBeGreaterThan(0);
      expect(warnings, orientation).toEqual([]);
    }
  });

  it('sizes the labels by the smallest bar that has room, not by the bars with none (D611)', () => {
    const { layout, warnings } = lay('xychart\n  bar [10, 100, 12.5]\n', { showDataLabel: true });
    const p = bars(layout);
    expect(p.dataLabels.map((t) => t.text)).toEqual(['100', '12.5']);
    // The 12.5 is the shortest bar with readable room (below the cap): its label leaves the 10 px margin and no more.
    const short = p.bars[2]!;
    const sizes = [...new Set(p.dataLabels.map((t) => t.font.size))];
    expect(sizes).toHaveLength(1);
    expect(10 + sizes[0]!).toBeLessThanOrEqual(short.height);
    expect(10 + sizes[0]! + 2).toBeGreaterThan(short.height);
    expect(warnings).toEqual([]);
  });

  it('gives every bar plot one label size, the smallest any of them fits (D748)', () => {
    // Alone, the plot of short bars fits smaller labels than the plot of tall ones (the 3 is
    // the shortest bar with readable room in either, below the cap); together, both plots take that smaller size.
    const plotOf = (values: string) =>
      `xychart\n  x-axis [a, b, c]\n  y-axis 0 --> 100\n  bar [${values}]\n`;
    const sizeOf = (p: XyBarPlotLayout) => [...new Set(p.dataLabels.map((t) => t.font.size))];
    const tall = sizeOf(bars(lay(plotOf('60, 70, 80'), { showDataLabel: true }).layout));
    const short = sizeOf(bars(lay(plotOf('3, 6, 9'), { showDataLabel: true }).layout));
    expect(tall).toHaveLength(1);
    expect(short).toHaveLength(1);
    expect(short[0]!).toBeLessThan(tall[0]!);
    for (const orientation of ['vertical', 'horizontal']) {
      const both = `${plotOf('60, 70, 80')}  bar [3, 6, 9]\n  line [15, 25, 35]\n`;
      const { layout, warnings } = lay(both, {
        showDataLabel: true,
        chartOrientation: orientation,
      });
      const sizes = [0, 1].flatMap((i) => bars(layout, i).dataLabels.map((t) => t.font.size));
      expect(sizes, orientation).toHaveLength(6);
      expect(new Set(sizes).size, orientation).toBe(1);
      if (orientation === 'vertical') expect(sizes[0]).toBe(short[0]);
      expect(warnings, orientation).toEqual([]);
    }
  });

  it('warns XYCHART_LABEL_TOO_SMALL only when no bar of any plot has room (D748)', () => {
    // The first plot's bars are under the 10 px margin; the second plot's have room. Without y
    // labels the y axis has no outer padding, so the bars start at 0.
    const src2 = 'xychart\n  x-axis [a, b]\n  y-axis 0 --> 100\n  bar [1, 2]\n  bar [80, 90]\n';
    const { layout, warnings } = lay(src2, { showDataLabel: true, yAxis: { showLabel: false } });
    expect(bars(layout, 0).bars.every((b) => b.height > 0 && b.height < 10)).toBe(true);
    expect(bars(layout, 0).dataLabels).toEqual([]);
    expect(bars(layout, 1).dataLabels.map((t) => t.text)).toEqual(['80', '90']);
    expect(warnings).toEqual([]);
    // Neither plot has room: one warning, naming both plots.
    const none = lay('xychart\n  x-axis [a, b]\n  bar [1, 2]\n  bar [2, 1]\n', {
      showDataLabel: true,
      height: 16,
    });
    expect(none.warnings.map((w) => w.code)).toEqual([XYCHART_LABEL_TOO_SMALL]);
    expect(none.warnings[0]!.astIds).toHaveLength(2);
  });

  it('draws no data labels without showDataLabel', () => {
    expect(bars(lay(src).layout).dataLabels).toEqual([]);
  });

  it('caps bar data-label size at the y-axis label font size (#1374)', () => {
    // Wide, tall bars would otherwise fit 60+ px numerals; default yAxis.labelFontSize is 14.
    for (const orientation of ['vertical', 'horizontal']) {
      const { layout } = lay(src, { showDataLabel: true, chartOrientation: orientation });
      const sizes = [0, 1].flatMap((i) => bars(layout, i).dataLabels.map((t) => t.font.size));
      expect(sizes.length, orientation).toBe(4);
      expect(Math.max(...sizes), orientation).toBe(14);
    }
    // Tracks a custom yAxis.labelFontSize when bars have room, and still shrinks below it when tight.
    const larger = bars(
      lay(src, { showDataLabel: true, yAxis: { labelFontSize: 18 } }).layout
    ).dataLabels.map((t) => t.font.size);
    expect(Math.max(...larger)).toBe(18);
    const tight = bars(
      lay('xychart\n  bar [10, 100, 12.5]\n', { showDataLabel: true }).layout
    ).dataLabels.map((t) => t.font.size);
    expect(Math.max(...tight)).toBeLessThan(14);
  });

  it('keeps data labels readable when a short zero-based bar cannot fit them inside (#1374)', () => {
    const decimals = [
      'xychart',
      '  title "Decimal and Negative Values"',
      '  x-axis Categories [A, B, C]',
      '  y-axis -10 --> 10',
      '  bar [-2.5, 0.75, 5.1]',
      '',
    ].join('\n');
    for (const orientation of ['horizontal', 'vertical']) {
      const { layout } = lay(decimals, { showDataLabel: true, chartOrientation: orientation });
      const p = bars(layout);
      expect(
        p.dataLabels.map((t) => t.text),
        orientation
      ).toEqual(['-2.5', '0.75', '5.1']);
      expect(
        p.dataLabels.map((t) => t.font.size),
        orientation
      ).toEqual([14, 14, 14]);
      // The short 0.75 stub bar flips its label outside with outside ink; the others stay inside.
      expect(p.dataLabels[0]!.outside, orientation).toBeUndefined();
      expect(p.dataLabels[1]!.outside, orientation).toBe(true);
      expect(p.dataLabels[2]!.outside, orientation).toBeUndefined();
    }
  });

  it('keeps bar data labels clear of line plots in vertical and horizontal charts (#1374)', () => {
    const segHitsBox = (
      ax: number,
      ay: number,
      bx: number,
      by: number,
      r: { x: number; y: number; width: number; height: number },
      pad: number
    ) => {
      const dx = bx - ax;
      const dy = by - ay;
      let t0 = 0;
      let t1 = 1;
      for (const [p, q] of [
        [-dx, ax - (r.x - pad)],
        [dx, r.x + r.width + pad - ax],
        [-dy, ay - (r.y - pad)],
        [dy, r.y + r.height + pad - ay],
      ] as const) {
        if (p === 0) {
          if (q < 0) return false;
        } else {
          const t = q / p;
          if (p < 0) {
            if (t > t1) return false;
            if (t > t0) t0 = t;
          } else {
            if (t < t0) return false;
            if (t < t1) t1 = t;
          }
        }
      }
      return t0 <= t1;
    };

    const themes = [
      'xychart',
      '  x-axis Month [jan, feb, mar, apr, may, jun]',
      '  y-axis "Revenue (k$)" 0 --> 120',
      '  bar Online [42, 55, 61, 78, 90, 104]',
      '  bar Store [30, 38, 35, 44, 52, 49]',
      '  line Target [40, 50, 60, 70, 80, 90]',
      '',
    ].join('\n');
    for (const orientation of ['vertical', 'horizontal']) {
      const { layout } = lay(themes, { showDataLabel: true, chartOrientation: orientation });
      const target = line(layout, 2);
      const dataLabels = [0, 1].flatMap((i) => bars(layout, i).dataLabels);
      expect(dataLabels.length, orientation).toBe(12);
      for (const label of dataLabels) {
        for (let i = 0; i + 1 < target.points.length; i++) {
          const a = target.points[i]!;
          const b = target.points[i + 1]!;
          expect(
            segHitsBox(a.x, a.y, b.x, b.y, label.box, target.strokeWidth / 2),
            `${orientation}: data label ${label.text} hit line segment ${i}`
          ).toBe(false);
        }
      }
      // Data labels from the two bar plots do not overlap each other either.
      for (let i = 0; i < dataLabels.length; i++)
        for (let j = i + 1; j < dataLabels.length; j++)
          expect(
            rectsOverlap(dataLabels[i]!.box, dataLabels[j]!.box),
            `${orientation}: ${dataLabels[i]!.text} overlapped ${dataLabels[j]!.text}`
          ).toBe(false);
    }
  });

  it('flips a bar data label outside when no inside position clears a line (#1374)', () => {
    // A short bar (value 4 on 0..100) is ~25 px tall (enough for a 14 px label); a line right
    // across its middle leaves no room inside, so the label flips outside with `outside: true`.
    const shortBar = [
      'xychart',
      '  x-axis [a, b, c]',
      '  y-axis 0 --> 100',
      '  bar [4, 80, 80]',
      '  line [2, 2, 2]',
      '',
    ].join('\n');
    const { layout } = lay(shortBar, { showDataLabel: true });
    const p = bars(layout, 0);
    const first = p.dataLabels[0]!;
    expect(first.text).toBe('4');
    expect(first.outside).toBe(true);
    expect(first.box.y + first.box.height).toBeLessThanOrEqual(p.bars[0]!.y);
    // Tall bars with no line near their top stay inside (`outside` unset).
    expect(p.dataLabels[1]!.outside).toBeUndefined();
  });

  it('keeps bar data labels and line point labels clear of each other (#1374)', () => {
    const mixed = [
      'xychart',
      '  x-axis [a, b, c]',
      '  y-axis 0 --> 40',
      '  bar [12, 25, 30]',
      '  line [10 "start", 23 "peak", 28 "end"]',
      '',
    ].join('\n');
    for (const orientation of ['vertical', 'horizontal']) {
      const { layout } = lay(mixed, { showDataLabel: true, chartOrientation: orientation });
      const dataLabels = bars(layout, 0).dataLabels;
      const pointLabels = line(layout, 1).pointLabels;
      expect(dataLabels.length, orientation).toBe(3);
      expect(pointLabels.length, orientation).toBe(3);
      for (const dl of dataLabels)
        for (const pl of pointLabels)
          expect(
            rectsOverlap(dl.box, pl.box),
            `${orientation}: data label ${dl.text} overlapped point label ${pl.text}`
          ).toBe(false);
    }
  });
});
