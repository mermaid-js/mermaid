import { beforeAll, describe, expect, it } from 'vitest';
import { MermaidError, type Warning } from '@mermaid-js/core';
import type { ResolvedConfig } from '@mermaid-js/core/config';
import { inlineSpans, Style, tableMeasurer, type MeasuredLabel } from '@mermaid-js/core/text';
import { createTheme, loadTheme, type ThemeSpec } from '@mermaid-js/core/theme';
import type { GanttModel } from '../model.ts';
import { parseGantt } from '../parser/index.ts';
import { fixture, type LayoutFixture } from './fixtures.ts';
import { layoutGantt, type GanttBar, type GanttLayout } from './index.ts';
import { ganttLayoutViolations } from './invariants.ts';

// Spec #293 T3: the layout seam, on hand-built models. Expected numbers are v12's formulas
// (`ganttRenderer.js` at fa796a943) worked by hand at the schema defaults: w 1200, padding 75
// each side (plot 1050), barHeight 20 + barGap 4 (a 24 px row), topPadding 50. Dates are local
// and DST-free, so each case holds in both gantt zones.
let spec: ThemeSpec;
beforeAll(async () => {
  spec = await loadTheme('classic');
});

const NOW = new Date(2031, 4, 6, 9, 30).getTime();
const at = (y: number, m: number, d: number, h = 0): number => new Date(y, m - 1, d, h).getTime();

interface Run {
  readonly layout: GanttLayout;
  readonly warnings: Warning[];
}

function lay(
  f: LayoutFixture | GanttModel,
  gantt: Record<string, unknown> = {},
  extra: { now?: number; availableWidth?: number; config?: Partial<ResolvedConfig> } = {}
): Run {
  const warnings: Warning[] = [];
  const model = 'model' in f ? f.model() : f;
  const layout = layoutGantt(model, {
    config: { ...extra.config, gantt } as ResolvedConfig,
    measurer: tableMeasurer,
    theme: createTheme(spec),
    warn: (w) => warnings.push(w),
    now: 'now' in extra ? extra.now! : NOW,
    ...(extra.availableWidth !== undefined ? { availableWidth: extra.availableWidth } : {}),
  });
  expect(ganttLayoutViolations(layout)).toEqual([]);
  return { layout, warnings };
}

const lineTexts = (t: MeasuredLabel): string[] => t.lines.map((l) => l.map((r) => r.text).join(''));

const two = (): LayoutFixture =>
  fixture().addSection('A').addTask('a', 'a,2014-01-01,2d').addTask('b', 'b,after a,2d');

