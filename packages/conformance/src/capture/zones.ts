/**
 * The time-zone and clock guard of the capture command (D863, decision 4 of the #1044 review,
 * item 3 of the #1621 review): a result that depends on the time zone or the clock is captured
 * under a `tz` or `now` setting (`format.ts`, "Settings"), as gantt's schedules are, or the
 * command stops. It captures each type twice, once in each of {@link ZONE_CHECK}, the second
 * time with the clock moved on by {@link CLOCK_SHIFT}, and compares: a field that differs, other
 * than one captured under a `tz` or `now` setting, is named, and the type's file is not written.
 */
import type { CaptureLine } from './format.ts';

/**
 * The zones a type is captured in, on two sides of UTC, whose wall clocks differ from UTC's and
 * from each other's: what the machine's own zone could change shows as a difference. Each name
 * is the one ICU reports back, which `inZone` checks.
 */
export const ZONE_CHECK = ['America/Los_Angeles', 'Asia/Tokyo'] as const;

/**
 * How far the second run's clock is moved on: days, hours and minutes, so that a result that
 * reads the date, the hour or the minute changes.
 */
export const CLOCK_SHIFT = ((3 * 24 + 5) * 60 + 7) * 60_000;

/** A field captured under a setting that names the zone or the clock, which may differ. */
const UNDER_SETTING = /^[a-z]+@(?:.*;)?(?:tz|now)=/;

/**
 * Runs `run` with the clock moved on by `shift` ms: `new Date()` and `Date.now()` read it, as
 * v12's code and dayjs do. A pinned clock (`atFixedTime`, gantt's oracle) still pins it.
 */
async function withClockShifted<T>(shift: number, run: () => Promise<T>): Promise<T> {
  const Real = globalThis.Date;
  class Shifted extends Real {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(Real.now() + shift);
      else super(...(args as [string]));
    }
    static override now(): number {
      return Real.now() + shift;
    }
  }
  globalThis.Date = Shifted as DateConstructor;
  try {
    return await run();
  } finally {
    globalThis.Date = Real;
  }
}

/** Runs `run` with `TZ` set to `tz` (Node reads the zone again when `TZ` is assigned). */
export async function inZone<T>(tz: string, run: () => Promise<T>): Promise<T> {
  const before = process.env.TZ;
  process.env.TZ = tz;
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone !== tz) throw new Error(`TZ=${tz} did not take, the zone is ${zone}`);
    return await run();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

/** A value as the guard's message shows it: its JSON, cut at 60 characters. */
function shown(value: unknown): string {
  const json = value === undefined ? 'undefined' : JSON.stringify(value);
  return json.length > 60 ? `${json.slice(0, 59)}…` : json;
}

/** Each field of the two captures that differs, as `<id>: <field> (<zone>: <value>, …)`. */
function differences(
  [zoneA, zoneB]: readonly [string, string],
  a: readonly CaptureLine[],
  b: readonly CaptureLine[]
): string[] {
  const out: string[] = [];
  const inB = new Map(b.map((line) => [line.id, line]));
  const inA = new Set(a.map((line) => line.id));
  for (const lineA of a) {
    const lineB = inB.get(lineA.id);
    if (!lineB) {
      out.push(`${lineA.id}: the line (${zoneA}: present, ${zoneB}: absent)`);
      continue;
    }
    const fieldsA = lineA as Record<string, unknown>;
    const fieldsB = lineB as Record<string, unknown>;
    for (const field of new Set([...Object.keys(fieldsA), ...Object.keys(fieldsB)])) {
      if (UNDER_SETTING.test(field)) continue;
      const [valueA, valueB] = [fieldsA[field], fieldsB[field]];
      if (JSON.stringify(valueA) !== JSON.stringify(valueB))
        out.push(`${lineA.id}: ${field} (${zoneA}: ${shown(valueA)}, ${zoneB}: ${shown(valueB)})`);
    }
  }
  for (const lineB of b)
    if (!inA.has(lineB.id)) out.push(`${lineB.id}: the line (${zoneA}: absent, ${zoneB}: present)`);
  return out;
}

/**
 * `capture` run once in each of `zones`, the second time with the clock moved on by
 * {@link CLOCK_SHIFT}: the lines of the first run, and `dependent`, each line and field whose
 * result changed and is not captured under a `tz` or `now` setting. `capture` must compute
 * every result again: a cache kept from the first run would hide a difference.
 */
export async function captureInZones(
  zones: readonly [string, string],
  capture: () => Promise<CaptureLine[]>
): Promise<{ lines: CaptureLine[]; dependent: string[] }> {
  const lines = await inZone(zones[0], capture);
  const again = await inZone(zones[1], () => withClockShifted(CLOCK_SHIFT, capture));
  return { lines, dependent: differences(zones, lines, again) };
}
