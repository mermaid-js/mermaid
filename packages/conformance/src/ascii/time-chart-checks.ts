import { expect } from 'vitest';
import { cellWidth } from '@mermaid-js/core/ascii';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import type { GanttLayout } from '@mermaid-js/diagram-gantt/testing';
import type { JourneyLayout } from '@mermaid-js/diagram-journey/testing';
import type { TimelineLayout } from '@mermaid-js/diagram-timeline/testing';

export type Charset = 'ascii' | 'unicode';

function lines(label?: MeasuredLabel): string[] {
  return (label?.lines ?? []).map((runs) =>
    runs
      .map((r) => r.text)
      .join('')
      .trimEnd()
  );
}

/** An independent ISO representation of the scheduler's local date and sub-day precision. */
function localTime(time: number): string {
  const d = new Date(time);
  const two = (n: number) => String(n).padStart(2, '0');
  let s =
    String(d.getFullYear()).padStart(4, '0') + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  if (d.getHours() || d.getMinutes() || d.getSeconds() || d.getMilliseconds())
    s += ' ' + two(d.getHours()) + ':' + two(d.getMinutes());
  if (d.getSeconds() || d.getMilliseconds()) s += ':' + two(d.getSeconds());
  if (d.getMilliseconds()) s += '.' + String(d.getMilliseconds()).padStart(3, '0');
  return s;
}

export function checkSchedule(text: string, layout: GanttLayout, charset: Charset): void {
  for (const label of [layout.title?.text, ...layout.sections.map((s) => s.text)]) {
    for (const line of lines(label)) expect(text).toContain(line);
  }
  const rows = text.split('\n');
  let next = rows.findIndex((r) => /^\s*[-+─┴]{2,}$/u.test(r)) + 1;
  const marks =
    charset === 'ascii'
      ? { bar: '#', vert: '|', milestone: '*' }
      : { bar: '█', vert: '│', milestone: '◆' };
  const columns = [];
  for (const bar of [...layout.bars].sort((a, b) => a.task - b.task)) {
    const { column, following } = scheduledRow(rows, next, bar, marks[bar.kind]);
    columns.push({
      time: bar.milestone ? (bar.start + bar.end) / 2 : bar.start,
      column,
    });
    next = following;
  }
  columns.sort((a, b) => a.time - b.time);
  for (let i = 1; i < columns.length; i++) {
    const previous = columns[i - 1]!;
    const current = columns[i]!;
    if (previous.time === current.time) expect(current.column).toBe(previous.column);
    else expect(current.column).toBeGreaterThanOrEqual(previous.column);
  }
}

function scheduledRow(
  rows: readonly string[],
  next: number,
  bar: GanttLayout['bars'][number],
  mark: string
) {
  const dates =
    bar.end === bar.start
      ? localTime(bar.start)
      : localTime(bar.start) + ' .. ' + localTime(bar.end);
  const dateRow = rows.findIndex((row, i) => i >= next && row.endsWith(dates));
  expect(dateRow, bar.id + ' ' + dates).toBeGreaterThanOrEqual(next);
  const label = lines(bar.label.text);
  const first = rows.findIndex((row, i) => i >= next && row.startsWith(label[0] ?? ''));
  expect(first, bar.id).toBeGreaterThanOrEqual(next);
  expect(first, bar.id).toBeLessThanOrEqual(dateRow);
  for (const [i, line] of label.entries()) expect(rows[first + i], bar.id).toContain(line);
  checkStatus(rows[first + label.length - 1]!, bar);
  const candidates = rows.slice(first, dateRow + 1).map((row) => row.split(dates)[0]!.trimEnd());
  const shape = candidates.find((r) => r.endsWith(mark));
  expect(shape, bar.id + ' ' + mark).toBeDefined();
  let column = shape!.length;
  while (column && shape![column - 1] === mark) column--;
  return {
    column: cellWidth(shape!.slice(0, column)),
    following: Math.max(first + label.length, dateRow + 1),
  };
}

