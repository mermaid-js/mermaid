/**
 * The gantt schedule (spec #293 T3, D274): v12's `ganttDb.js` `getTasks()` as a pure function of
 * the raw tasks, the settings and `now` (D270). Forward references (`after` / `until` naming
 * tasks defined later) are resolved in dependency-driven waves until fixed point (O(V + E), no
 * fixed pass cap, #4424). `after` waits for every referenced task's end and takes the latest;
 * `until` waits for every referenced task's start and takes the earliest (last definition wins).
 * Unknown ids fall back to local midnight of `now`, excluded days push an end out one day each
 * (at most 10,000), and an end written as `YYYY-MM-DD` is never pushed, whatever the format.
 *
 * Where v12 threw (`Invalid date:`, a TypeError for a first task with no start or for more
 * than three fields, the 10,000-day guard) this throws a {@link ScheduleError} for the task.
 */
import {
  add,
  addDays,
  format,
  isOtherNumber,
  isValid,
  parseDuration,
  parseStrict,
  readEndDate,
  readRelativeDate,
  readStartDate,
  relativeUnit,
  type Unit,
  WEEKDAYS,
} from '../dates/index.ts';
import { lastById, RE_AFTER, RE_UNTIL } from '../ids.ts';
import { dayCost, Steps } from '../steps.ts';
import {
  ScheduleError,
  type Schedule,
  type ScheduledTask,
  type ScheduleInput,
  type ScheduleTask,
  type UnknownRef,
} from './types.ts';

/** v12 `fixTaskDates`: an end pushed past this many days fails. */
const MAX_PUSHED_DAYS = 10000;
const WEEKEND_START_DAY = { friday: 5, saturday: 6 } as const;
const MANUAL_END_FORMAT = 'YYYY-MM-DD';
const NAMES = WEEKDAYS.map((d) => d.toLowerCase());

/** One task's mutable state across passes, as v12's `rawTasks` entry. */
interface State {
  start?: number;
  end?: number;
  renderEnd?: number;
  manualEnd: boolean;
  processed: boolean;
}

export interface ScheduleOptions {
  /** The instant treated as now (ms since the epoch, D270). */
  readonly now: number;
  /**
   * The work counter (D542): a `maxLayoutWork` limit's, shared with the layout. Default: a
   * fresh one at core's default limit.
   */
  readonly steps?: Steps;
}

/** Schedules `input` against `now` as v12's `getTasks()` did. */
export function schedule(input: ScheduleInput, options: ScheduleOptions): Schedule {
  return new Scheduler(input, options.now, options.steps ?? new Steps()).run();
}

class Scheduler {
  private readonly tasks: readonly ScheduleTask[];
  private readonly state: State[];
  /** v12 `taskDb`: id → index of its last definition. */
  private readonly byId: ReadonlyMap<string, number>;
  private readonly nowDate: Date;
  private readonly today: number;
  private readonly format: string;
  /** The unit of `dateFormat relative <unit>` (#2850), or undefined for calendar dates. */
  private readonly relative: Unit | undefined;
  private readonly includes: ReadonlySet<string>;
  private readonly excludes: ReadonlySet<string>;
  private readonly hasExcludes: boolean;
  private readonly weekendStart: number;
  private readonly unknown = new Set<string>();
  /** `${kind} ${id}` → the reference; its milestone flag only ever turns on. */
  private readonly unknownRefs = new Map<
    string,
    { id: string; kind: UnknownRef['kind']; milestone: boolean }
  >();
  private readonly bad = new Set<string>();
  private readonly milestoneBad = new Set<string>();
  /** Task index → tasks waiting for its start (`until`) or end (`after` / previous task). */
  private readonly waitStart = new Map<number, number[]>();
  private readonly waitEnd = new Map<number, number[]>();
  /** Waiting task index → count of pending dependencies still unresolved. */
  private readonly remaining = new Map<number, number>();
  private nextWave: number[] = [];

