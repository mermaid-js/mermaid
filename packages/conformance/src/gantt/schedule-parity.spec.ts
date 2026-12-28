import { describe, expect, it } from 'vitest';
import { preprocess } from '@mermaid-js/core/preprocess';
import { parseGantt, schedule, ScheduleError } from '@mermaid-js/diagram-gantt/testing';
import type { GanttModel, GanttTask, ScheduleErrorKind } from '@mermaid-js/diagram-gantt/testing';
import { layoutV12 } from '../layout-capture.ts';
import {
  ganttScheduleCorpus,
  ganttV12,
  GANTT_NOWS,
  localInstant,
  scheduleSetting,
  type GanttV12,
} from './layout-capture.ts';
import type { V12Task } from './v12-schedule.ts';

/**
 * Schedule parity (spec #293 T3, D270, D271): the tasks `schedule()` gives a parser-produced
 * model equal v12's `getTasks()` at the same instant (two, {@link GANTT_NOWS}: the oracle's and
 * one in many charts' domains), field by field
 * (id, start, end, renderEnd, manualEnd, order, tags; texts and sections are the parser
 * parity's, where v12's entity placeholders are normalised), and a source v12 rejects
 * (at parse or at `getTasks()`) is one v13 rejects the same way: at parse, or at `schedule()`
 * with the same error kind at the same task (D274's position). It runs in
 * both gantt zones (UTC, America/Los_Angeles: root `vitest.config.ts`). v12's tasks are read from
 * the capture, per instant and zone (`layout-capture.ts`, D863, #1615).
 *
 * Corpus: the lexer gate's (e2e files, harvested v12 spec strings, parser cases and
 * line-separator cases, each also commented and CR-cut) and generated charts.
 * A reference to an id the text never declares compares with the today fallback, not with
 * v12's stale `taskDb` (`v12-schedule.ts` flushes it).
 *
 * Listed: `topAxis` (D273), which v12's grammar rejects and v13 draws; and `#4424`'s multi-id
 * forward-reference fixture, whose `node2`/`id2` dates are adjusted to the fixed values while all
 * other tasks and fields are still compared against v12. An end written as a date is not pushed
 * (#2147): v12 only kept one written as `YYYY-MM-DD`, so the dates of the three fixtures it pushed
 * are adjusted too, and `manualEnd` is expected for every end v12 read as a date.
 */
/** What is compared of a task. */
type Times = V12Task;
/** Why a side rejected a source: the parse, or the schedule error's kind at a task (D274). */
interface Failure {
  readonly kind: 'parse' | ScheduleErrorKind;
  readonly index?: number;
  readonly error: string;
}
type V13Schedule =
  | { ok: true; tasks: Times[]; model: GanttModel }
  | ({ ok: false; model?: GanttModel } & Failure);

const TAGS = ['active', 'done', 'crit', 'milestone', 'vert'] as const;

function v13Schedule(source: string, now: number): V13Schedule {
  const pre = preprocess(source);
  const { model, diagnostics } = parseGantt(source, { preprocessed: pre });
  const error = [...pre.diagnostics, ...diagnostics].find((d) => d.severity === 'error');
  if (error) return { ok: false, kind: 'parse', error: `${error.code}: ${error.message}` };
  let plan;
  try {
    plan = schedule(model, { now });
  } catch (e) {
    if (!(e instanceof ScheduleError)) throw e;
    return { ok: false, kind: e.kind, index: e.index, error: e.message, model };
  }
  const tasks = plan.tasks.map((s): Times => {
    const t = model.tasks[s.index]!;
    return {
      id: t.id,
      ...(s.start !== undefined ? { start: s.start } : {}),
      ...(s.end !== undefined ? { end: s.end } : {}),
      ...(s.renderEnd !== undefined ? { renderEnd: s.renderEnd } : {}),
      manualEnd: s.manualEnd,
      order: s.order,
      tags: TAGS.filter((tag) => t.tags.includes(tag)),
    };
  });
  return { ok: true, tasks, model };
}

/**
 * The kind of v12's rejection, from its message, and the task it threw at: v12 compiles tasks in
 * order and throws at the first that fails, so it is the first task of the model that fails that
 * way (an `Invalid date:` names the start it read). The exclude guard names no task.
 */
function v12Failure(error: string, model: GanttModel | undefined): Omit<Failure, 'error'> {
  const tasks = model?.tasks ?? [];
  const first = (test: (t: GanttTask) => boolean): number | undefined => {
    const i = tasks.findIndex(test);
    return i < 0 ? undefined : i;
  };
  const invalid = /^Invalid date:(.*)$/s.exec(error);
  if (invalid) {
    const index = first((t) => t.start?.trim() === invalid[1]);
    return { kind: 'invalidDate', ...(index !== undefined ? { index } : {}) };
  }
  if (error.includes("reading 'type'")) {
    const index = first((t) => t.fields.length > 3);
    return { kind: 'tooManyFields', ...(index !== undefined ? { index } : {}) };
  }
  if (error.includes("reading 'endTime'")) {
    const index = first(
      (t) => t.start === undefined && (t.prevId === undefined || t.prevId === '__proto__')
    );
    return { kind: 'noStart', ...(index !== undefined ? { index } : {}) };
  }
  if (error.startsWith('Failed to find a valid date')) return { kind: 'excluded' };
  return { kind: 'parse' };
}

const ISSUE_4424_FIXTURE =
  'e2e/nightly-check/should-wait-for-later-after-and-until-ids-issue-4424.mmd';

/** Why a disagreement is expected, or undefined. */
function listed(v12: GanttV12, v13: V13Schedule): string | undefined {
  // v12's grammar threw on `topAxis` before scheduling; v13 schedules (and may reject) it.
  if (!v12.ok && v12.error.includes('TopAxis') && v13.model?.topAxis) return 'topAxis (D273)';
  return undefined;
}