describe('gantt layout follows ganttRenderer.js', () => {
  it('sizes the chart: w 1200, h = 2·topPadding + rows·(barHeight + barGap)', () => {
    const { layout } = lay(two());
    expect([layout.width, layout.height, layout.rows]).toEqual([1200, 148, 2]);
    expect(layout.plot).toEqual({ x: 75, width: 1050 });
    expect(layout.domain).toEqual({ start: at(2014, 1, 1), end: at(2014, 1, 5) });
  });

  it('places bars on a rounded time scale, a row per task', () => {
    const { layout } = lay(two());
    expect(layout.bars.map((b) => [b.id, b.x, b.y, b.width, b.height, b.radius])).toEqual([
      ['a', 75, 50, 525, 20, 3],
      ['b', 600, 74, 525, 20, 3],
    ]);
    expect(layout.bars.map((b) => b.ast)).toEqual(['t:a', 't:b']);
  });

  it('draws a band per row, 2 px above the bar, w − rightPadding / 2 wide', () => {
    const { layout } = lay(two());
    expect(layout.bands).toEqual([
      { x: 0, y: 48, width: 1162.5, height: 24, slot: 0 },
      { x: 0, y: 72, width: 1162.5, height: 24, slot: 0 },
    ]);
  });

  it('centres a label that fits, its baseline at fontSize / 2 − 2 below the bar middle', () => {
    const { layout } = lay(two());
    const [a] = layout.bars;
    expect([a!.label.x, a!.label.y, a!.label.anchor, a!.label.side]).toEqual([
      337.5,
      63.5,
      'middle',
      'inside',
    ]);
  });

  it('puts a label that does not fit right of its bar, or left when that would pass w', () => {
    const long = 'a label much wider than a short bar on the axis';
    const { layout } = lay(
      fixture().addTask(long, 'a,2014-01-01,1h').addTask(long, 'b,2014-01-02,1h')
    );
    // Domain Jan 1 00:00 … Jan 2 01:00 (25 h). a ends at round(1050 / 25) = 42: right, at endX + 75 + 5.
    const [a, b] = layout.bars;
    expect([a!.label.side, a!.label.anchor, a!.label.x]).toEqual(['right', 'start', 42 + 80]);
    // b starts at round(1050 · 24 / 25) = 1008 and ends at 1050, where endX + text + 1.5·75
    // passes 1200: left, at startX + 75 − 5.
    expect([b!.label.side, b!.label.anchor, b!.label.x]).toEqual(['left', 'end', 1008 + 70]);
  });

  it('measures labels in the font they are drawn in: bold when clickable, italic for milestones', () => {
    const plain = lay(fixture().addTask('Some task', 'a,2014-01-01,1d')).layout.bars[0]!;
    const bold = lay(fixture().addTask('Some task', 'a,2014-01-01,1d').click('a')).layout.bars[0]!;
    expect(bold.clickable).toBe(true);
    expect(bold.label.text.width).toBeGreaterThan(plain.label.text.width);
    expect(plain.label.text.lines[0]![0]!.style).toBe(0);
  });

  it('breaks section titles on <br> and decodes entities, a <tag> code as text (D563)', () => {
    // The model holds an entity code as `&name;` (`#amp;` and a typed `&amp;` alike, D563).
    const { layout } = lay(
      fixture()
        .addSection('One<br>Two</br>Three')
        .addTask('a &amp; &#35;c &lt;i&gt; List<T>', 'a,2014-01-01,1d')
    );
    const text = layout.bars[0]!.label.text;
    expect(lineTexts(text)).toEqual(['a & #c <i> List<T>']);
    expect(text.lines.flat().every((r) => r.style === 0)).toBe(true);
    const section = layout.sections[0]!;
    expect(lineTexts(section.text)).toEqual(['One', 'Two', 'Three']);
    expect([section.x, section.y, section.lineHeight]).toEqual([10, 62, 11]);
  });

  it('centres section titles on their rows, in v12 object-key order', () => {
    const { layout } = lay(
      fixture()
        .addSection('b')
        .addTask('t1', 'a,2014-01-01,1d')
        .addSection('2')
        .addTask('t2', 'b,2014-01-01,1d')
        .addTask('t3', 'c,2014-01-01,1d')
        .addSection('1')
        .addTask('t4', 'd,2014-01-01,1d')
    );
    // Integer-like names first, ascending: "1" (1 row), "2" (2 rows), then "b" (1 row).
    expect(layout.sections.map((s) => [s.section, s.rows, s.y, s.slot])).toEqual([
      ['1', 1, 62, 2],
      ['2', 2, 98, 1],
      ['b', 1, 134, 0],
    ]);
  });

  it('cycles colour slots with numberSectionStyles', () => {
    const f = fixture();
    for (const s of ['s0', 's1', 's2']) f.addSection(s).addTask(s, `${s},2014-01-01,1d`);
    const { layout } = lay(f, { numberSectionStyles: 2 });
    expect(layout.bars.map((b) => b.slot)).toEqual([0, 1, 0]);
  });

  it('packs a section into the fewest rows in compact mode, per section name', () => {
    const f = fixture()
      .addSection('A')
      .addTask('a1', 'a1,2014-01-01,2d')
      .addTask('a2', 'a2,2014-01-02,2d')
      .addTask('a3', 'a3,2014-01-03,2d')
      .addSection('B')
      .addTask('b1', 'b1,2014-01-01,1d');
    const { layout } = lay(f, { displayMode: 'compact' });
    // a1 and a3 share lane 0 (a3 starts when a1 ends), a2 takes lane 1; B starts at row 2.
    expect(layout.rows).toBe(3);
    expect(layout.height).toBe(100 + 3 * 24);
    expect(layout.bars.map((b) => [b.id, (b.y - 50) / 24])).toEqual([
      ['a1', 0],
      ['b1', 2],
      ['a2', 1],
      ['a3', 0],
    ]);
    expect(layout.bands.map((b) => b.y)).toEqual([48, 96, 72]);
    expect(layout.sections.map((s) => [s.section, s.rows])).toEqual([
      ['A', 2],
      ['B', 1],
    ]);
  });

  it('draws milestones at their square, centred on the span, and vert markers without a row', () => {
    const { layout } = lay(
      fixture()
        .addTask('a', 'a,2014-01-01,4d')
        .addTask('m', 'milestone, m, 2014-01-03, 0d')
        .addTask('v', 'vert, v, 2014-01-02, 0d')
    );
    expect(layout.rows).toBe(2);
    const m = layout.bars.find((b) => b.kind === 'milestone')!;
    expect([m.x, m.y, m.width, m.scale]).toEqual([75 + 525 - 10, 74, 20, 0.8]);
    const v = layout.bars.at(-1)!;
    expect(v.kind).toBe('vert');
    // x at round(1050 / 4); 0.08 bar heights wide; from gridLineStartPadding over the rows and two bars.
    expect([v.x, v.y, v.width, v.height]).toEqual([75 + 263, 35, 1.6, 2 * 24 + 40]);
    expect([v.label.x, v.label.y, v.label.anchor]).toEqual([75 + 263, 35 + 48 + 60, 'middle']);
  });

  it('sizes vert markers and their labels to the compacted row count in compact mode (#9284)', () => {
    const f = fixture()
      .addSection('Milestones')
      .addTask('Code freeze', 'vert, v1, 2014-01-03, 0d')
      .addSection('A')
      .addTask('a1', 'a1, 2014-01-01, 2d')
      .addTask('a2', 'a2, 2014-01-02, 2d')
      .addTask('a3', 'a3, 2014-01-03, 2d')
      .addSection('B')
      .addTask('b1', 'b1, 2014-01-01, 1d')
      .addTask('b2', 'b2, 2014-01-04, 1d');

    const { layout: compact } = lay(f, { displayMode: 'compact' });
    // Section A packs 3 tasks into 2 overlapping lanes; section B packs 2 tasks into 1 lane;
    // the vert-only section takes 0 rows -> 3 rows total (5 plain tasks).
    expect(compact.rows).toBe(3);
    expect(compact.height).toBe(100 + 3 * 24);
    const vCompact = compact.bars.find((b) => b.kind === 'vert')!;
    expect([vCompact.y, vCompact.height]).toEqual([35, 3 * 24 + 40]);
    expect(vCompact.label.y).toBe(35 + 3 * 24 + 60);
    expect(compact.bounds.height).toBe(compact.height);

    // Non-compact keeps one row per plain task (5 rows).
    const { layout: full } = lay(f);
    expect(full.rows).toBe(5);
    const vFull = full.bars.find((b) => b.kind === 'vert')!;
    expect([vFull.y, vFull.height]).toEqual([35, 5 * 24 + 40]);
    expect(vFull.label.y).toBe(35 + 5 * 24 + 60);
  });

  it('ends a bar where excluded days begin, pushing the end out', () => {
    // 2019-02-01 is a Friday: 1d plus the weekend ends on Monday, the bar on Saturday.
    const { layout } = lay(
      fixture()
        .setExcludes('weekends')
        .addTask('a', 'a,2019-02-01,1d')
        .addTask('b', 'b,2019-02-01,2019-02-05')
    );
    const [a] = layout.bars;
    expect(a!.end).toBe(at(2019, 2, 4));
    // Domain Feb 1 … Feb 5 (4 days): the bar is 1 day of it.
    expect(a!.width).toBe(Math.round(1050 / 4));
  });

  it('draws excluded runs from start to end of day, dropping a run still open at the end', () => {
    const { layout } = lay(
      fixture()
        .setExcludes('weekends')
        .addTask('a', 'a,2019-02-01,2019-02-04')
        .addTask('b', 'b,2019-02-08,2019-02-10')
    );
    // Domain Fri Feb 1 … Sun Feb 10: Sat 2 – Sun 3 is drawn; Sat 9 – Sun 10 is still open at the end.
    // A day is 1050 / 9 px: Feb 2 00:00 at round(116.7) = 117, Feb 3 23:59:59.999 at round(350.0) = 350.
    expect(layout.excludes).toEqual([{ x: 75 + 117, y: 35, width: 350 - 117, height: 148 - 85 }]);
  });

  it('clamps an excluded run that starts before the plot to its left edge (#774)', () => {
    // Fri Jul 4 20:30:30 starts the plot; the Fri–Sat weekend run starts at Fri 00:00, before it.
    // v12 draws that rect at a negative x, clipped by its `0 0 w h` viewBox. The end is pushed
    // out to Wed Jul 9 10:30:30, so the domain is 110 h.
    const { layout } = lay(
      fixture()
        .setDateFormat('YYYY-MM-DD HH:mm:ss')
        .setExcludes('weekends')
        .setWeekend('friday')
        .addTask('a', 'a1,2025-07-04 20:30:30,2025-07-08 10:30:30')
    );
    expect(layout.domain!.end - layout.domain!.start).toBe(110 * 3600 * 1000);
    // From the plot's left edge to Sat Jul 5 23:59:59.999, 27.49 h in: round(1050 · 27.49 / 110).
    expect(layout.excludes).toEqual([{ x: 75, y: 35, width: 262, height: 124 - 85 }]);
    expect(layout.bounds).toEqual({ x: 0, y: 0, width: 1200, height: layout.height });
  });

  it('drops an excluded run with nothing left inside the plot', () => {
    // A one-instant domain maps every time to the plot's middle, so the run has no width.
    const { layout } = lay(
      fixture()
        .setDateFormat('YYYY-MM-DD HH:mm:ss')
        .setExcludes('weekends')
        .addTask('a', 'a,2019-02-02 12:00:00,0d')
        .addTask('b', 'b,2019-02-02 12:00:00,0d')
    );
    expect(layout.excludes).toEqual([]);
  });

  it('skips exclude ranges over more than five years, with a warning', () => {
    const { layout, warnings } = lay(
      fixture().setExcludes('weekends').addTask('a', 'a,2014-01-01,2020-01-02')
    );
    expect(layout.excludes).toEqual([]);
    expect(warnings.map((w) => w.code)).toEqual(['GANTT_EXCLUDES_NOT_DRAWN']);
  });

  it('draws the today line only when now is in the domain (D275)', () => {
    const inside = lay(two(), {}, { now: at(2014, 1, 2, 12) }).layout.today;
    expect(inside).toEqual({ x: 75 + Math.round(1050 * (1.5 / 4)), y1: 25, y2: 148 - 25 });
    expect(lay(two()).layout.today).toBeUndefined();
    expect(
      lay(two().setTodayMarker('off'), {}, { now: at(2014, 1, 2) }).layout.today
    ).toBeUndefined();
    const styled = lay(two().setTodayMarker('stroke:red'), {}, { now: at(2014, 1, 2) }).layout;
    expect(styled.today!.style).toBe('stroke:red');
  });

  it('centres the title at w / 2 on titleTopMargin, and draws none when empty', () => {
    const { layout } = lay(two().setDiagramTitle('Plan'));
    expect([layout.title!.x, layout.title!.y, layout.title!.anchor]).toEqual([600, 25, 'middle']);
    expect(layout.title!.text.lineHeight).toBeGreaterThan(18);
    expect(lay(two().setDiagramTitle('  ')).layout.title).toBeUndefined();
  });

  it('takes the width from gantt.useWidth, then availableWidth, then 1200 (D272)', () => {
    expect(lay(two(), {}, { availableWidth: 800 }).layout.width).toBe(800);
    expect(lay(two(), { useWidth: 600 }, { availableWidth: 800 }).layout.width).toBe(600);
    expect(lay(two()).layout.plot.width).toBe(1050);
  });

  it('reads gantt.* lengths, warning once for a value it cannot use', () => {
    const { layout, warnings } = lay(two(), { barHeight: 30, barGap: 10, topPadding: 'x' });
    expect(layout.height).toBe(100 + 2 * 40);
    expect(warnings.map((w) => [w.code, w.path])).toEqual([
      ['GANTT_CONFIG_IGNORED', 'gantt.topPadding'],
    ]);
  });
});