  /** What each walked day costs (`steps.ts`). */
  private readonly cost: number;

  constructor(
    private readonly input: ScheduleInput,
    now: number,
    private readonly steps: Steps
  ) {
    this.cost = dayCost(input.dateFormat);
    this.tasks = input.tasks;
    this.byId = lastById(input.tasks);
    this.state = input.tasks.map(() => ({ manualEnd: false, processed: false }));

    this.nowDate = new Date(now);
    const midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    this.today = midnight.getTime();
    this.format = input.dateFormat.trim();
    this.relative = relativeUnit(this.format);
    this.includes = new Set(input.includes);
    this.excludes = new Set(input.excludes);
    // A relative timeline has no weekdays or calendar dates for excludes to name (#2850).
    this.hasExcludes = input.excludes.length > 0 && this.relative === undefined;
    this.weekendStart = WEEKEND_START_DAY[input.weekend];
  }

  run(): Schedule {
    // Pass 1 in source order (preserves first-seen errors and warnings).
    for (let i = 0; i < this.tasks.length; i++) this.compile(i);
    // Resolve forward-referencing tasks in dependency-driven waves until fixed point.
    while (this.nextWave.length > 0) {
      const wave = this.nextWave;
      this.nextWave = [];
      if (wave.length > 1) wave.sort((a, b) => a - b);
      for (const i of wave) this.compile(i);
    }
    let order = 0;
    const unresolved = new Set<string>();
    const tasks = this.tasks.map((task, index): ScheduledTask => {
      const s = this.state[index]!;
      if (!s.processed) unresolved.add(task.id);
      return {
        index,
        task,
        ...(s.start !== undefined ? { start: s.start } : {}),
        ...(s.end !== undefined ? { end: s.end } : {}),
        ...(s.renderEnd !== undefined ? { renderEnd: s.renderEnd } : {}),
        manualEnd: s.manualEnd,
        order: task.tags.includes('vert') ? -1 : order++,
      };
    });
    return {
      tasks,
      unknownIds: [...this.unknown],
      unknownRefs: [...this.unknownRefs.values()],
      badDurations: [...this.bad],
      milestoneBadDurations: [...this.milestoneBad],
      unresolvedIds: [...unresolved],
      steps: this.steps.taken,
    };
  }

  /** Registers `waiter` on each unique dependency in `deps` inside `table`. */
  private defer(waiter: number, deps: readonly number[], table: Map<number, number[]>): void {
    const seen = new Set<number>();
    for (const dep of deps) {
      if (seen.has(dep)) continue;
      seen.add(dep);
      const list = table.get(dep);
      if (list === undefined) table.set(dep, [waiter]);
      else list.push(waiter);
    }
    this.remaining.set(waiter, seen.size);
  }

  /** Notifies tasks waiting on `target` in `table`, queueing those with no pending deps left. */
  private wake(target: number, table: Map<number, number[]>): void {
    const waiters = table.get(target);
    if (waiters === undefined) return;
    table.delete(target);
    for (const w of waiters) {
      const left = (this.remaining.get(w) ?? 0) - 1;
      if (left <= 0) {
        this.remaining.delete(w);
        this.nextWave.push(w);
      } else {
        this.remaining.set(w, left);
      }
    }
  }

  /** v12 `compileTask`: resolves `start` and `end` once their dependencies are ready. */
  private compile(i: number): void {
    const task = this.tasks[i]!;
    const s = this.state[i]!;
    if (s.processed) return;
    if (task.fields.length > 3) {
      throw new ScheduleError(
        'tooManyFields',
        i,
        `Task "${task.text.trim()}" has too many fields: a task takes tags, then an id, a start, and an end or a duration.`
      );
    }
    if (s.start === undefined) {
      const start = this.resolveStart(i, task);
      if (start === undefined) return;
      s.start = start;
      this.wake(i, this.waitStart);
    }
    const end = this.endDate(i, s.start, task.end);
    if (end === undefined) return;
    s.end = end;
    s.processed = true;
    s.manualEnd = parseStrict(task.end, MANUAL_END_FORMAT, this.nowDate) !== undefined;
    if (this.hasExcludes && !s.manualEnd) this.pushEnd(i, s);
    this.wake(i, this.waitEnd);
  }

