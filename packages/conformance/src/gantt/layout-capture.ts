/**
 * What the gantt schedule parity (`schedule-parity.spec.ts`) compares with v12, for the capture
 * (`layout-capture.ts`, D863, #1615): v12's scheduled tasks (`v12Schedule`, `v12-schedule.ts`)
 * for each source, at each of {@link GANTT_NOWS} in each of {@link GANTT_ZONES} (a generated
 * chart in its own zone only: its source depends on the zone).
 *
 * v12 schedules in local time, so the result depends on the clock and the zone. Each pair is a
 * setting of its own, `layout@now=<local wall time>;tz=<zone>` ({@link scheduleSetting}): the
 * command sets `TZ` for the run and reads the instant as that zone's wall time, as the spec does
 * in the zone vitest runs it in, so the capture is the same on every machine.
 */
import type { Setting } from '../capture/format.ts';
import type { LayoutCapture, LayoutV12 } from '../layout-capture.ts';
import type { CorpusItem } from '../types.ts';
import { ganttGateCorpus } from './corpus.ts';
import { scheduleFuzz } from './fuzz.ts';
import { v12Schedule, type V12Schedule, type V12Task } from './v12-schedule.ts';

/** v12's answer for a source at one instant in one zone. */
export type GanttV12 = V12Schedule;

/**
 * {@link GanttV12} as the capture holds it, each task a row
 * `[id, start, end, renderEnd, manualEnd, order, tags]` (`null` where a time is absent): the
 * corpus has thousands of schedules, at four settings each.
 */
type PackedTask = [string, number | null, number | null, number | null, boolean, number, string[]];
type PackedSchedule = { ok: true; tasks: PackedTask[] } | { ok: false; error: string };

function pack(schedule: V12Schedule): PackedSchedule {
  if (!schedule.ok) return { ok: false, error: schedule.error };
  return {
    ok: true,
    tasks: schedule.tasks.map((t) => [
      t.id,
      t.start ?? null,
      t.end ?? null,
      t.renderEnd ?? null,
      t.manualEnd,
      t.order,
      [...t.tags],
    ]),
  };
}

/** v12's schedule of `item` under `setting`, read back from `captured` (`layoutV12('gantt')`). */
export function ganttV12(captured: LayoutV12, item: CorpusItem, setting: Setting): GanttV12 {
  const packed = captured.getAt(item, setting) as PackedSchedule;
  if (!packed.ok) return packed;
  return {
    ok: true,
    tasks: packed.tasks.map(
      ([id, start, end, renderEnd, manualEnd, order, tags]): V12Task => ({
        id,
        ...(start !== null ? { start } : {}),
        ...(end !== null ? { end } : {}),
        ...(renderEnd !== null ? { renderEnd } : {}),
        manualEnd,
        order,
        tags,
      })
    ),
  };
}

/**
 * The instants, as local wall times: the oracle's (`GANTT_PARITY_NOW`, `oracle-env.ts`) and one
 * inside many corpus charts' domains (today lines, today fallbacks).
 */
export const GANTT_NOWS = ['2026-11-05T12:00', '2019-02-03T08:15'] as const;

/** The zones the gantt specs run in (root `vitest.config.ts`). */
export const GANTT_ZONES = ['UTC', 'America/Los_Angeles'] as const;

/** The instant of local wall time `wall` (`YYYY-MM-DDTHH:mm`) in this process's zone. */
export function localInstant(wall: string): number {
  const [y, m, d, h, min] = wall.split(/[-T:]/).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  return new Date(y, m - 1, d, h, min).getTime();
}

/** This process's zone, as vitest set it. */
const zone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The setting of `wall` in `tz` (this process's zone when left out). */
export const scheduleSetting = (wall: string, tz: string = zone()): Setting => ({ now: wall, tz });

/**
 * The generated charts of zone `tz`, ids `schedule fuzz <n> (<tz>)`: a chart in the `x` or `X`
 * date format writes its dates as instants of local midnight, so its source depends on the zone.
 */
const zonedFuzz = (tz: string): CorpusItem[] =>
  inZone(tz, () => scheduleFuzz(1500)).map(({ id, source }) => ({ id: `${id} (${tz})`, source }));

/** The sources the schedule parity compares in this zone: the gate corpus and generated charts. */
export const ganttScheduleCorpus = async (): Promise<CorpusItem[]> => [
  ...(await ganttGateCorpus()),
  ...zonedFuzz(zone()),
];

/**
 * The schedule helper's own checks (`v12-schedule.spec.ts`). The declaring chart sorts before
 * the one that refers to its id, so v12's stale `taskDb` holds the id when the second is captured.
 */
const ISO = 'gantt\ndateFormat YYYY-MM-DD\n';
export const SCHEDULE_CHECKS = {
  localTime: {
    id: 'v12-schedule/local-time',
    source: `${ISO}a :a, 2014-01-01, 2d\nb :after a, 1d`,
  },
  declares: { id: 'v12-schedule/stale-1-declares', source: `${ISO}y :yy, 2015-01-01, 2d` },
  undeclared: { id: 'v12-schedule/stale-2-refers', source: `${ISO}b :b, after yy, 1d` },
  noStart: { id: 'v12-schedule/fails-no-start', source: `${ISO}a :1d` },
  invalidDate: { id: 'v12-schedule/fails-invalid-date', source: `${ISO}a :a, nope, 1d` },
  noDuration: { id: 'v12-schedule/fails-tag-only', source: `${ISO}a :done` },
} satisfies Record<string, CorpusItem>;

const settingsIn = (tz: string): Setting[] => GANTT_NOWS.map((wall) => scheduleSetting(wall, tz));
const SETTINGS: readonly Setting[] = GANTT_ZONES.flatMap(settingsIn);

/** Runs `fn` with `TZ` set to `tz` (Node reads the zone again when `TZ` is assigned). */
function inZone<T>(tz: string, fn: () => T): T {
  const before = process.env.TZ;
  process.env.TZ = tz;
  try {
    if (zone() !== tz) throw new Error(`gantt: TZ=${tz} did not take, the zone is ${zone()}`);
    return fn();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

/** {@link inZone} for an async `fn`: the zone is kept until it settles. */
async function inZoneAsync<T>(tz: string, fn: () => Promise<T>): Promise<T> {
  const before = process.env.TZ;
  process.env.TZ = tz;
  try {
    if (zone() !== tz) throw new Error(`gantt: TZ=${tz} did not take, the zone is ${zone()}`);
    return await fn();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

export const layoutCapture = {
  runs: [
    { items: ganttGateCorpus, settings: SETTINGS },
    ...GANTT_ZONES.map((tz) => ({
      items: () => Promise.resolve(zonedFuzz(tz)),
      settings: settingsIn(tz),
    })),
    { items: () => Promise.resolve(Object.values(SCHEDULE_CHECKS)), settings: SETTINGS },
  ],
  v12(item, oracle, setting) {
    const { now, tz } = setting ?? {};
    if (now === undefined || tz === undefined)
      throw new Error('gantt: a schedule needs now and tz');
    return inZoneAsync(tz, async () =>
      pack(await v12Schedule(item.source, localInstant(now), oracle))
    );
  },
} satisfies LayoutCapture;