/** Fixtures with excluded days whose task `a1` ends at a date and a time (#2147). */
const ISSUE_2147_FIXTURES = [
  'e2e/nightly-check/should-render-a-gantt-diagram-excluding-friday-and-saturday-in-yyyy-mm-dd-hh-mm-ss-format.mmd',
  'e2e/pr-check/should-render-a-gantt-diagram-excluding-a-specific-date-in-yyyy-mm-dd-hh-mm-ss-format.mmd',
  'e2e/pr-check/should-render-a-gantt-diagram-excluding-saturday-and-sunday-in-yyyy-mm-dd-hh-mm-ss-format.mmd',
];

/**
 * Adjusts v12's captured tasks for `#2147`'s fixtures: `a1` ends where it says, at
 * `2025-07-08 10:30:30`, and the 20 hours of `task1` follow it.
 */
function keepWrittenEnd(id: string, v12: readonly Times[]): readonly Times[] {
  if (!ISSUE_2147_FIXTURES.some((fixture) => id.startsWith(fixture))) return v12;
  const end = new Date(2025, 6, 8, 10, 30, 30).getTime();
  return v12.map(({ renderEnd, ...t }) => {
    if (t.id === 'a1') return { ...t, end };
    if (t.id === 'task1') return { ...t, start: end, end: end + 20 * 3_600_000 };
    return { ...t, ...(renderEnd !== undefined ? { renderEnd } : {}) };
  });
}

/**
 * Adjusts v12's captured tasks for `#4424`'s regression fixture, where v12 ignored the later-defined
 * `after`/`until` ids (`node3`, `id3`). Every variant and every other task/field is still compared.
 */
function resolveLaterIds(id: string, v12: readonly Times[]): readonly Times[] {
  if (!id.startsWith(ISSUE_4424_FIXTURE)) return v12;
  const byId = new Map(v12.map((t) => [t.id, t]));
  const node3 = byId.get('node3');
  const id3 = byId.get('id3');
  if (node3?.end === undefined || id3?.start === undefined) return v12;
  const node2Start = node3.end;
  const id2End = id3.start;
  return v12.map((t) => {
    if (t.id === 'node2' && t.start !== undefined && t.end !== undefined) {
      return { ...t, start: node2Start, end: node2Start + (t.end - t.start) };
    }
    if (t.id === 'id2') return { ...t, end: id2End };
    return t;
  });
}

/** An end field that is a duration or an `until`, not a date. */
const NOT_A_DATE = /^(?:until\s|\d+(?:\.\d+)?(?:ms|[Mdhmswy])$)/;

/**
 * Whether v12 read an end field as a date. Where it could read neither a date nor a duration, it
 * ended the task at its start.
 */
function endsOnDate(field: string, t: Times): boolean {
  return !NOT_A_DATE.test(field) && t.end !== t.start;
}

/** v12's tasks as v13 schedules them: the listed fixes applied, everything else as captured. */
function expectedTasks(id: string, v12: readonly Times[], model: GanttModel): readonly Times[] {
  return keepWrittenEnd(id, resolveLaterIds(id, v12)).map((t, i) => ({
    ...t,
    manualEnd: t.manualEnd || endsOnDate(model.tasks[i]!.end, t),
  }));
}

describe('schedule parity with v12 getTasks()', () => {
  it('schedules every source as v12 did, at two instants, in this zone', async () => {
    const items = await ganttScheduleCorpus();
    const captured = layoutV12('gantt');
    const diffs: string[] = [];
    let compared = 0;
    let scheduled = 0;
    let failedAtTask = 0;
    for (const wall of GANTT_NOWS)
      for (const item of items) {
        const now = localInstant(wall);
        const v12 = ganttV12(captured, item, scheduleSetting(wall));
        if (!v12.ok && v12.error.startsWith('not gantt')) continue;
        const v13 = v13Schedule(item.source, now);
        if (listed(v12, v13)) continue;
        compared++;
        const at = `${item.id} @${new Date(now).toISOString()}`;
        if (v12.ok !== v13.ok) {
          diffs.push(`${at}: v12 ${v12.ok ? 'ok' : v12.error}, v13 ${v13.ok ? 'ok' : v13.error}`);
          continue;
        }
        if (!v12.ok && !v13.ok) {
          const want = v12Failure(v12.error, v13.model);
          const got = { kind: v13.kind, ...(want.index !== undefined ? { index: v13.index } : {}) };
          if (want.index !== undefined) failedAtTask++;
          if (JSON.stringify(want) !== JSON.stringify(got))
            diffs.push(
              `${at}: v12 ${JSON.stringify(want)} (${v12.error}), v13 ${JSON.stringify(got)}`
            );
          continue;
        }
        if (!v12.ok || !v13.ok) continue;
        scheduled++;
        const want = JSON.stringify(expectedTasks(item.id, v12.tasks, v13.model));
        const got = JSON.stringify(v13.tasks);
        if (want !== got) diffs.push(`${at}:\n  v12 ${want}\n  v13 ${got}`);
      }
    process.stdout.write(
      `schedule parity: ${items.length} sources x ${GANTT_NOWS.length} instants, ${compared} compared, ` +
        `${scheduled} scheduled, ${failedAtTask} rejected at the same task\n`
    );
    expect(diffs.slice(0, 20)).toEqual([]);
    // Most sources schedule; the rest are rejected the same way.
    expect(scheduled).toBeGreaterThan(compared / 2);
    expect(failedAtTask).toBeGreaterThan(100);
  }, 600_000);
});