  private resolveStart(i: number, task: ScheduleTask): number | undefined {
    if (task.start !== undefined) return this.startDate(i, task.start);
    const prev = task.prevId === undefined ? undefined : this.byId.get(task.prevId);
    if (prev === undefined) {
      throw new ScheduleError(
        'noStart',
        i,
        `Task "${task.text.trim()}" has no start: the first task needs a start date or "after <id>".`
      );
    }
    const end = this.state[prev]!.end;
    if (end === undefined) this.defer(i, [prev], this.waitEnd);
    return end;
  }

  /** The tasks `list` names (space-separated), unknown ones noted. */
  private referenced(list: string, kind: UnknownRef['kind'], by: number): number[] {
    const out: number[] = [];
    for (const id of list.split(' ')) {
      if (id === '') continue;
      const at = this.byId.get(id);
      if (at === undefined) this.noteUnknown(id, kind, by);
      else out.push(at);
    }
    return out;
  }

  /** Notes an id no task has, with the statement and whether a milestone (task `by`) named it. */
  private noteUnknown(id: string, kind: UnknownRef['kind'], by: number): void {
    this.unknown.add(id);
    const key = `${kind} ${id}`;
    const milestone = this.tasks[by]!.tags.includes('milestone');
    const seen = this.unknownRefs.get(key);
    if (seen === undefined) this.unknownRefs.set(key, { id, kind, milestone });
    else if (milestone) seen.milestone = true;
  }

  /** Resolves an `after` (latest end) or `until` (earliest start) reference list (#4424). */
  private resolveRefDate(
    i: number,
    list: string,
    spec: {
      readonly kind: UnknownRef['kind'];
      readonly field: 'start' | 'end';
      readonly choose: (a: number, b: number) => number;
      readonly table: Map<number, number[]>;
    }
  ): number | undefined {
    const refs = this.referenced(list, spec.kind, i);
    if (refs.length === 0) return this.today;
    let best: number | undefined;
    const pending: number[] = [];
    for (const at of refs) {
      const value = this.state[at]![spec.field];
      if (value === undefined) pending.push(at);
      else best = best === undefined ? value : spec.choose(best, value);
    }
    if (pending.length > 0) {
      this.defer(i, pending, spec.table);
      return undefined;
    }
    return best;
  }

  /** v12 `getStartDate`: waits for every referenced `after` task to have an end date (#4424). */
  private startDate(i: number, raw: string): number | undefined {
    const str = raw.trim();
    const after = RE_AFTER.exec(str);
    if (after !== null) {
      return this.resolveRefDate(i, after[1]!, {
        kind: 'after',
        field: 'end',
        choose: Math.max,
        table: this.waitEnd,
      });
    }
    if (this.relative !== undefined && isOtherNumber(str)) {
      throw new ScheduleError(
        'invalidDate',
        i,
        `Invalid date:${str} (with "${this.format}", a date is a whole or decimal number of units, such as 3 or 1.5).`
      );
    }
    const date = this.relativeDate(i, str) ?? readStartDate(str, this.format, this.nowDate);
    if (date === undefined || !isValid(date)) {
      throw new ScheduleError(
        'invalidDate',
        i,
        `Invalid date:${str} (it is not a date in the "${this.format}" format, nor one JavaScript can read).`
      );
    }
    return date.getTime();
  }

