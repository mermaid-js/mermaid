/**
 * Relative dates (#2850). With `dateFormat relative <unit>`, a task date is a plain number of
 * units counted from the start of the project, e.g. `3` is three months in with
 * `dateFormat relative month`. The numbers are mapped onto real dates counted from a fixed local
 * date, so durations, `after`, `until` and the time scale keep working unchanged, and mapped back
 * to numbers for the axis labels (`%R` in `axisFormat`). A relative timeline has no weekdays or
 * calendar dates, so `excludes` and `includes` do not apply to it.
 */
import { tickStep } from './axis.ts';
import { add, isValid, type Unit } from './dates.ts';

const RE_RELATIVE_FORMAT =
  /^relative(?:\s+(millisecond|second|minute|hour|day|week|month|year)s?)?$/i;
const RE_RELATIVE_NUMBER = /^\d+(?:\.\d+)?$/;
/** Text JavaScript reads as a number: a sign, a bare `.5` or an exponent, as well as plain ones. */
const RE_NUMBER_LIKE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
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

/**
 * The whole units from `start` to `time`, give or take one: months and years from the calendar
 * fields, the rest from the length of the first unit (a day can be an hour off across DST).
 */
function wholeUnitsNear(start: Date, time: number, unit: Unit): number {
  if (unit === 'M' || unit === 'y') {
    const date = new Date(time);
    const months =
      (date.getFullYear() - start.getFullYear()) * 12 + date.getMonth() - start.getMonth();
    return unit === 'M' ? months : Math.floor(months / 12);
  }
  const span = add(start, 1, unit).getTime() - start.getTime();
  return Math.floor((time - start.getTime()) / span);
}

/** The inverse of `relativeDate`: the number of units from the start to `time`. */
function exactOffset(time: number, unit: Unit): number {
  const start = relativeStart();
  let whole = wholeUnitsNear(start, time, unit);
  while (add(start, whole + 1, unit).getTime() <= time) whole++;
  while (add(start, whole, unit).getTime() > time) whole--;
  const base = add(start, whole, unit).getTime();
  const next = add(start, whole + 1, unit).getTime();
  return whole + (time - base) / (next - base);
}

/** The number of units from the start to `time`, to 3 decimals: what a `%R` label shows. */
export function relativeOffset(time: number, unit: Unit): number {
  return Math.round(exactOffset(time, unit) * 1000) / 1000;
}

/**
 * A task date written as a relative number: its date, `null` when the text is a number too far
 * out to draw (v12's year limit for dates), or undefined when it is not a relative number.
 */
export function readRelativeDate(input: string, unit: Unit, shift = 0): Date | null | undefined {
  const str = input.trim();
  if (!RE_RELATIVE_NUMBER.test(str)) return undefined;
  const date = relativeDate(Number(str) + shift, unit);
  const year = date.getFullYear();
  return isValid(date) && year >= -YEAR_LIMIT && year <= YEAR_LIMIT ? date : null;
}

/**
 * Whether `input` is a number that is not a relative one (`+1`, `-0.5`, `.5`, `1e3`): JavaScript
 * would read some of them as calendar dates, so a relative chart rejects them instead.
 */
export function isOtherNumber(input: string): boolean {
  const str = input.trim();
  return RE_NUMBER_LIKE.test(str) && !RE_RELATIVE_NUMBER.test(str);
}

/** `axisFormat` with `%R` replaced by the number of units since the start; `%%` is kept for d3. */
export function relativeFormat(format: string, time: number, unit: Unit): string {
  return format.replace(RE_LABEL, (m) => (m === '%%' ? m : String(relativeOffset(time, unit))));
}

function tickSpec(start: number, stop: number, count: number): [number, number, number] {
  const step = tickStep(start, stop, count);
  const power = Math.floor(Math.log10(step));
  const factor = Math.round(step / Math.pow(10, power));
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
  const offsets = numberTicks(exactOffset(lo, unit), exactOffset(hi, unit), count);
  const whole = offsets.filter((offset) => Number.isInteger(offset));
  const mapped = (whole.length >= 2 ? whole : offsets).map((o) => relativeDate(o, unit).getTime());
  // Offsets closer than a millisecond map to the same time: keep one tick for each.
  const times = mapped.filter((time, i) => i === 0 || time !== mapped[i - 1]);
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
  const first = Math.ceil(exactOffset(start, unit) / every);
  const last = Math.floor(exactOffset(stop, unit) / every);
  if (last - first >= limit) return undefined;
  const out: number[] = [];
  for (let i = first; i <= last; i++) out.push(relativeDate(i * every, unit).getTime());
  return out;
}