describe('the time axis', () => {
  it('puts the bottom axis at h − 50, tick lines up to topPadding + gridLineStartPadding', () => {
    const { bottomAxis } = lay(two()).layout;
    expect([bottomAxis.y, bottomAxis.y1, bottomAxis.y2, bottomAxis.labelY]).toEqual([
      98,
      98,
      35,
      98 + 13,
    ]);
    // d3 picks 12-hour ticks for 4 days at 10 ticks.
    expect(bottomAxis.ticks).toHaveLength(9);
    expect(bottomAxis.ticks[0]).toMatchObject({ time: at(2014, 1, 1), x: 75, label: '2014-01-01' });
    expect(bottomAxis.ticks.at(-1)).toMatchObject({ x: 1125, label: '2014-01-05' });
  });

  it('labels the one tick of a one-instant domain with axisFormat (#774)', () => {
    const { layout } = lay(fixture().addTask('A', 'a,2024-01-01,0d').setAxisFormat('%d %b'));
    expect(layout.bottomAxis.ticks.map((t) => [t.x, t.label])).toEqual([[75 + 525, '01 Jan']]);
  });

  it('honours tickInterval and axisFormat, statement first', () => {
    const { bottomAxis } = lay(two().setTickInterval('1day').setAxisFormat('%a %d'), {
      tickInterval: '1week',
    }).layout;
    expect(bottomAxis.ticks.map((t) => t.label)).toEqual([
      'Wed 01',
      'Thu 02',
      'Fri 03',
      'Sat 04',
      'Sun 05',
    ]);
  });

  it('labels relative dates with %R, on whole numbers or every tickInterval units (#2850)', () => {
    const plan = (): LayoutFixture =>
      fixture().setDateFormat('relative month').addTask('a', 'a,0,36');
    const auto = lay(plan()).layout.bottomAxis.ticks.map((t) => t.label);
    expect(auto).toEqual(['0', '5', '10', '15', '20', '25', '30', '35']);
    const every = lay(plan().setTickInterval('6month').setAxisFormat('M%R')).layout.bottomAxis;
    expect(every.ticks.map((t) => t.label)).toEqual([
      'M0',
      'M6',
      'M12',
      'M18',
      'M24',
      'M30',
      'M36',
    ]);
    expect(every.ticks[0]!.x).toBe(75);
    expect(every.ticks.at(-1)!.x).toBe(1125);
  });

  it('draws no excluded days for relative dates, with a warning (#2850)', () => {
    const f = fixture()
      .setDateFormat('relative day')
      .setExcludes('weekends')
      .addTask('a', 'a,0,10');
    const { layout, warnings } = lay(f);
    expect(layout.excludes).toEqual([]);
    expect(warnings.map((w) => w.code)).toEqual(['GANTT_EXCLUDES_IGNORED']);
  });

  it('falls back to automatic relative ticks when tickInterval overflows (#2850)', () => {
    const plan = (): LayoutFixture =>
      fixture().setDateFormat('relative month').addTask('a', 'a,0,36');
    const auto = lay(plan()).layout.bottomAxis.ticks.map((t) => t.label);
    const huge = lay(plan().setTickInterval(`${'9'.repeat(309)}month`)).layout.bottomAxis;
    expect(huge.ticks.map((t) => t.label)).toEqual(auto);
  });

  it('draws no today line for relative dates (#2850)', () => {
    const f = fixture().setDateFormat('relative day').addTask('a', 'a,0,10');
    expect(lay(f, {}, { now: at(2006, 1, 3) }).layout.today).toBeUndefined();
  });

  it('starts week ticks on the weekday statement, then gantt.weekday, then Sunday (D279)', () => {
    const f = (): LayoutFixture =>
      fixture().addTask('a', 'a,2014-01-01,30d').setTickInterval('1week');
    const day = (l: GanttLayout): number => new Date(l.bottomAxis.ticks[0]!.time).getDay();
    expect(day(lay(f()).layout)).toBe(0);
    expect(day(lay(f(), { weekday: 'monday' }).layout)).toBe(1);
    expect(day(lay(f().setWeekday('friday'), { weekday: 'monday' }).layout)).toBe(5);
  });

  it('falls back to automatic ticks past 10,000, with a warning', () => {
    const { layout, warnings } = lay(
      fixture().addTask('a', 'a,2014-01-01,365d').setTickInterval('1millisecond')
    );
    expect(layout.bottomAxis.ticks.length).toBeLessThan(20);
    expect(warnings.map((w) => w.code)).toEqual(['GANTT_TICK_INTERVAL_IGNORED']);
  });

  it('formats dateFormat D as %d', () => {
    const { bottomAxis } = lay(
      new (fixture().constructor as new () => LayoutFixture)()
        .setDateFormat('D')
        .addTask('a', 'a,1,3d')
    ).layout;
    expect(bottomAxis.ticks[0]!.label).toMatch(/^\d\d$/);
  });

  it('draws a top axis for the statement or gantt.topAxis (D273)', () => {
    expect(lay(two()).layout.topAxis).toBeUndefined();
    const top = lay(two().enableTopAxis()).layout.topAxis!;
    expect([top.y, top.y1, top.y2, top.labelY]).toEqual([50, 50, 148 - 35, 47]);
    expect(lay(two(), { topAxis: true }).layout.topAxis).toBeDefined();
  });
});