  /** v12 `getEndDate`: waits for every referenced `until` task to have a start date (#4424). */
  private endDate(i: number, start: number, raw: string): number | undefined {
    const str = raw.trim();
    const until = RE_UNTIL.exec(str);
    if (until !== null) {
      return this.resolveRefDate(i, until[1]!, {
        kind: 'until',
        field: 'start',
        choose: Math.min,
        table: this.waitStart,
      });
    }
    const inclusive = this.input.inclusiveEndDates;
    // An inclusive relative end adds one to the offset, so `1.5` months ends at `2.5`.
    const relative = this.relativeDate(i, str, inclusive ? 1 : 0);
    if (relative !== undefined) return relative.getTime();
    const date = readEndDate(str, this.format, this.nowDate);
    if (date !== undefined) {
      return (inclusive ? add(date, 1, this.relative ?? 'd') : date).getTime();
    }
    const [value, unit] = parseDuration(str);
    if (Number.isNaN(value)) {
      this.noteBadDuration(i, str);
      return start;
    }
    const end = add(new Date(start), value, unit);
    return isValid(end) ? end.getTime() : start;
  }

  /**
   * A start or end written as a relative number (`dateFormat relative <unit>`, #2850), or
   * undefined when the chart does not use relative dates or `str` is no number. A number too
   * far out to draw is v12's `Invalid date:` error, as for any other date. `shift` is added to
   * the number first (one for an inclusive end).
   */
  private relativeDate(i: number, str: string, shift = 0): Date | undefined {
    if (this.relative === undefined) return undefined;
    const date = readRelativeDate(str, this.relative, shift);
    if (date === null) {
      throw new ScheduleError(
        'invalidDate',
        i,
        `Invalid date:${str} (it is too far from the start for "${this.format}").`
      );
    }
    return date;
  }

  /** Notes an end field that is no date or duration, and whether a milestone (task `i`) wrote it. */
  private noteBadDuration(i: number, text: string): void {
    this.bad.add(text);
    if (this.tasks[i]!.tags.includes('milestone')) this.milestoneBad.add(text);
  }

  /** v12 `checkTaskDates` and `fixTaskDates`: each excluded day pushes the end one day. */
  private pushEnd(i: number, s: State): void {
    let day = addDays(new Date(s.start!), 1);
    let end = new Date(s.end!);
    const limit = addDays(end, MAX_PUSHED_DAYS).getTime();
    let invalid = false;
    let renderEnd: number | undefined;
    while (day.getTime() <= end.getTime()) {
      this.steps.take(this.cost);
      if (!invalid) renderEnd = end.getTime();
      invalid = this.excluded(day);
      if (invalid) {
        end = addDays(end, 1);
        if (end.getTime() > limit) {
          throw new ScheduleError(
            'excluded',
            i,
            `Failed to find a valid date that was not excluded by \`excludes\` after 10,000 iterations (task "${this.tasks[i]!.text.trim()}").`
          );
        }
      }
      day = addDays(day, 1);
    }
    s.end = end.getTime();
    // v12 leaves `renderEndTime` null when the loop never ran.
    if (renderEnd === undefined) delete s.renderEnd;
    else s.renderEnd = renderEnd;
  }

  /** v12 `isInvalidDate`. */
  excluded(date: Date): boolean {
    return isExcluded(date, this.format, this.includes, this.excludes, this.weekendStart);
  }
}

/**
 * v12 `isInvalidDate`: a day an include names is never excluded; otherwise `weekends`, a
 * weekday name, or the day as `YYYY-MM-DD` or in `dateFormat` excludes it.
 */
export function isExcluded(
  date: Date,
  dateFormat: string,
  includes: ReadonlySet<string>,
  excludes: ReadonlySet<string>,
  weekendStart: number
): boolean {
  const formatted = format(date, dateFormat.trim());
  const dateOnly = format(date, MANUAL_END_FORMAT)!;
  if ((formatted !== undefined && includes.has(formatted)) || includes.has(dateOnly)) return false;
  const iso = date.getDay() || 7;
  if (excludes.has('weekends') && (iso === weekendStart || iso === weekendStart + 1)) return true;
  if (excludes.has(NAMES[date.getDay()]!)) return true;
  return (formatted !== undefined && excludes.has(formatted)) || excludes.has(dateOnly);
}

export { WEEKEND_START_DAY };
