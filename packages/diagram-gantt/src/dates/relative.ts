/**
 * Relative dates (#2850). With `dateFormat relative <unit>`, a task date is a plain number of
 * units counted from the start of the project, e.g. `3` is three months in with
 * `dateFormat relative month`. The numbers are mapped onto real dates counted from a fixed local
 * date, so durations, `after`, `until`, excludes and the time scale keep working unchanged, and
 * mapped back to numbers for the axis labels (`%R` in `axisFormat`).
 */
import { add, isValid, type Unit } from './dates.ts';

const RE_RELATIVE_FORMAT =
  /^relative(?:\s+(millisecond|second|minute|hour|day|week|month|year)s?)?$/i;
const RE_RELATIVE_NUMBER = /^\d+(?:\.\d+)?$/;
const RE_LABEL = /%%|%R/g;
const YEAR_LIMIT = 10000;

/** The unit names of `dateFormat relative <unit>` and `tickInterval`, as `add` units. */
export const UNIT_OF_NAME: Readonly<Record<string, Unit>> = {
  millisecond: 'ms',
  second: 's',
  minute: 'm',
  hour: 'h',
  day: 'd',
  week: 'w',
  month: 'M',
  year: 'y',
};

/** The date relative numbers count from: fixed, so the result never depends on the clock. */
function relativeStart(): Date {
  return new Date(2006, 0, 1);
}

/** The unit of a relative `dateFormat` (`day` when none is given), or undefined when it is not one. */
export function relativeUnit(dateFormat: string): Unit | undefined {
  const match = RE_RELATIVE_FORMAT.exec(dateFormat.trim());
  if (match === null) return undefined;
  return UNIT_OF_NAME[match[1]?.toLowerCase() ?? 'day'];
}

/**
 * The date `offset` units after the start. `add` rounds fractional days and weeks and drops
 * fractional months and years, so the whole part is added in `unit` and the fraction is that share
 * of the next unit: `1.5` months is halfway through the second month.
 */
export function relativeDate(offset: number, unit: Unit): Date {
  const whole = Math.floor(offset);
  const fraction = offset - whole;
  const base = add(relativeStart(), whole, unit);
  if (fraction === 0) return base;
  const next = add(relativeStart(), whole + 1, unit).getTime();
  return new Date(base.getTime() + fraction * (next - base.getTime()));
}

/** The inverse of `relativeDate`: the number of units from the start to `time`, to 3 decimals. */
export function relativeOffset(time: number, unit: Unit): number {
  const start = relativeStart();
  const span = add(start, 1, unit).getTime() - start.getTime();
  let whole = Math.floor((time - start.getTime()) / span);
  while (add(start, whole + 1, unit).getTime() <= time) whole++;
  while (add(start, whole, unit).getTime() > time) whole--;
  const base = add(start, whole, unit).getTime();
  const next = add(start, whole + 1, unit).getTime();
  return Math.round((whole + (time - base) / (next - base)) * 1000) / 1000;
}

/**
 * A task date written as a relative number: its date, `null` when the text is a number too far
 * out to draw (v12's year limit for dates), or undefined when it is not a relative number.
 */
export function readRelativeDate(input: string, unit: Unit): Date | null | undefined {
  const str = input.trim();
  if (!RE_RELATIVE_NUMBER.test(str)) return undefined;
  const date = relativeDate(Number(str), unit);
  const year = date.getFullYear();
  return isValid(date) && year >= -YEAR_LIMIT && year <= YEAR_LIMIT ? date : null;
}

/** `axisFormat` with `%R` replaced by the number of units since the start; `%%` is kept for d3. */
export function relativeFormat(format: string, time: number, unit: Unit): string {
  return format.replace(RE_LABEL, (m) => (m === '%%' ? m : String(relativeOffset(time, unit))));
}

function tickSpec(start: number, stop: number, count: number): [number, number, number] {
  const step = (stop - start) / Math.max(0, count);
  const power = Math.floor(Math.log10(step));
  const error = step / Math.pow(10, power);
  let factor = 1;
  if (error >= Math.sqrt(50)) factor = 10;
  else if (error >= Math.sqrt(10)) factor = 5;
  else if (error >= Math.SQRT2) factor = 2;
  if (power < 0) {
    const inc = Math.pow(10, -power) / factor;
    const i1 = Math.round(start * inc);
    const i2 = Math.round(stop * inc);
    return [i1 / inc < start ? i1 + 1 : i1, i2 / inc > stop ? i2 - 1 : i2, -inc];
  }
  const inc = Math.pow(10, power) * factor;
  const i1 = Math.round(start / inc);
  const i2 = Math.round(stop / inc);
  return [i1 * inc < start ? i1 + 1 : i1, i2 * inc > stop ? i2 - 1 : i2, inc];
}

/** About `count` round numbers from `start` to `stop` (`start ≤ stop`), as d3's linear scale picks. */
export function numberTicks(start: number, stop: number, count: number): number[] {
  if (start === stop) return [start];
  const [i1, i2, inc] = tickSpec(start, stop, count);
  const out: number[] = [];
  for (let i = i1; i <= i2; i++) out.push(inc < 0 ? i / -inc : i * inc);
  return out;
}

/**
 * Tick times on round relative numbers between `start` and `stop`: whole numbers when there are
 * at least two of them, else d3's fractional ones (a chart shorter than about two units).
 */
export function relativeAutoTicks(
  start: number,
  stop: number,
  unit: Unit,
  count: number
): number[] {
  const [lo, hi] = start <= stop ? [start, stop] : [stop, start];
  const offsets = numberTicks(relativeOffset(lo, unit), relativeOffset(hi, unit), count);
  const whole = offsets.filter((offset) => Number.isInteger(offset));
  const times = (whole.length >= 2 ? whole : offsets).map((o) => relativeDate(o, unit).getTime());
  return start <= stop ? times : times.reverse();
}

/**
 * Tick times every `every` units counted from the start (not from calendar boundaries), or
 * undefined when that would be more than `limit` ticks.
 */
export function relativeIntervalTicks(
  start: number,
  stop: number,
  every: number,
  unit: Unit,
  limit: number
): number[] | undefined {
  if (start > stop) return undefined;
  const first = Math.ceil(relativeOffset(start, unit) / every);
  const last = Math.floor(relativeOffset(stop, unit) / every);
  if (last - first >= limit) return undefined;
  const out: number[] = [];
  for (let i = first; i <= last; i++) out.push(relativeDate(i * every, unit).getTime());
  return out;
}
