/**
 * The v12 side of gantt parity (spec #293, T2): mermaid\@12's gantt DB, driven through the oracle
 * (`oracle-env.ts` runs `getTasks()` after the parse and records the calls the DB cannot give
 * back). Raw fields only: what each task was written as, not when it is scheduled (T3 compares
 * the scheduled fields).
 *
 * - a task's start is `null` when it starts at the previous task's end (one field);
 * - its section is the index of the `addSection` call before its `addTask` (v12 kept only the
 *   name, and two sections can share one), `null` before the first;
 * - `weekday` is the last `setWeekday` call's day, `null` when none (v12 reports `sunday`);
 * - clicks are the grammar's `setClickEvent`/`setLink` calls in order, one entry per id;
 * - texts with v12's `encodeEntities` placeholders decoded, as v13 reads them.
 */
import { v12DecodeEntities } from '../v12-entities.ts';
import { ganttOracleCalls, ganttOracleTasks } from './oracle-env.ts';

/** `diagram.type` values mermaid\@12 reports for gantt sources. */
export const GANTT_V12_TYPES = ['gantt'];

export interface GanttTaskSnapshot {
  id: string;
  text: string;
  section: number | null;
  tags: { active: boolean; done: boolean; crit: boolean; milestone: boolean; vert: boolean };
  start: string | null;
  end: string;
  prevId: string | null;
  order: number;
}

/** The plain-data form both sides of gantt parity normalise to. */
export interface GanttSnapshot {
  title: string;
  accTitle: string;
  accDescr: string;
  dateFormat: string;
  axisFormat: string;
  tickInterval: string | null;
  todayMarker: string;
  includes: string[];
  excludes: string[];
  inclusiveEndDates: boolean;
  topAxis: boolean;
  weekday: string | null;
  weekend: string;
  sections: string[];
  tasks: GanttTaskSnapshot[];
  /** `['setClickEvent', id, name, args | null]` and `['setLink', id, url]`, in call order. */
  clicks: unknown[][];
}

interface RawTaskV12 {
  id: string;
  task: string;
  section: string;
  active?: boolean;
  done?: boolean;
  crit?: boolean;
  milestone?: boolean;
  vert?: boolean;
  order: number;
  prevTaskId?: string;
  raw: { startTime: { type: string; startData?: string }; endTime: { data: string } };
}

interface GanttDbV12 {
  getDiagramTitle(): string;
  getAccTitle(): string;
  getAccDescription(): string;
  getDateFormat(): string;
  getAxisFormat(): string;
  getTickInterval(): string | undefined;
  getTodayMarker(): string;
  getIncludes(): string[];
  getExcludes(): string[];
  endDatesAreInclusive(): boolean;
  topAxisEnabled(): boolean;
  getSections(): string[];
}

const text = (v: unknown): unknown => (typeof v === 'string' ? v12DecodeEntities(v) : v);
const optText = (v: string | undefined): string | null =>
  v === undefined ? null : v12DecodeEntities(v);

interface CallAcc {
  weekend: string;
  weekday: string | null;
  clicks: unknown[][];
  sectionOf: (number | null)[];
  section: number;
}

function pushClicks(clicks: unknown[][], method: string, args: readonly unknown[]): void {
  const [ids, ...rest] = args;
  for (const id of String(ids).split(',')) clicks.push([method, text(id), ...rest.map(text)]);
}

function recordStructureCall(acc: CallAcc, method: string, args: readonly unknown[]): void {
  if (method === 'addSection') acc.section++;
  else if (method === 'addTask') acc.sectionOf.push(acc.section < 0 ? null : acc.section);
  else pushClicks(acc.clicks, method, args);
}

function recordCall(acc: CallAcc, method: string, args: readonly unknown[]): void {
  if (method === 'setWeekend') {
    acc.weekend = String(args[0]);
    return;
  }
  if (method === 'setWeekday') {
    acc.weekday = String(args[0]);
    return;
  }
  recordStructureCall(acc, method, args);
}

function readOracleCalls(): CallAcc {
  const acc: CallAcc = {
    weekend: 'saturday',
    weekday: null,
    clicks: [],
    sectionOf: [],
    section: -1,
  };
  for (const [method, args] of ganttOracleCalls()) recordCall(acc, method, args);
  return acc;
}

function taskSnapshot(t: RawTaskV12, section: number | null): GanttTaskSnapshot {
  return {
    id: v12DecodeEntities(t.id),
    text: v12DecodeEntities(t.task),
    section,
    tags: {
      active: !!t.active,
      done: !!t.done,
      crit: !!t.crit,
      milestone: !!t.milestone,
      vert: !!t.vert,
    },
    start:
      t.raw.startTime.type === 'prevTaskEnd'
        ? null
        : v12DecodeEntities(t.raw.startTime.startData ?? ''),
    end: v12DecodeEntities(t.raw.endTime.data),
    prevId: optText(t.prevTaskId),
    order: t.order,
  };
}

export function ganttV12Snapshot(dbValue: unknown): GanttSnapshot {
  const db = dbValue as GanttDbV12;
  const { weekend, weekday, clicks, sectionOf } = readOracleCalls();
  return {
    title: v12DecodeEntities(db.getDiagramTitle()),
    accTitle: v12DecodeEntities(db.getAccTitle()),
    accDescr: v12DecodeEntities(db.getAccDescription()),
    dateFormat: v12DecodeEntities(db.getDateFormat()),
    axisFormat: v12DecodeEntities(db.getAxisFormat()),
    tickInterval: optText(db.getTickInterval()),
    todayMarker: v12DecodeEntities(db.getTodayMarker()),
    includes: db.getIncludes().map(v12DecodeEntities),
    excludes: db.getExcludes().map(v12DecodeEntities),
    inclusiveEndDates: db.endDatesAreInclusive(),
    topAxis: db.topAxisEnabled(),
    weekday,
    weekend,
    sections: db.getSections().map(v12DecodeEntities),
    tasks: (ganttOracleTasks() as RawTaskV12[]).map((t, i) =>
      taskSnapshot(t, sectionOf[i] ?? null)
    ),
    clicks,
  };
}
