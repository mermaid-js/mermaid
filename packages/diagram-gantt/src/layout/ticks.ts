/**
 * The time axis ticks (v12 `makeGrid`): `tickInterval` with d3's `every` rule, else d3's
 * automatic ticks, both from D1's `axis.ts`; `axisFormat` labels.
 */
import {
  autoTicks,
  intervalTicks,
  relativeAutoTicks,
  relativeFormat,
  relativeIntervalTicks,
  timeFormat,
  UNIT_OF_NAME,
  type Unit,
} from '../dates/index.ts';
import type { Env } from './env.ts';

/** `tickInterval` as v12's `makeGrid` reads it (no `year`). */
const RE_TICK_INTERVAL = /^([1-9]\d*)(millisecond|second|minute|hour|day|week|month)$/;

/** v12 `MAX_TICK_COUNT` was passed: the ticks fell back to d3's automatic ones. */
export const GANTT_TICK_INTERVAL_IGNORED = 'GANTT_TICK_INTERVAL_IGNORED';

export interface TickSet {
  readonly times: readonly number[];
  /** Set when `tickInterval` asked for more than v12's limit. */
  readonly tooMany?: { readonly interval: string; readonly estimate: number };
}

/**
 * The tick times for the domain. `interval` is the statement's value, else `gantt.tickInterval`;
 * `weekday` the statement's, else `gantt.weekday`, else Sunday (D279).
 */
export function ticksOf(
  env: Env,
  start: number,
  end: number,
  interval: string | undefined,
  weekday: string
): TickSet {
  const auto = (): number[] => {
    // d3 gives a one-instant domain a 1 ms step, so its one tick is the instant (v12 draws it),
    // and a reversed domain (a start after every end) its ticks in reverse.
    if (start > end) return autoTicks(end, start, env.m.tickCount).reverse();
    return autoTicks(start, end, env.m.tickCount);
  };
  const match = interval === undefined ? null : RE_TICK_INTERVAL.exec(interval);
  if (!match) return { times: auto() };
  const every = Number(match[1]);
  const unit = match[2]!;
  // v12 `getEstimatedTickCount`: Infinity for a reversed domain.
  const estimate =
    start > end ? Infinity : Math.ceil((end - start) / (env.m.tickUnitMs[unit]! * every));
  if (estimate <= env.m.maxTicks) {
    const times = intervalTicks(`${every}${unit}`, weekday, start, end, env.m.maxTicks);
    if (times) return { times };
  }
  return { times: auto(), tooMany: { interval: `${every}${unit}`, estimate } };
}

/**
 * The ticks for relative dates (`dateFormat relative <unit>`, #2850): with `tickInterval`, every
 * N units counted from the start; otherwise round numbers of the `dateFormat` unit.
 */
export function relativeTicksOf(
  env: Env,
  start: number,
  end: number,
  interval: string | undefined,
  unit: Unit
): TickSet {
  const auto = (): number[] => relativeAutoTicks(start, end, unit, env.m.tickCount);
  const match = interval === undefined ? null : RE_TICK_INTERVAL.exec(interval);
  if (!match) return { times: auto() };
  const every = Number(match[1]);
  // A `tickInterval` with too many digits overflows to Infinity: automatic ticks, as for none.
  if (!Number.isFinite(every)) return { times: auto() };
  const times = relativeIntervalTicks(start, end, every, UNIT_OF_NAME[match[2]!]!, env.m.maxTicks);
  if (times) return { times };
  const estimate =
    start > end ? Infinity : Math.ceil((end - start) / (env.m.tickUnitMs[match[2]!]! * every));
  return { times: auto(), tooMany: { interval: `${every}${match[2]!}`, estimate } };
}

/**
 * An `axisFormat` label; d3 formats in local time. With relative dates, `%R` is first replaced
 * by the number of `unit`s since the start.
 */
export const tickLabel = (format: string, time: number, unit?: Unit): string =>
  timeFormat(unit === undefined ? format : relativeFormat(format, time, unit), new Date(time));