function checkStatus(row: string, bar: GanttLayout['bars'][number]) {
  const flags = [
    [bar.done, 'done'],
    [bar.active, 'active'],
    [bar.crit, 'critical'],
    [bar.milestone, 'milestone'],
    [bar.kind === 'vert', 'vertical'],
  ] as const;
  for (const [active, flag] of flags) if (active) expect(row).toContain(flag);
}

export function checkJourney(text: string, layout: JourneyLayout, charset: Charset): void {
  const labels = [
    layout.title,
    ...layout.tasks.map((t) => t.label),
    ...layout.bands.map((b) => b.label),
  ];
  for (const label of labels) for (const line of lines(label?.text)) expect(text).toContain(line);
  const scored = [...text.matchAll(/(?:^|\s)(\S+) {2}([●○*o]{1,5})(?=\s|$)/gu)];
  expect(scored).toHaveLength(layout.tasks.length);
  const names = new Map(layout.legend.map((e) => [e.actor, lines(e.label.text)]));
  for (const [i, task] of layout.tasks.entries()) {
    const score = scored[i]!;
    expect(score[1]).toBe(String(task.drawnScore));
    const marker = charset === 'ascii' ? '*' : '●';
    const empty = charset === 'ascii' ? 'o' : '○';
    expect(score[2]).toBe(task.drawnScore ? marker.repeat(Math.ceil(task.drawnScore)) : empty);
    const actors = text.slice(score.index + score[0].length, scored[i + 1]?.index);
    let next = 0;
    for (const dot of task.dots) {
      for (const line of names.get(dot.actor)!) {
        const pos = actors.indexOf(line, next);
        expect(pos, task.ast + ' ' + dot.actor).toBeGreaterThanOrEqual(next);
        next = pos + line.length;
      }
    }
  }
}

export function checkTimeline(text: string, layout: TimelineLayout, charset: Charset): void {
  const boxes = [...layout.sections, ...layout.periods.flatMap((p) => [p, ...p.events])];
  for (const label of [layout.title?.text, ...boxes.map((b) => b.label)])
    for (const line of lines(label)) expect(text).toContain(line);
  const rows = text.split('\n');
  const used = new Set<string>();
  for (const period of layout.periods) {
    // Each occurrence needs its own header and ordered, aligned event connectors.
    const name = lines(period.label)[0] ?? '';
    const found = positions(rows, name).find(({ x, y, col }) => {
      if (used.has(y + ',' + x)) return false;
      const below = y + Math.max(1, period.label.lines.length);
      if (layout.direction === 'LR') return matchesEvents(rows, period, charset, below, col);
      return matchesEvents(rows, period, charset, y) || matchesEvents(rows, period, charset, below);
    });
    expect(
      found,
      name + ' → ' + period.events.map((e) => lines(e.label)[0]).join(', ')
    ).toBeDefined();
    used.add(found!.y + ',' + found!.x);
  }
}

function positions(rows: readonly string[], label: string) {
  const matches = [];
  for (const [y, row] of rows.entries()) {
    for (let x = row.indexOf(label); x >= 0; x = row.indexOf(label, x + 1)) {
      matches.push({ y, x, col: cellWidth(row.slice(0, x)) });
      if (x === row.length) break;
    }
  }
  return matches;
}

function matchesEvents(
  rows: string[],
  period: TimelineLayout['periods'][number],
  charset: Charset,
  top: number,
  column?: number
): boolean {
  let y = top;
  let aligned = column;
  for (const [i, event] of period.events.entries()) {
    const unicode = i === period.events.length - 1 ? '└─' : '├─';
    const mark = charset === 'ascii' ? '+-' : unicode;
    const label = lines(event.label)[0]?.trimStart() ?? '';
    const row = rows[y] ?? '';
    const found = positions([row], mark).find(
      ({ x, col }) =>
        (aligned === undefined || aligned === col) &&
        row
          .slice(x + mark.length)
          .trimStart()
          .startsWith(label)
    );
    if (!found) return false;
    aligned = found.col;
    y += Math.max(1, event.label.lines.length);
  }
  return true;
}