describe('nothing to schedule (D277)', () => {
  it('draws the title and an empty plot without ticks, with no warning', () => {
    const { layout, warnings } = lay(fixture().setDiagramTitle('Empty'));
    expect(layout.domain).toBeUndefined();
    expect([layout.rows, layout.height, layout.bars, layout.bottomAxis.ticks]).toEqual([
      0,
      100,
      [],
      [],
    ]);
    expect(layout.title).toBeDefined();
    expect(warnings).toEqual([]);
  });

  it('treats a chart of only vert markers as empty', () => {
    const { layout } = lay(fixture().addTask('v', 'vert, v, 2014-01-02, 0d'));
    expect([layout.domain, layout.bars]).toEqual([undefined, []]);
  });

  it('maps a one-instant domain to the middle, with one tick there (#774)', () => {
    const { layout } = lay(fixture().addTask('m', 'milestone, m, 2014-01-02, 0d'));
    expect(layout.bars[0]!.x).toBe(75 + 525 - 10);
    expect(layout.bottomAxis.ticks).toEqual([
      expect.objectContaining({ time: at(2014, 1, 2), x: 75 + 525, label: '2014-01-02' }),
    ]);
  });

  it('keeps the row of a task that never resolves, draws no bar for it, and warns GANTT_UNRESOLVED_TASK', () => {
    const { layout, warnings } = lay(
      fixture().addTask('a', 'a,after b,1d').addTask('b', 'b,after a,1d')
    );
    expect([layout.rows, layout.bands.length, layout.bars]).toEqual([2, 2, []]);
    expect(warnings).toEqual([
      {
        code: 'GANTT_UNRESOLVED_TASK',
        message:
          'No dates could be worked out for task(s) "a", "b": check their "after" and "until" ids for tasks that wait for each other.',
      },
    ]);
  });
});

describe('warnings and errors (D274, D276)', () => {
  it('warns once for unknown after, until and click ids, and once for bad durations', () => {
    const { warnings } = lay(
      fixture()
        .addTask('a', 'a,after x,1d')
        .addTask('b', 'b,after y x,1d')
        .addTask('c', 'c,2014-01-01,until z')
        .addTask('d', 'd,2014-01-01,soon')
        .addTask('e', 'e,2014-01-01,later')
        .click('a', 'w')
    );
    expect(warnings.map((w) => w.code)).toEqual(['GANTT_UNKNOWN_TASK', 'GANTT_BAD_DURATION']);
    expect(warnings[0]!.message).toBe(
      'No task has the id "x", "y" (named by "after"): the task starts at midnight today. ' +
        'No task has the id "z" (named by "until"): the task ends at midnight today. ' +
        'No task written before the click has the id "w": the click does nothing.'
    );
    expect(warnings[1]!.message).toContain('"soon", "later"');
    expect(warnings[1]!.message).not.toContain('A milestone needs');
  });

  describe('GANTT_BAD_DURATION appends the milestone hint for milestones (D826)', () => {
    const messageOf = (f: LayoutFixture | GanttModel): string => {
      const { warnings } = lay(f);
      expect(warnings.map((w) => w.code)).toEqual(['GANTT_BAD_DURATION']);
      return warnings[0]!.message;
    };

    it('keeps the plain message when no milestone has a bad duration', () => {
      expect(messageOf(fixture().addTask('a', 'a, 2023-01-01, soon'))).toBe(
        '"soon": neither a date in the dateFormat nor a duration such as "3d", so the task gets no duration.'
      );
    });

    it('appends the milestone hint when a milestone has a bad duration', () => {
      expect(messageOf(fixture().addTask('M1', 'milestone, 2023-01-01, m1'))).toBe(
        '"m1": neither a date in the dateFormat nor a duration such as "3d", so the task gets no duration. ' +
          'A milestone needs an id and a duration, e.g. "Milestone :milestone, m1, 2023-01-01, 0d".'
      );
    });

    it('emits one warning with the milestone hint when plain and milestone tasks both have bad durations', () => {
      expect(
        messageOf(
          fixture().addTask('a', 'a, 2023-01-01, soon').addTask('M1', 'milestone, 2023-01-01, m1')
        )
      ).toBe(
        '"soon", "m1": neither a date in the dateFormat nor a duration such as "3d", so the task gets no duration. ' +
          'A milestone needs an id and a duration, e.g. "Milestone :milestone, m1, 2023-01-01, 0d".'
      );
    });
  });

  describe('GANTT_UNKNOWN_TASK names only what applies (D727)', () => {
    const messageOf = (f: LayoutFixture | GanttModel): string => {
      const { warnings } = lay(f);
      expect(warnings.map((w) => w.code)).toEqual(['GANTT_UNKNOWN_TASK']);
      return warnings[0]!.message;
    };

    it('says only what an unknown after does', () => {
      expect(
        messageOf(fixture().addTask('a', 'a,2014-01-01,1d').addTask('b', 'b,after zz,2d'))
      ).toBe('No task has the id "zz" (named by "after"): the task starts at midnight today.');
    });

    it('says only what an unknown until does', () => {
      expect(messageOf(fixture().addTask('a', 'a,2014-01-01,until zz'))).toBe(
        'No task has the id "zz" (named by "until"): the task ends at midnight today.'
      );
    });

    it('says only what an unknown click does', () => {
      expect(messageOf(fixture().addTask('a', 'a,2014-01-01,1d').click('a', 'w'))).toBe(
        'No task written before the click has the id "w": the click does nothing.'
      );
    });

    it('gives the milestone hint only when a milestone named the id', () => {
      const plain = messageOf(fixture().addTask('a', 'a,after zz,1d'));
      const milestone = messageOf(fixture().addTask('m', 'milestone, m1, after zz, 0d'));
      expect(plain).not.toContain('ilestone');
      expect(milestone).toContain('"zz" (named by "after")');
      expect(milestone).toContain('A milestone needs an id and a duration');
    });

    it('gives no milestone hint for the reserved id', () => {
      const text = messageOf(fixture().addTask('m', 'milestone, m1, after __proto__, 0d'));
      expect(text).toContain('"__proto__" is reserved');
      expect(text).not.toContain('A milestone needs');
    });

    it('calls __proto__ reserved for after, until and click', () => {
      const text = messageOf(
        fixture()
          .addTask('a', 'a,after __proto__,1d')
          .addTask('b', 'b,2014-01-01,until __proto__')
          .click('__proto__')
      );
      expect(text).toBe(
        'The id "__proto__" is reserved and cannot be referenced: ' +
          'an "after" naming it starts at midnight today, an "until" naming it ends at midnight today, ' +
          'and a click naming it does nothing.'
      );
    });

    it('keeps a reserved id out of the unknown-id clauses', () => {
      const text = messageOf(fixture().addTask('a', 'a,after __proto__ x,1d'));
      expect(text).toBe(
        'No task has the id "x" (named by "after"): the task starts at midnight today. ' +
          'The id "__proto__" is reserved and cannot be referenced: an "after" naming it starts at midnight today.'
      );
    });
  });

  it('rejects a schedule error as SEMANTIC at the task data', () => {
    const source = 'gantt\n  dateFormat YYYY-MM-DD\n  a :a, 2014-01-01, 1d\n  b :b, someday, 1d';
    let error: unknown;
    try {
      lay(parseGantt(source).model);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(MermaidError);
    const e = error as MermaidError;
    // At the `:` of `b`'s data, line 4 column 5.
    expect([e.code, e.line, e.column]).toEqual(['SEMANTIC', 4, 5]);
    expect(e.diagnostics[0]!.code).toBe('GANTT_INVALID_DATE');
    expect(e.message).toContain('Invalid date:someday');
  });

  it.each([
    ['a first task with no start', 'a :1d', 'GANTT_NO_START'],
    ['too many fields', 'a :a,b,2014-01-01,1d', 'GANTT_TOO_MANY_FIELDS'],
  ])('rejects %s', (_name, task, code) => {
    expect(() => lay(parseGantt(`gantt\ndateFormat YYYY-MM-DD\n${task}`).model)).toThrow(
      expect.objectContaining({
        code: 'SEMANTIC',
        diagnostics: [expect.objectContaining({ code })],
      })
    );
  });

  it.each([NaN, Infinity, undefined])('rejects now = %s rather than draw NaN', (now) => {
    expect(() => lay(two(), {}, { now: now as number })).toThrow(/valid "now"/);
  });
});

describe('the invariants', () => {
  it('catch NaN, a bar off the plot, overlapping compact rows and unsorted ticks', () => {
    const { layout } = lay(two(), { displayMode: 'compact' });
    const [a, b] = layout.bars;
    const broken: GanttLayout = {
      ...layout,
      bars: [{ ...a!, x: NaN }, b!],
    };
    expect(ganttLayoutViolations(broken)).toEqual(['layout.bars[0].x is NaN']);
    const off: GanttLayout = {
      ...layout,
      bars: [
        { ...a!, x: 2000 },
        { ...b!, y: a!.y, start: a!.start },
      ],
      bottomAxis: { ...layout.bottomAxis, ticks: [...layout.bottomAxis.ticks].reverse() },
    };
    const found = ganttLayoutViolations(off);
    expect(found).toContain('bar "a" is outside the plot');
    expect(found).toContain(`two bars in the row at y=${a!.y} overlap`);
    expect(found.some((v) => v.includes('not ascending'))).toBe(true);
  });
});

describe('review fixes (#379 fix round)', () => {
  const parsed = (src: string): GanttModel => parseGantt(src).model;

  it('marks the task a click names as v12 parse-time setClass did: the latest one before it', () => {
    const { layout } = lay(
      parsed(
        'gantt\ndateFormat YYYY-MM-DD\nclick a href "u"\na :a,2024-01-01,3d\nb :b,2024-01-02,3d\n' +
          'click b href "u"\nb :b,2024-01-05,3d'
      )
    );
    const byTask = new Map(layout.bars.map((b) => [b.task, b.clickable]));
    expect([byTask.get(0), byTask.get(1), byTask.get(2)]).toEqual([false, true, false]);
  });

  it('gives a compact section whose tasks never resolve one lane and its title', () => {
    const { layout } = lay(
      parsed(
        'gantt\ndateFormat YYYY-MM-DD\nsection A\na :a,2024-01-01,3d\nsection B\nc :c, after c, 1d'
      ),
      { displayMode: 'compact' }
    );
    expect([layout.rows, layout.height]).toEqual([2, 148]);
    expect(layout.sections.map((s) => [s.section, s.rows])).toEqual([
      ['A', 1],
      ['B', 1],
    ]);
  });

  it("estimates a month as dayjs's 365 / 12 days, so 9,900 monthly ticks are drawn", () => {
    const { layout, warnings } = lay(
      fixture().setTickInterval('1month').addTask('a', 'a,2000-01-01,2825-01-01')
    );
    expect(warnings).toEqual([]);
    expect(layout.bottomAxis.ticks).toHaveLength(9901);
  });

  it('draws d3 ticks over a reversed domain, warning for a tickInterval as v12 did', () => {
    const f = (): LayoutFixture => fixture().addTask('a', 'a, 2024-01-10, 2024-01-05');
    const auto = lay(f());
    expect(auto.layout.domain).toEqual({ start: at(2024, 1, 10), end: at(2024, 1, 5) });
    expect(auto.layout.bottomAxis.ticks).toHaveLength(11);
    expect(auto.warnings).toEqual([]);
    const every = lay(f().setTickInterval('1day'));
    expect(every.layout.bottomAxis.ticks).toHaveLength(11);
    expect(every.warnings.map((w) => w.code)).toEqual(['GANTT_TICK_INTERVAL_IGNORED']);
  });

  it.each([NaN, 0, -5, Infinity])('ignores availableWidth %s, falling back to 1200', (w) => {
    expect(lay(two(), {}, { availableWidth: w }).layout.width).toBe(1200);
  });
});

describe('final review fixes', () => {
  const parsed = (src: string): GanttModel => parseGantt(src).model;

  it('warns GANTT_UNKNOWN_TASK for a click naming no task written before it', () => {
    const { warnings } = lay(
      parsed('gantt\ndateFormat YYYY-MM-DD\nclick a href "u"\na :a, 2024-01-01, 3d')
    );
    expect(warnings.map((w) => w.code)).toEqual(['GANTT_UNKNOWN_TASK']);
    expect(warnings[0]!.message).toContain('"a"');
  });

  it('shows a math span as written when no inline provider takes it', () => {
    const { layout } = lay(fixture().addTask('$$x^2 \\neq y$$ & y', 'a,2014-01-01,1d'));
    const text = layout.bars[0]!.label.text;
    expect(lineTexts(text)).toEqual(['$$x^2 \\neq y$$ & y']);
    expect(text.lines.flat().every((r) => r.style === 0)).toBe(true);
  });

  it('passes a math span an inline provider takes through untouched', () => {
    const inline = inlineSpans(
      [
        {
          open: '$$',
          close: '$$',
          box: () => ({ width: 8, height: 10, baseline: 8, node: { tag: 'rect', attrs: {} } }),
        },
      ],
      () => undefined
    );
    const layout = layoutGantt(fixture().addTask('$$<b>x</b>$$ & y', 'a,2014-01-01,1d').model(), {
      config: { gantt: {} } as ResolvedConfig,
      measurer: tableMeasurer,
      theme: createTheme(spec),
      warn: () => undefined,
      now: NOW,
      inline,
    });
    const runs = layout.bars[0]!.label.text.lines.flat();
    expect(runs.map((r) => [r.kind ?? 'text', r.text])).toEqual([
      ['box', '$$<b>x</b>$$'],
      ['text', ' & y'],
    ]);
  });

  it('gives a section title the AST id of the section that holds its tasks', () => {
    const { layout } = lay(
      parsed(
        'gantt\ndateFormat YYYY-MM-DD\nsection A\nsection B\nb :b, 2024-01-01, 1d\nsection A\na :a, 2024-01-01, 1d'
      )
    );
    expect(layout.sections.map((s) => [s.section, s.ast])).toEqual([
      ['B', 's:B'],
      ['A', 's:A@2'],
    ]);
  });
});

// D803 (spec #1368 T11): the title, section names and task labels go through core's label
// handler. Tags draw, a quoted markdown string is markdown, a written `\n` breaks, and all else
// is plain text. With `markdownAlwaysOn` every label is markdown, quoted or not.
describe('gantt labels follow the label handler (D803)', () => {
  const runs = (t: MeasuredLabel): [string, number][][] =>
    t.lines.map((l) => l.map((r) => [r.text, r.style] as [string, number]));
  const B = Style.Bold;
  const I = Style.Italic;
  const labelled = (label: string): LayoutFixture =>
    fixture()
      .setDiagramTitle(`title ${label}`)
      .addSection(`section ${label}`)
      .addTask(`task ${label}`, 'a,2014-01-01,1d');
  const texts = (layout: GanttLayout): MeasuredLabel[] => [
    layout.title!.text,
    layout.sections[0]!.text,
    layout.bars[0]!.label.text,
  ];

  for (const markdownAlwaysOn of [false, true]) {
    const config = { markdownAlwaysOn };
    describe(`markdownAlwaysOn: ${markdownAlwaysOn}`, () => {
      it('draws the common tags in the title, section names and task labels', () => {
        const { layout } = lay(labelled('<b>b</b> <i>i</i><br>H<sub>2</sub>O'), {}, { config });
        for (const [kind, t] of ['title', 'section', 'task'].map(
          (k, i) => [k, texts(layout)[i]!] as const
        )) {
          expect(runs(t)[0]).toEqual([
            [`${kind} `, 0],
            ['b', B],
            [' ', 0],
            ['i', I],
          ]);
          expect(lineTexts(t)[1]).toBe('H2O');
        }
      });

      it('reads a quoted markdown string as markdown, without its wrapper', () => {
        const { layout } = lay(
          fixture()
            .setDiagramTitle('"`title **b** _i_`"')
            .addSection('"`section **b** _i_`"')
            .addTask('"`task **b** _i_`" ', 'a,2014-01-01,1d'),
          {},
          { config }
        );
        for (const t of texts(layout)) {
          const [first, bold, gap, ital] = runs(t)[0]!;
          expect(first![0]).toMatch(/^(title|section|task) $/);
          expect([bold, gap, ital]).toEqual([
            ['b', B],
            [' ', 0],
            ['i', I],
          ]);
        }
      });

      it('breaks a written \\n in the title, section names and task labels', () => {
        const { layout } = lay(labelled('one\\ntwo'), {}, { config });
        expect(texts(layout).map(lineTexts)).toEqual([
          ['title one', 'two'],
          ['section one', 'two'],
          ['task one', 'two'],
        ]);
      });
    });
  }

  it('draws plain markdown, bare backticks and a code span as written by default', () => {
    for (const label of ['**b** _i_', '`**b** _i_`', 'a `code` b', 'List<T>']) {
      const { layout, warnings } = lay(labelled(label));
      // D800: plain markdown is drawn as written, with one warning for the three labels.
      expect(warnings.map((w) => w.code)).toEqual(
        label === '**b** _i_' ? ['MARKDOWN_NOT_READ'] : []
      );
      for (const t of texts(layout)) {
        expect(lineTexts(t)).toHaveLength(1);
        expect(lineTexts(t)[0]).toMatch(new RegExp(`${escapeRe(label)}$`));
        expect(t.lines.flat().every((r) => r.style === 0)).toBe(true);
      }
    }
  });

  describe('with markdownAlwaysOn every label is markdown', () => {
    const config = { markdownAlwaysOn: true };

    it('draws plain **b** _i_ bold and italic in the title, section names and task labels', () => {
      const { layout } = lay(labelled('**b** _i_'), {}, { config });
      for (const t of texts(layout)) {
        expect(runs(t)[0]!.slice(1)).toEqual([
          ['b', B],
          [' ', 0],
          ['i', I],
        ]);
      }
    });

    it('draws a code span as inline code, and keeps List<T> as text', () => {
      const { layout } = lay(labelled('a `code` b List<T>'), {}, { config });
      for (const t of texts(layout)) {
        expect(lineTexts(t)).toHaveLength(1);
        const code = t.lines[0]!.find((r) => r.text === 'code');
        expect(code?.style).toBe(Style.Mono);
        expect(lineTexts(t)[0]).toMatch(/a code b List<T>$/);
      }
    });

    it('places a task label of inline code or a list item sanely in its bar', () => {
      const plain = lay(fixture().addTask('a code b', 'a,2014-01-01,30d')).layout.bars[0]!;
      for (const label of ['a `code` b', '- item one']) {
        const bar = lay(fixture().addTask(label, 'a,2014-01-01,30d'), {}, { config }).layout
          .bars[0]!;
        expect(bar.label.text.lines).toHaveLength(1);
        expect(bar.label.side).toBe('inside');
        expect(bar.label.y).toBeCloseTo(plain.label.y);
        expect(bar.label.text.width).toBeGreaterThan(0);
        expect(bar.label.text.width).toBeLessThan(bar.width);
      }
    });
  });

  it('centres a task label of several lines on its bar, and lifts a title of several', () => {
    const single = lay(labelled('one')).layout;
    const double = lay(labelled('one<br>two')).layout;
    const [a, b] = [single.bars[0]!.label, double.bars[0]!.label];
    expect(b.text.lines).toHaveLength(2);
    // The block's middle is where the one line's middle is.
    expect(b.y - b.text.baseline + b.text.height / 2).toBeCloseTo(
      a.y - a.text.baseline + a.text.height / 2
    );
    // The title's last line sits where a one-line title sits, so it never covers the chart.
    const [t1, t2] = [single.title!, double.title!];
    expect(t2.y + t2.text.lineHeight).toBeCloseTo(t1.y);
    expect(double.bounds.y).toBeLessThan(single.bounds.y);
  });

  it('measures an axis label as written: the axis format is no label', () => {
    const width = (axisFormat: string): number =>
      lay(fixture().addTask('t', 'a,2014-01-01,1d').setAxisFormat(axisFormat)).layout.bottomAxis
        .ticks[0]!.width;
    expect(width('%d<br>x')).toBeGreaterThan(width('%dx'));
  });
});

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type RawGlob = (
  pattern: string,
  options: { query: '?raw'; import: 'default'; eager: true }
) => Readonly<Record<string, string>>;
const FIXTURES = (import.meta as ImportMeta & { glob: RawGlob }).glob(
  '../../../../e2e/diagrams/gantt/**/*.mmd',
  { query: '?raw', import: 'default', eager: true }
);

/** The model of the fixture at `path` under `e2e/diagrams/gantt/`, front matter dropped. */
function fixtureModel(path: string): GanttModel {
  const source = FIXTURES[`../../../../e2e/diagrams/gantt/${path}.mmd`];
  if (source === undefined) throw new Error(`no fixture e2e/diagrams/gantt/${path}.mmd`);
  return parseGantt(source.replace(/^---\n[\s\S]*?\n---\n/, '')).model;
}

describe('a label wider than its drawn bar (#1249, D729)', () => {
  const path = 'nightly-check/handle-multiline-section-titles-with-different-line-breaks';

  it('goes right of a bar that excludes shortened, though its unshortened span would hold it', () => {
    // "Implement parser and jison": the label is 132.66 wide, the span 185 (`end`), the drawn
    // bar 123 (`renderEnd`): v12 chose `inside` from the span and placed it from the bar.
    const { layout } = lay(fixtureModel(path));
    const bar = layout.bars.find((b) => b.id === 'task2')!;
    expect(bar.width).toBeCloseTo(123, 0);
    expect(bar.label.text.width).toBeGreaterThan(bar.width);
    expect(bar.label.text.width).toBeLessThan(185);
    expect([bar.label.side, bar.label.anchor]).toEqual(['right', 'start']);
    expect(bar.label.x).toBeCloseTo(bar.x + bar.width + 5, 5);
  });

  it('leaves the labels that fit their bar centred inside it', () => {
    const { layout } = lay(fixtureModel(path));
    const inside = layout.bars.filter((b) => b.label.side === 'inside');
    expect(inside.length).toBeGreaterThan(5);
    for (const b of inside) {
      expect(b.label.anchor).toBe('middle');
      expect(b.label.x).toBeCloseTo(b.x + b.width / 2, 5);
    }
  });

  it('is reported by the invariants when an inside label is wider than its bar', () => {
    const { layout } = lay(two());
    const [a, b] = layout.bars;
    const wide: GanttBar = {
      ...a!,
      width: a!.label.text.width - 1,
      label: { ...a!.label, side: 'inside' },
    };
    expect(ganttLayoutViolations({ ...layout, bars: [wide, b!] })).toContain(
      'bar "a" has an inside label wider than its bar'
    );
  });
});

describe('a task that ends before its start (#9335, D961)', () => {
  // v12 drew the bar with a negative width (nothing) and its label from the end, left of the
  // plot, where its `0 0 w h` viewBox cut it off. The bar is 0 wide here; the label is placed
  // from that drawn bar too, so the bounds (D224) do not stretch to reach the end.
  const deploy = (end: string): LayoutFixture =>
    fixture()
      .setDateFormat('HH:mm')
      .addSection('Deploy')
      .addTask('Drain', 'a1, 15:00, 20m')
      .addTask('Migrate', `a2, 15:20, ${end}`)
      .addTask('Smoke', 'a3, 15:45, 15m');

  it.each([
    ['an unknown until id, which ends it at midnight today', deploy('until nope')],
    [
      'an end date before its start',
      fixture()
        .addSection('S')
        .addTask('A', 'a1, 2024-01-10, 3d')
        .addTask('Migrate', 'a2, 2024-01-12, 2023-06-01'),
    ],
  ])('keeps the chart its width, with the label right of the empty bar: %s', (_, f) => {
    const { layout } = lay(f);
    expect(layout.bounds).toEqual({ x: 0, y: 0, width: 1200, height: layout.height });
    const bar = layout.bars.find((b) => b.id === 'a2')!;
    expect(bar.width).toBe(0);
    expect([bar.label.side, bar.label.anchor]).toEqual(['right', 'start']);
    expect(bar.label.x).toBeCloseTo(bar.x + 5, 5);
  });

  it.each([
    ['an until naming an earlier task', 'B, a2, 16:00, until a1'],
    ['an end time before its start', 'B, a2, 16:00, 15:10'],
  ])('ends the axis at its start when it starts after every other task ends: %s', (_, line) => {
    // v12's axis ends at the latest end (15:20), so the 16:00 start was right of the plot.
    const [text, ...data] = line.split(', ');
    const { layout } = lay(
      fixture()
        .setDateFormat('HH:mm')
        .addTask('A', 'a1, 15:00, 20m')
        .addTask(text!, data.join(', '))
    );
    expect(layout.bounds).toEqual({ x: 0, y: 0, width: 1200, height: layout.height });
    const bar = layout.bars.find((b) => b.id === 'a2')!;
    // From A's start, 15:00, to B's start, 16:00.
    expect(layout.domain!.end - layout.domain!.start).toBe(60 * 60 * 1000);
    expect([bar.x, bar.width]).toEqual([layout.plot.x + layout.plot.width, 0]);
    // "B" fits the right padding, so v12's side rule keeps it right of the bar.
    expect([bar.label.side, bar.label.anchor]).toEqual(['right', 'start']);
  });

  it('keeps a reversed axis as v12 drew it: every start after every end', () => {
    const { layout } = lay(fixture().addTask('a', 'a, 2024-01-10, 2024-01-05'));
    expect(layout.domain).toEqual({ start: at(2024, 1, 10), end: at(2024, 1, 5) });
    expect(layout.bounds).toEqual({ x: 0, y: 0, width: 1200, height: layout.height });
  });

  it('runs a reversed axis from the latest start to the earliest end, so every task is inside', () => {
    // v12's domain would be Jan 10 → Jan 6, which leaves b's Jan 20 start far left of the plot.
    const { layout } = lay(
      fixture().addTask('A', 'a, 2024-01-10, 2024-01-05').addTask('B', 'b, 2024-01-20, 2024-01-06')
    );
    expect(layout.domain).toEqual({ start: at(2024, 1, 20), end: at(2024, 1, 5) });
    expect(layout.bounds).toEqual({ x: 0, y: 0, width: 1200, height: layout.height });
    expect(layout.bars.map((b) => b.id).sort()).toEqual(['a', 'b']);
    for (const bar of layout.bars) {
      expect(bar.x).toBeGreaterThanOrEqual(layout.plot.x);
      expect(bar.x + bar.width).toBeLessThanOrEqual(layout.plot.x + layout.plot.width);
    }
  });

  it('keeps the chart its width for an unknown after id too, which starts the task at midnight', () => {
    // Not a task that ends before its start: it is drawn at midnight today, as in v12, and the
    // axis runs from there. The chart is crowded but keeps its width (D961).
    const { layout, warnings } = lay(
      fixture()
        .setDateFormat('HH:mm')
        .addSection('Deploy')
        .addTask('Drain', 'a1, 15:00, 20m')
        .addTask('Migrate', 'a2, after nope, 20m')
    );
    expect(layout.bounds).toEqual({ x: 0, y: 0, width: 1200, height: layout.height });
    expect(layout.bars.find((b) => b.id === 'a2')!.x).toBe(layout.plot.x);
    expect(warnings.map((w) => w.code)).toEqual(['GANTT_UNKNOWN_TASK']);
  });

  it('still warns about the unknown id, and still ends the task at midnight today', () => {
    const { layout, warnings } = lay(deploy('until nope'));
    // `HH:mm` dates fall on the day of NOW (2031-05-06); the end is that day's midnight.
    const bar = layout.bars.find((b) => b.id === 'a2')!;
    expect([bar.start, bar.end]).toEqual([at(2031, 5, 6, 15) + 20 * 60 * 1000, at(2031, 5, 6)]);
    expect(warnings.map((w) => [w.code, w.message])).toEqual([
      [
        'GANTT_UNKNOWN_TASK',
        'No task has the id "nope" (named by "until"): the task ends at midnight today.',
      ],
    ]);
  });
});
